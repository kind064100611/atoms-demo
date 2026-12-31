"""Internal trusted Runner for generated App backend source.

Generated `server.js` is data for the pinned QuickJS-to-Wasm interpreter; it is
never executed by Python, Node, Chromium or the visitor browser.

A single runtime slot (empty -> opening -> active -> draining -> empty) exists
for the whole trust boundary: at most one Wasmtime Store / QuickJS context for
a generated App may be alive at any moment, across every App, user, tab and
request served by this backend process. The compiled interpreter module may
stay loaded. Deployment topology (one uvicorn process, one worker) is verified
elsewhere; multi-worker deployments must not enable the sandbox rollout flag.
"""
import asyncio
import hashlib
import json
import math
import os
import re
import threading
import time
import uuid
from contextlib import contextmanager
from pathlib import Path

ARTIFACTS = Path(__file__).resolve().parents[1] / 'artifacts'
INTERPRETER = json.loads((ARTIFACTS / 'interpreter.json').read_text(encoding='utf-8'))
WASM_PATH = ARTIFACTS / 'quickjs-0.32.0.wasm'

POLICY = {
    'fuel': 300_000_000,
    'deadline_ms': 500,
    'memory_bytes': 32 * 1024 * 1024,
    'runtime_memory_bytes': 16 * 1024 * 1024,
    'max_stack_bytes': 512 * 1024,
    'max_source_bytes': 64 * 1024,
    'max_input_bytes': 24 * 1024,
    'max_records_bytes': 96 * 1024,
    'max_output_bytes': 24 * 1024,
    'max_ops': 64,
    'max_records': 200,
    'max_actions': 32,
}

# V5 revisions were hashed with this exact profile (no mount contract key).
# Historical V5 policy keys are part of the hash: max_concurrency and
# queue_timeout_s were present in V5 and must stay here, even though V6/V7
# execution no longer uses them (the single slot replaced the old 4-Store pool).
V5_POLICY = {
    'fuel': 300_000_000,
    'deadline_ms': 500,
    'memory_bytes': 32 * 1024 * 1024,
    'runtime_memory_bytes': 16 * 1024 * 1024,
    'max_stack_bytes': 512 * 1024,
    'max_source_bytes': 64 * 1024,
    'max_input_bytes': 24 * 1024,
    'max_records_bytes': 96 * 1024,
    'max_output_bytes': 24 * 1024,
    'max_ops': 64,
    'max_records': 200,
    'max_concurrency': 4,
    'queue_timeout_s': 1.0,
    'max_actions': 32,
}
_V5_INTERPRETER = {'name': INTERPRETER['name'], 'version': INTERPRETER['version'],
                   'sha256': INTERPRETER['sha256'], 'abi': INTERPRETER['abi']}
V5_PROFILE = {'interpreter': _V5_INTERPRETER, 'policy': V5_POLICY}


def runtime_profile():
    return {
        'interpreter': dict(_V5_INTERPRETER),
        'policy': dict(POLICY),
        'mount': 'flat-files-v1',
    }


def profile_key(profile):
    return json.dumps(profile, sort_keys=True, separators=(',', ':'))


TICK_MS = 5
IDLE_EPOCH_TICKS = 10 ** 9
DRAIN_TIMEOUT_S = 2.0
TRANSITION_TIMEOUT_S = 2.0
PRELUDE = r"""
var __ops = [];
var __records = [];
var __KEY = /^[a-zA-Z][a-zA-Z0-9_]{0,47}$/;
function __copy(v) { return JSON.parse(JSON.stringify(v)); }
function __check(values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('values must be an object');
  var keys = Object.keys(values);
  if (keys.length > 32) throw new Error('too many fields');
  var out = {};
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    if (!__KEY.test(k) || k === 'constructor') throw new Error('invalid field');
    var v = values[k];
    if (typeof v !== 'string' || v.length > 2000) throw new Error('invalid value');
    out[k] = v;
  }
  return out;
}
function __id() {
  var s = '';
  for (var i = 0; i < 32; i++) s += Math.floor(Math.random() * 16).toString(16);
  return s.slice(0, 8) + '-' + s.slice(8, 12) + '-4' + s.slice(13, 16) + '-a' + s.slice(17, 20) + '-' + s.slice(20, 32);
}
var records = {
  list: function () { return __copy(__records); },
  create: function (values) {
    var v = __check(values);
    var item = { id: __id(), version: 1, values: v };
    __records.push(__copy(item));
    __ops.push({ op: 'create', id: item.id, values: v });
    return __copy(item);
  },
  update: function (id, version, changed) {
    var c = __check(changed);
    if (!c || Object.keys(c).length === 0) throw new Error('no changes');
    for (var i = 0; i < __records.length; i++) {
      var item = __records[i];
      if (item.id === id) {
        if (item.version !== version) throw new Error('version conflict');
        for (var k in c) item.values[k] = c[k];
        item.version += 1;
        __ops.push({ op: 'update', id: id, version: version, values: c });
        return __copy(item);
      }
    }
    throw new Error('record not found');
  },
  delete: function (id, version) {
    for (var i = 0; i < __records.length; i++) {
      var item = __records[i];
      if (item.id === id) {
        if (item.version !== version) throw new Error('version conflict');
        __records.splice(i, 1);
        __ops.push({ op: 'delete', id: id, version: version });
        return true;
      }
    }
    throw new Error('record not found');
  }
};
function __invoke(actionJson, inputJson) {
  try {
    var action = JSON.parse(actionJson);
    var input = JSON.parse(inputJson);
    var out = handle(action, input);
    return JSON.stringify({ result: out, ops: __ops });
  } catch (e) {
    return JSON.stringify({ error: String((e && e.message) || e).slice(0, 200) });
  }
}
"""

ACTION_NAME = r'^[a-z][a-z0-9_]{0,47}$'
UUID_PATTERN = r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[a-f][0-9a-f]{3}-[0-9a-f]{12}$'


class RunnerError(Exception):
    def __init__(self, message, status=500):
        super().__init__(message)
        self.status = status


class RunnerBusy(RunnerError):
    def __init__(self):
        super().__init__('The sandbox runtime is busy with another action. Retry shortly.', 503)


class RunnerBlocked(RunnerError):
    def __init__(self):
        super().__init__('The previous sandbox runtime could not be confirmed disposed. Restart the backend before opening another app.', 503)


_engine = None
_module = None
_engine_lock = threading.Lock()
_ticker_started = False
_ticker_lock = threading.Lock()


def _load():
    global _engine, _module
    if _module is not None:
        return _engine, _module
    with _engine_lock:
        if _module is not None:
            return _engine, _module
        import wasmtime

        digest = hashlib.sha256(WASM_PATH.read_bytes()).hexdigest()
        if digest != INTERPRETER['sha256']:
            raise RunnerError('Pinned interpreter digest mismatch')
        config = wasmtime.Config()
        config.consume_fuel = True
        config.epoch_interruption = True
        engine = wasmtime.Engine(config)
        _engine = engine
        _module = wasmtime.Module(engine, WASM_PATH.read_bytes())
        _start_ticker(engine)
        return _engine, _module


def _start_ticker(engine):
    global _ticker_started
    with _ticker_lock:
        if _ticker_started:
            return
        _ticker_started = True

    def loop():
        # One trusted ticker bumps the shared Engine epoch; each invocation sets
        # its own relative deadline, so one call's deadline cannot interrupt another.
        while True:
            time.sleep(TICK_MS / 1000.0)
            try:
                engine.increment_epoch()
            except Exception:
                return
            try:
                SLOT.expire_idle()
            except Exception:
                pass

    threading.Thread(target=loop, name='builder-epoch', daemon=True).start()


def ensure_binding(environment, owner_id, app_id):
    return {
        'key': f'{environment}:{owner_id}:{app_id}',
        'environment': environment,
        'owner_id': owner_id,
        'app_id': app_id,
        'generation': 0,
        'records_generation': 0,
    }


# ---------------------------------------------------------------- input guards

def clean_json(value, depth=0):
    """Reject non-finite numbers and non-UTF-8 encodable strings before execution."""
    if depth > 12:
        raise RunnerError('Action input is nested too deeply', 422)
    if value is None or isinstance(value, bool) or isinstance(value, int):
        return value
    if isinstance(value, float):
        if not math.isfinite(value):
            raise RunnerError('Action input contains a non-finite number', 422)
        return value
    if isinstance(value, str):
        try:
            value.encode('utf-8')
        except UnicodeEncodeError:
            raise RunnerError('Action input contains invalid Unicode', 422) from None
        return value
    if isinstance(value, list):
        return [clean_json(v, depth + 1) for v in value]
    if isinstance(value, dict):
        out = {}
        for k, v in value.items():
            if not isinstance(k, str):
                raise RunnerError('Action input keys must be strings', 422)
            try:
                k.encode('utf-8')
            except UnicodeEncodeError:
                raise RunnerError('Action input contains invalid Unicode', 422) from None
            out[k] = clean_json(v, depth + 1)
        return out
    raise RunnerError('Action input contains an unsupported value', 422)


def encode_json(value):
    try:
        return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
    except (ValueError, UnicodeEncodeError):
        raise RunnerError('Action input contains invalid Unicode or non-finite numbers', 422) from None


# --------------------------------------------------------------- guest handles

class _Guest:
    """One live Store + QuickJS runtime/context bound to a source and policy."""

    def __init__(self, source, policy):
        import wasmtime

        engine, module = _load()
        self.policy = policy
        self.closed = False
        store = wasmtime.Store(engine)
        store.set_limits(memory_size=policy['memory_bytes'])
        store.set_fuel(policy['fuel'])
        store.set_epoch_deadline(IDLE_EPOCH_TICKS)
        mem_imp = next(i for i in module.imports if i.module == 'a' and i.name == 'a')
        mem = wasmtime.Memory(store, wasmtime.MemoryType(
            wasmtime.Limits(mem_imp.type.limits.min, mem_imp.type.limits.max)))
        self.store = store
        self.mem = mem
        self.rt = 0
        self.ctx = 0
        self.ex = None
        self.aborted = None
        try:
            self._wire(engine, module, mem, store)
            self._evaluate(PRELUDE, '<prelude>')
            self._evaluate(source, 'server.js')
        except Exception:
            self.dispose()
            raise

    def _wire(self, engine, module, mem, store):
        import wasmtime

        flags = {'aborted': None}

        def abort(*args):
            flags['aborted'] = 'Guest aborted'
            raise RunnerError('Guest aborted', 500)

        def fd_write(caller, fd, iov, iovcnt, pnum):
            try:
                data = mem.read(store, iov, iov + 8)
                ptr = int.from_bytes(data[:4], 'little')
                ln = int.from_bytes(data[4:8], 'little')
                if ln > 4096:
                    return 0
                mem.read(store, ptr, ptr + ln)
            except Exception:
                pass
            return 0

        def resize(caller, want):
            try:
                pages = max(1, (int(want) + 65535) // 65536)
                prev = mem.grow(store, pages)
                return 1 if prev >= 0 else 0
            except Exception:
                return 0

        def localtime(caller, secs, ptr):
            try:
                t = time.localtime(int(secs))
                vals = [t.tm_sec, t.tm_min, t.tm_hour, t.tm_mday, t.tm_mon - 1,
                        t.tm_year - 1900, (t.tm_wday + 1) % 7, t.tm_yday - 1]
                for i, v in enumerate(vals):
                    mem.write(store, int(v).to_bytes(4, 'little'), ptr + i * 4)
            except Exception:
                pass

        def tz(caller, a, b, c, d):
            try:
                mem.write(store, (0).to_bytes(4, 'little'), b)
                mem.write(store, (0).to_bytes(4, 'little'), d)
            except Exception:
                pass

        host = {
            'b': abort, 'c': fd_write, 'd': lambda *a: 52, 'e': lambda *a: 0, 'f': lambda *a: 0,
            'g': lambda *a: 0, 'h': lambda *a: 0, 'i': lambda *a: 0, 'j': lambda *a: 0,
            'k': resize, 'l': lambda *a: None, 'm': localtime, 'n': tz, 'o': lambda *a: 70,
            'p': lambda caller: time.time() * 1000.0, 'q': abort, 'r': lambda *a: None,
            's': lambda *a: 0, 't': lambda *a: None,
        }
        linker = wasmtime.Linker(engine)
        for name, fn in host.items():
            imp = next(i for i in module.imports if i.module == 'a' and i.name == name)
            linker.define(store, 'a', name, wasmtime.Func(store, imp.type, fn, access_caller=True))
        linker.define(store, 'a', 'a', mem)
        inst = linker.instantiate(store, module)
        ex = inst.exports(store)
        self.ex = ex
        ex['u'](store)
        self.rt = ex['K'](store)
        ex['y'](store, self.rt, self.policy['runtime_memory_bytes'])
        ex['D'](store, self.rt, self.policy['max_stack_bytes'])
        self.ctx = ex['N'](store, self.rt, 0)
        self.aborted = flags
        self._flags = flags

    def _read_string(self, ptr, limit=1_000_000):
        data = self.mem.read(self.store, ptr, ptr + limit)
        i = data.find(b'\0')
        return bytes(data[:i if i >= 0 else len(data)])

    def _alloc(self, text):
        b = text.encode('utf-8')
        p = self.ex['v'](self.store, len(b) + 1)
        if p == 0:
            raise RunnerError('Guest allocation failed', 500)
        self.mem.write(self.store, b + b'\0', p)
        return p, len(b)

    def _evaluate(self, code, name):
        cp, clen = self._alloc(code)
        np, _ = self._alloc(name)
        try:
            res = self.ex['pa'](self.store, self.ctx, cp, clen, np, 0, 0)
            err = self.ex['na'](self.store, self.ctx, res)
            if err:
                ep = self.ex['oa'](self.store, self.ctx, err)
                message = self._read_string(ep, 4096).decode('utf-8', 'replace')[:300]
                self.ex['S'](self.store, self.ctx, ep)
                self.ex['P'](self.store, self.ctx, res)
                raise RunnerError(f'Guest exception: {message}', 500)
            ptr = self.ex['$'](self.store, self.ctx, res)
            text = self._read_string(ptr, self.policy['max_output_bytes'] + 1).decode('utf-8', 'replace')
            self.ex['S'](self.store, self.ctx, ptr)
            self.ex['P'](self.store, self.ctx, res)
            return text
        finally:
            self.ex['M'](self.store, cp)
            self.ex['M'](self.store, np)

    def call(self, action, payload, records):
        """Apply a fresh fuel/deadline budget, snapshot records and invoke one action."""
        import wasmtime

        self.store.set_fuel(self.policy['fuel'])
        ticks = max(1, int(math.ceil(self.policy['deadline_ms'] / TICK_MS)))
        self.store.set_epoch_deadline(ticks)
        try:
            self._evaluate(
                f'__ops = []; __records = JSON.parse({json.dumps(encode_json(records))});', '<records>')
            call = (f'__invoke({json.dumps(encode_json(action))}, '
                    f'{json.dumps(encode_json(payload))})')
            text = self._evaluate(call, '<action>')
            if len(text.encode('utf-8')) > self.policy['max_output_bytes']:
                raise RunnerError('Guest output exceeded limit', 500)
            try:
                return json.loads(text)
            except ValueError:
                raise RunnerError('Guest returned invalid JSON', 500) from None
        except wasmtime.Trap as exc:
            trap = getattr(exc, 'trap_code', None)
            code = getattr(trap, 'name', '') or 'TRAP'
            raise RunnerError(f'Guest trapped: {code}', 500) from None
        except wasmtime.WasmtimeError as exc:
            raise RunnerError(f'Guest failed: {type(exc).__name__}', 500) from None
        finally:
            if not self.closed:
                try:
                    self.store.set_epoch_deadline(IDLE_EPOCH_TICKS)
                except Exception:
                    pass

    def dispose(self):
        """Release the context and Store explicitly. Returns True only when confirmed."""
        if self.closed:
            return True
        cleanup_error = None
        try:
            if self.ctx and self.ex is not None:
                self.ex['O'](self.store, self.ctx)
            if self.rt and self.ex is not None:
                self.ex['L'](self.store, self.rt)
        except Exception as exc:
            # After a trap the JS runtime objects may be unusable; closing the Store is still definitive.
            cleanup_error = exc
        finally:
            self.ctx = 0
            self.rt = 0
            self.ex = None
        self.store.close()
        self.closed = True
        if cleanup_error is not None:
            # The Store is closed; there is no live guest left to leak.
            pass
        return True


def _valid_result(result):
    if not isinstance(result, dict) or set(result) != {'status', 'body'}:
        raise RunnerError('Guest result must be {status, body}', 500)
    status = result['status']
    if not isinstance(status, int) or isinstance(status, bool) or not 100 <= status <= 599:
        raise RunnerError('Guest status is invalid', 500)
    if not isinstance(result['body'], dict):
        raise RunnerError('Guest body must be an object', 500)
    try:
        encode_json(result['body'])
    except RunnerError:
        raise RunnerError('Guest body is not encodable JSON', 500) from None
    return {'status': status, 'body': result['body']}


def _valid_ops(ops):
    if not isinstance(ops, list) or len(ops) > POLICY['max_ops']:
        raise RunnerError('Guest mutation list is invalid', 500)
    out = []
    for op in ops:
        if not isinstance(op, dict) or op.get('op') not in {'create', 'update', 'delete'}:
            raise RunnerError('Guest mutation is invalid', 500)
        ident = op.get('id')
        if not isinstance(ident, str) or len(ident) != 36:
            raise RunnerError('Guest record id is invalid', 500)
        try:
            uuid.UUID(ident)
        except ValueError:
            raise RunnerError('Guest record id is invalid', 500) from None
        values = op.get('values') or {}
        if not isinstance(values, dict) or len(values) > 32:
            raise RunnerError('Guest mutation values are invalid', 500)
        for key, value in values.items():
            if not isinstance(key, str) or len(key) > 48 or not isinstance(value, str) or len(value) > 2000:
                raise RunnerError('Guest mutation values are invalid', 500)
        if op['op'] == 'create' and values == {}:
            raise RunnerError('Guest create requires values', 500)
        version = op.get('version', 0)
        if not isinstance(version, int) or isinstance(version, bool) or version < 0:
            raise RunnerError('Guest mutation version is invalid', 500)
        out.append({**op, 'values': values, 'version': version})
    return out


def _manifest_actions(manifest):
    if isinstance(manifest, str):
        try:
            manifest = json.loads(manifest)
        except ValueError:
            raise RunnerError('Manifest is invalid', 422) from None
    if not isinstance(manifest, dict) or set(manifest) != {'actions'}:
        raise RunnerError('Manifest is invalid', 422)
    actions = manifest['actions']
    if not isinstance(actions, list) or not 1 <= len(actions) <= POLICY['max_actions']:
        raise RunnerError('Manifest actions are invalid', 422)
    for name in actions:
        if not isinstance(name, str) or not re.match(ACTION_NAME, name):
            raise RunnerError('Manifest action name is invalid', 422)
    if len(set(actions)) != len(actions):
        raise RunnerError('Manifest actions must be unique', 422)
    return list(actions)


def _snapshot(records):
    if not isinstance(records, list) or len(records) > POLICY['max_records']:
        raise RunnerError('Too many records for one action', 413)
    out = []
    for row in records:
        if not isinstance(row, dict) or set(row) != {'id', 'version', 'values'}:
            raise RunnerError('Record snapshot is invalid', 500)
        if not isinstance(row['values'], dict) or len(row['values']) > 32:
            raise RunnerError('Record snapshot is invalid', 500)
        out.append({'id': row['id'], 'version': row['version'], 'values': row['values']})
    return out


def validate_source(source):
    if not isinstance(source, str) or len(source.encode('utf-8')) > POLICY['max_source_bytes']:
        raise RunnerError('Server source exceeds limit', 413)
    try:
        source.encode('utf-8')
    except UnicodeEncodeError:
        raise RunnerError('Server source is not valid UTF-8', 422) from None
    return source


def validate_dispatch(source, manifest, action, payload, records):
    validate_source(source)
    actions = _manifest_actions(manifest)
    if not isinstance(action, str) or action not in actions:
        raise RunnerError('Unknown action', 404)
    if not isinstance(payload, dict):
        raise RunnerError('Action input must be an object', 422)
    payload = clean_json(payload)
    if len(encode_json(payload).encode('utf-8')) > POLICY['max_input_bytes']:
        raise RunnerError('Action input exceeds limit', 413)
    snapshot = _snapshot(records)
    if len(encode_json(snapshot).encode('utf-8')) > POLICY['max_records_bytes']:
        raise RunnerError('Record snapshot exceeds limit', 413)
    return snapshot


# ------------------------------------------------------------------ single slot

class RuntimeSlot:
    """The one and only live generated-App Wasmtime Store in this deployment."""

    def __init__(self):
        self._lock = threading.RLock()
        self._action = threading.Lock()
        self._transition = threading.Lock()
        self.state = 'empty'
        self.owner = None
        self.session = None
        self.app_id = None
        self.environment = None
        self.lease = 0
        self.epoch = 0
        self.revision = 0
        self.digest = ''
        self.profile_key = ''
        self._guest = None
        self.source = None
        self._manifest = None
        self.policy = None
        self.last_activity = 0.0
        self.counters = dict(
            live_stores=0, peak_active_stores=0, stores_created=0, stores_disposed=0,
            opens=0, closes=0, teardown_ok=0, teardown_failed=0, rejected_busy=0,
            rejected_stale=0, idle_expired=0, probes=0, trap_reopens=0)
        self.hooks = {}

    # -- telemetry
    def telemetry(self):
        with self._lock:
            live = self.counters['live_stores']
            return {
                **self.counters,
                'state': self.state,
                'epoch': self.epoch,
                'active': None if self.state != 'active' else {
                    'app': self.app_id, 'revision': self.revision, 'lease': self.lease,
                    'epoch': self.epoch,
                    'session': hashlib.sha256(str(self.session).encode()).hexdigest()[:12],
                },
            }

    def _opened_store(self):
        self.counters['stores_created'] += 1
        self.counters['live_stores'] += 1
        self.counters['peak_active_stores'] = max(
            self.counters['peak_active_stores'], self.counters['live_stores'])

    def _clear_identity(self):
        self.owner = self.session = self.app_id = self.environment = None
        self.source = None
        self._manifest = None
        self.policy = None
        self.revision = 0
        self.digest = ''
        self.profile_key = ''

    def _dispose_guest(self):
        """Dispose the current guest. Returns True when confirmed."""
        guest = self._guest
        if guest is None:
            return True
        hook = self.hooks.get('before_dispose')
        if hook is not None:
            try:
                hook()
            except Exception:
                self.counters['teardown_failed'] += 1
                return False
        try:
            guest.dispose()
        except Exception:
            self.counters['teardown_failed'] += 1
            # The store may still be alive: never decrement live_stores or mark empty.
            return False
        self._guest = None
        self.counters['stores_disposed'] += 1
        self.counters['live_stores'] = max(0, self.counters['live_stores'] - 1)
        self.counters['teardown_ok'] += 1
        return True

    def _dispose_and_clear(self):
        """Dispose the guest; clear the published identity only after disposal is confirmed."""
        ok = self._dispose_guest()
        if ok:
            self._clear_identity()
        return ok

    def recover(self):
        """Retry disposal after a failed teardown; only then may a new Store open."""
        if not self._transition.acquire(timeout=TRANSITION_TIMEOUT_S):
            return self.state
        try:
            with self._lock:
                if self.state != 'failed':
                    return self.state
                if not self._dispose_and_clear():
                    return self.state
                self.state = 'empty'
                return self.state
        finally:
            self._transition.release()

    def _construct(self, source, policy):
        """Create the guest while the transition owner has reserved state == 'opening'."""
        try:
            guest = _Guest(source, policy)
            with self._lock:
                self._guest = guest
                self._opened_store()
            hook = self.hooks.get('after_construct')
            if hook is not None:
                hook()
            return guest
        except Exception as exc:
            with self._lock:
                ok = self._dispose_and_clear()
                self.state = 'empty' if ok else 'failed'
            if not ok:
                raise RunnerBlocked() from None
            if isinstance(exc, (RunnerError, RunnerBlocked)):
                raise
            raise RunnerError('Guest failed to start', 500) from None

    def _drain_and_close(self, wait=True):
        """Fence new actions, wait for the in-flight action, dispose. Caller holds _transition."""
        with self._lock:
            if self.state == 'empty':
                return True
            if self.state in ('failed', 'opening'):
                return False
            self.state = 'draining'
        acquired = self._action.acquire(timeout=DRAIN_TIMEOUT_S if wait else 0)
        if not acquired:
            # Ask the guest to stop at the next epoch check, then wait again.
            try:
                if self._guest is not None:
                    self._guest.store.set_epoch_deadline(1)
            except Exception:
                pass
            acquired = self._action.acquire(timeout=DRAIN_TIMEOUT_S * 2)
        if not acquired:
            with self._lock:
                self.state = 'failed'
                self.counters['teardown_failed'] += 1
            return False
        try:
            with self._lock:
                ok = self._dispose_and_clear()
                if ok:
                    # Every confirmed disposal revokes the lease epoch.
                    self.epoch += 1
                self.state = 'empty' if ok else 'failed'
                return ok
        finally:
            self._action.release()

    # -- lifecycle
    def open(self, owner, session, app_id, environment, revision, digest, profile, source, manifest):
        """Open (or idempotently re-use) the active lease for this workspace session."""
        validate_source(source)
        _manifest_actions(manifest)
        policy = profile['policy']
        if not self._transition.acquire(timeout=TRANSITION_TIMEOUT_S):
            with self._lock:
                self.counters['rejected_busy'] += 1
            raise RunnerBusy()
        try:
            with self._lock:
                if self.state == 'failed':
                    self.counters['rejected_busy'] += 1
                    raise RunnerBlocked()
                if self.state == 'active':
                    same_workspace = (self.owner == owner and self.environment == environment
                                      and self.session == session)
                    same = (same_workspace and self.app_id == app_id and self.revision == revision
                            and self.digest == digest and self.profile_key == profile_key(profile))
                    if same:
                        self.last_activity = time.monotonic()
                        return self._lease()
                    if not same_workspace:
                        self.counters['rejected_busy'] += 1
                        raise RunnerBusy()
                    # Same workspace session switching app or activating a new revision.
            if not self._drain_and_close(wait=True):
                raise RunnerBlocked()
            with self._lock:
                if self.state != 'empty':
                    self.counters['rejected_busy'] += 1
                    raise RunnerBusy()
                self.state = 'opening'
            self._construct(source, policy)
            with self._lock:
                self.owner = owner
                self.session = session
                self.app_id = app_id
                self.environment = environment
                self.revision = revision
                self.digest = digest
                self.profile_key = profile_key(profile)
                self.source = source
                self._manifest = manifest
                self.policy = policy
                self.lease += 1
                self.epoch += 1
                self.state = 'active'
                self.last_activity = time.monotonic()
                self.counters['opens'] += 1
                return self._lease()
        finally:
            self._transition.release()

    def _lease(self):
        return {'generation': self.lease, 'revision': self.revision, 'app': self.app_id,
                'epoch': self.epoch}

    def identity(self):
        """Snapshot the active lease identity (used to revoke the previous project on a switch)."""
        with self._lock:
            if self.state != 'active':
                return None
            return dict(owner=self.owner, session=self.session, app_id=self.app_id,
                        environment=self.environment, lease=self.lease,
                        revision=self.revision, epoch=self.epoch)

    def epoch_now(self):
        with self._lock:
            return self.epoch

    def lease_current(self, owner, environment, session, app_id, generation, epoch=None):
        """True only while this exact lease is still the one active Store."""
        with self._lock:
            return (self.state == 'active' and self.owner == owner
                    and self.environment == environment and self.session == session
                    and self.app_id == app_id and self.lease == generation
                    and (epoch is None or self.epoch == epoch))

    @contextmanager
    def lease_fence(self, owner, environment, session, app_id, generation, epoch):
        """Keep this lease current until its database transaction settles."""
        if not self._transition.acquire(False):
            raise RunnerError('The app runtime lease is changing. Reopen the app before retrying.', 409)
        try:
            if not self.lease_current(owner, environment, session, app_id, generation, epoch):
                raise RunnerError('The app runtime lease changed or was revoked. Reopen the app before retrying.', 409)
            yield
        finally:
            self._transition.release()

    def touch(self, owner, environment, session, app_id, generation):
        with self._lock:
            if not self.lease_current(owner, environment, session, app_id, generation):
                raise RunnerError('The app runtime lease changed. Reopen the app.', 409)
            self.last_activity = time.monotonic()
            return {'generation': self.lease}

    def close(self, owner, environment, session, app_id, generation):
        if not self._transition.acquire(timeout=TRANSITION_TIMEOUT_S):
            raise RunnerBusy()
        try:
            with self._lock:
                if self.state == 'empty':
                    return {'closed': True, 'revoked': None}
                if self.state == 'failed':
                    raise RunnerBlocked()
                if self.session != session:
                    raise RunnerBusy()
                if self.lease != generation:
                    # A newer lease replaced the one this caller knew; nothing to close.
                    return {'closed': True, 'revoked': None}
                if not self.lease_current(owner, environment, session, app_id, generation):
                    raise RunnerError('The app runtime lease does not match this project.', 409)
            if not self._drain_and_close(wait=True):
                raise RunnerBlocked()
            with self._lock:
                self.counters['closes'] += 1
            return {'closed': True, 'revoked': generation}
        finally:
            self._transition.release()

    def expire_idle(self):
        timeout = float(os.environ.get('BUILDER_SANDBOX_IDLE_SECONDS', '60') or '60')
        with self._lock:
            if self.state != 'active' or time.monotonic() - self.last_activity < timeout:
                return False
        if not self._transition.acquire(False):
            return False
        try:
            with self._lock:
                if self.state != 'active' or time.monotonic() - self.last_activity < timeout:
                    return False
            if not self._action.acquire(False):
                return False  # an action is in flight; its deadline bounds it
            try:
                with self._lock:
                    if self.state != 'active' or time.monotonic() - self.last_activity < timeout:
                        return False
                    ok = self._dispose_and_clear()
                    if ok:
                        self.epoch += 1
                        self.counters['idle_expired'] += 1
                    self.state = 'empty' if ok else 'failed'
                    return ok
            finally:
                self._action.release()
        finally:
            self._transition.release()

    # -- invocation
    def invoke(self, owner, environment, session, app_id, revision, generation, digest, profile,
               action, payload, records, epoch=None):
        # Admission first: no waiting queue. Identity is verified only after the
        # action lock is held, so a replacement cannot slip between check and use.
        if not self._action.acquire(False):
            with self._lock:
                self.counters['rejected_busy'] += 1
            raise RunnerBusy()
        try:
            with self._lock:
                if self.state != 'active' or self._guest is None:
                    self.counters['rejected_stale'] += 1
                    raise RunnerError('The app runtime is not open. Reopen the app.', 409)
                if (self.owner != owner or self.environment != environment
                        or self.session != session or self.app_id != app_id
                        or self.lease != generation or self.revision != revision
                        or self.digest != digest or self.profile_key != profile_key(profile)
                        or (epoch is not None and self.epoch != epoch)):
                    self.counters['rejected_stale'] += 1
                    raise RunnerError('The active app runtime changed. Reopen the app.', 409)
                guest = self._guest
                source = self.source
                manifest = self._manifest
                policy = self.policy
            snapshot = validate_dispatch(source, manifest, action, payload, records)
            try:
                data = guest.call(action, payload, snapshot)
            except RunnerError:
                # Discard the trapped guest, then reopen the same lease cleanly (still <= 1).
                with self._lock:
                    ok = self._dispose_guest()
                    if not ok:
                        self.state = 'failed'
                        raise RunnerBlocked() from None
                    try:
                        guest = _Guest(source, policy)
                        self._guest = guest
                        self._opened_store()
                        self.counters['trap_reopens'] += 1
                    except Exception:
                        self.state = 'empty'
                        self._clear_identity()
                        raise RunnerError('The guest stopped and could not be reopened.', 500) from None
                raise
            self.last_activity = time.monotonic()
            return self._interpret(data)
        finally:
            self._action.release()

    def _interpret(self, data):
        if isinstance(data, dict) and 'error' in data:
            raise RunnerError('Action failed in guest: ' + str(data['error'])[:160], 500)
        result = _valid_result(data.get('result') if isinstance(data, dict) else None)
        ops = _valid_ops(data.get('ops', []) if isinstance(data, dict) else [])
        return {'status': result['status'], 'body': result['body'], 'ops': ops}

    # -- candidate probes / restores: also go through the slot
    def probe(self, owner, session, source, manifest, profile, synthetic=None, environment=None):
        """Release the active Store (same workspace session), open the candidate, probe, dispose."""
        validate_source(source)
        actions = _manifest_actions(manifest)
        policy = profile['policy']
        if not self._transition.acquire(timeout=TRANSITION_TIMEOUT_S):
            with self._lock:
                self.counters['rejected_busy'] += 1
            raise RunnerBusy()
        try:
            with self._lock:
                if self.state == 'failed':
                    raise RunnerBlocked()
                if self.state == 'active':
                    if (session is None or self.session != session
                            or (owner is not None and self.owner != owner)
                            or (environment is not None and self.environment != environment)):
                        self.counters['rejected_busy'] += 1
                        raise RunnerBusy()
            if not self._drain_and_close(wait=True):
                raise RunnerBlocked()
            with self._lock:
                self.state = 'opening'
                self.counters['probes'] += 1
            rows = synthetic if synthetic is not None else [
                {'id': '00000000-0000-4000-8000-000000000001', 'version': 1,
                 'values': {'text': 'probe', 'done': 'no'}}]
            results = []
            error = None
            ok = False
            try:
                self._construct(source, policy)
                guest = self._guest
                for action in actions:
                    data = guest.call(action, {}, rows)
                    item = self._interpret(data)
                    if item['ops'] and not 200 <= item['status'] < 300:
                        raise RunnerError('Candidate queued writes on a non-2xx result', 422)
                    results.append({'action': action, 'status': item['status'], 'ops': len(item['ops'])})
                if not any(200 <= r['status'] < 300 for r in results):
                    raise RunnerError('Candidate has no action that succeeds with empty input', 422)
            except RunnerError as exc:
                error = exc
            except RunnerBlocked:
                error = RunnerBlocked()
            except Exception:
                error = RunnerError('Candidate probe failed', 500)
            finally:
                with self._lock:
                    ok = self._dispose_and_clear()
                    if ok:
                        self.epoch += 1
                    self.state = 'empty' if ok else 'failed'
            if error is not None:
                raise error
            if not ok:
                raise RunnerBlocked()
            return {'ok': True, 'actions': results, 'interpreter': INTERPRETER['sha256'],
                    'profile': profile_key(profile)}
        finally:
            self._transition.release()


SLOT = RuntimeSlot()


async def invoke_active(owner, environment, session, app_id, revision, generation, digest, profile,
                        source, manifest, action, payload, records, epoch=None):
    """Run one action through the single slot (blocking work in a thread)."""

    def run():
        return SLOT.invoke(owner, environment, session, app_id, revision, generation, digest,
                           profile, action, payload, records, epoch)

    return await asyncio.to_thread(run)


async def probe_candidate(owner, session, source, manifest, profile=None, environment=None):
    profile = profile or runtime_profile()
    return await asyncio.to_thread(SLOT.probe, owner, session, source, manifest, profile, None, environment)
