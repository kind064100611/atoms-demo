"""Internal trusted Runner for generated App backend source.

Generated `server.js` is data for the pinned QuickJS-to-Wasm interpreter; it is
never executed by Python, Node, Chromium or the visitor browser. Each call uses
a fresh Wasmtime Store (fresh linear memory and JS heap) and the host applies
record mutations later inside a fenced datastore transaction.
"""
import asyncio
import hashlib
import json
import threading
import time
import uuid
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
    'max_concurrency': 4,
    'queue_timeout_s': 1.0,
    'max_actions': 32,
}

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

_engine = None
_module = None
_engine_lock = threading.Lock()
_slots = threading.BoundedSemaphore(POLICY['max_concurrency'])


class RunnerError(Exception):
    def __init__(self, message, status=500):
        super().__init__(message)
        self.status = status


class RunnerBusy(RunnerError):
    def __init__(self):
        super().__init__('Runner is busy', 503)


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
        return _engine, _module


def ensure_binding(environment, owner_id, app_id):
    return {
        'key': f'{environment}:{owner_id}:{app_id}',
        'environment': environment,
        'owner_id': owner_id,
        'app_id': app_id,
        'generation': 0,
    }


def _wasm_call(store, mem, engine, module, source, payload):
    """Run one invocation in a fresh Store. Returns parsed guest JSON."""
    import wasmtime

    linker = wasmtime.Linker(engine)
    heap_capture = {'out': b''}

    def abort(*args):
        raise RunnerError(f'Guest abort {args}', 500)

    def fd_write(caller, fd, iov, iovcnt, pnum):
        try:
            data = mem.read(store, iov, iov + 8)
            ptr = int.from_bytes(data[:4], 'little')
            ln = int.from_bytes(data[4:8], 'little')
            if heap_capture['out'] is None or len(heap_capture['out']) > 4096:
                return 0
            heap_capture['out'] += mem.read(store, ptr, ptr + min(ln, 512))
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
            vals = [t.tm_sec, t.tm_min, t.tm_hour, t.tm_mday, t.tm_mon - 1, t.tm_year - 1900, (t.tm_wday + 1) % 7, t.tm_yday - 1]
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

    def clock(caller, *args):
        return 70

    def now(caller):
        return time.time() * 1000.0

    def callfn(caller, *args):
        return 0

    host = {
        'b': abort, 'c': fd_write, 'd': lambda *a: 52, 'e': lambda *a: 0, 'f': lambda *a: 0,
        'g': lambda *a: 0, 'h': lambda *a: 0, 'i': lambda *a: 0, 'j': lambda *a: 0,
        'k': resize, 'l': lambda *a: None, 'm': localtime, 'n': tz, 'o': clock,
        'p': now, 'q': abort, 'r': lambda *a: None, 's': callfn, 't': lambda *a: None,
    }
    for name, fn in host.items():
        imp = next(i for i in module.imports if i.module == 'a' and i.name == name)
        linker.define(store, 'a', name, wasmtime.Func(store, imp.type, fn, access_caller=True))
    linker.define(store, 'a', 'a', mem)
    inst = linker.instantiate(store, module)
    ex = inst.exports(store)

    def rd(ptr, limit=1_000_000):
        data = mem.read(store, ptr, ptr + limit)
        i = data.find(b'\0')
        return bytes(data[:i if i >= 0 else len(data)])

    def alloc(text):
        b = text.encode('utf-8')
        p = ex['v'](store, len(b) + 1)
        if p == 0:
            raise RunnerError('Guest allocation failed')
        mem.write(store, b + b'\0', p)
        return p, len(b)

    def evaluate(ctx, code, name):
        cp, clen = alloc(code)
        np, _ = alloc(name)
        res = ex['pa'](store, ctx, cp, clen, np, 0, 0)
        err = ex['na'](store, ctx, res)
        if err:
            ep = ex['oa'](store, ctx, err)
            message = rd(ep, 4096).decode('utf-8', 'replace')[:300]
            ex['S'](store, ctx, ep)
            ex['P'](store, ctx, res)
            ex['M'](store, cp)
            ex['M'](store, np)
            raise RunnerError(f'Guest exception: {message}', 500)
        ptr = ex['$'](store, ctx, res)
        text = rd(ptr, POLICY['max_output_bytes'] + 1).decode('utf-8', 'replace')
        ex['S'](store, ctx, ptr)
        ex['P'](store, ctx, res)
        ex['M'](store, cp)
        ex['M'](store, np)
        return text

    ex['u'](store)
    rt = ex['K'](store)
    ctx = 0
    try:
        ex['y'](store, rt, POLICY['runtime_memory_bytes'])
        ex['D'](store, rt, POLICY['max_stack_bytes'])
        ctx = ex['N'](store, rt, 0)
        evaluate(ctx, PRELUDE, '<prelude>')
        evaluate(ctx, source, 'server.js')
        evaluate(ctx, f'__records = JSON.parse({json.dumps(json.dumps(payload["records"]))});', '<records>')
        call = (
            f'__invoke({json.dumps(json.dumps(payload["action"]))}, '
            f'{json.dumps(json.dumps(payload["input"]))})'
        )
        text = evaluate(ctx, call, '<action>')
        if len(text.encode('utf-8')) > POLICY['max_output_bytes']:
            raise RunnerError('Guest output exceeded limit', 500)
        try:
            data = json.loads(text)
        except ValueError:
            raise RunnerError('Guest returned invalid JSON', 500) from None
        return data
    finally:
        if ctx:
            ex['O'](store, ctx)
        ex['L'](store, rt)


def _run(source, payload):
    engine, module = _load()
    import wasmtime

    if not _slots.acquire(timeout=POLICY['queue_timeout_s']):
        raise RunnerBusy()
    try:
        store = wasmtime.Store(engine)
        store.set_fuel(POLICY['fuel'])
        store.set_epoch_deadline(10**9)
        store.set_limits(memory_size=POLICY['memory_bytes'])
        mem_imp = next(i for i in module.imports if i.module == 'a' and i.name == 'a')
        mem = wasmtime.Memory(
            store,
            wasmtime.MemoryType(wasmtime.Limits(mem_imp.type.limits.min, mem_imp.type.limits.max)),
        )
        store.set_epoch_deadline(1)
        timer = threading.Timer(POLICY['deadline_ms'] / 1000.0, engine.increment_epoch)
        timer.daemon = True
        timer.start()
        try:
            return _wasm_call(store, mem, engine, module, source, payload)
        except wasmtime.Trap as exc:
            trap = getattr(exc, 'trap_code', None)
            code = getattr(trap, 'name', '') or 'TRAP'
            raise RunnerError(f'Guest trapped: {code}', 500) from None
        except wasmtime.WasmtimeError as exc:
            raise RunnerError(f'Guest failed: {type(exc).__name__}', 500) from None
        finally:
            timer.cancel()
            timer.join(timeout=1)
            store.close()
    finally:
        _slots.release()


def _valid_result(result):
    if not isinstance(result, dict) or set(result) != {'status', 'body'}:
        raise RunnerError('Guest result must be {status, body}', 500)
    status = result['status']
    if not isinstance(status, int) or isinstance(status, bool) or not 100 <= status <= 599:
        raise RunnerError('Guest status is invalid', 500)
    if not isinstance(result['body'], dict):
        raise RunnerError('Guest body must be an object', 500)
    return {'status': status, 'body': result['body']}


def _valid_ops(ops):
    if not isinstance(ops, list) or len(ops) > POLICY['max_ops']:
        raise RunnerError('Guest mutation list is invalid', 500)
    out = []
    for op in ops:
        if not isinstance(op, dict) or op.get('op') not in {'create', 'update', 'delete'}:
            raise RunnerError('Guest mutation is invalid', 500)
        ident = op.get('id')
        if not isinstance(ident, str) or not uuid.UUID(ident).hex or len(ident) != 36:
            raise RunnerError('Guest record id is invalid', 500)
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
        if not isinstance(name, str) or not __import__('re').match(ACTION_NAME, name):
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


def invoke_sync(source, manifest, records, action, payload):
    if not isinstance(source, str) or len(source.encode('utf-8')) > POLICY['max_source_bytes']:
        raise RunnerError('Server source exceeds limit', 413)
    actions = _manifest_actions(manifest)
    if not isinstance(action, str) or action not in actions:
        raise RunnerError('Unknown action', 404)
    if not isinstance(payload, dict):
        raise RunnerError('Action input must be an object', 422)
    input_text = json.dumps(payload, ensure_ascii=False, separators=(',', ':'))
    if len(input_text.encode('utf-8')) > POLICY['max_input_bytes']:
        raise RunnerError('Action input exceeds limit', 413)
    snapshot = _snapshot(records)
    snapshot_text = json.dumps(snapshot, ensure_ascii=False, separators=(',', ':'))
    if len(snapshot_text.encode('utf-8')) > POLICY['max_records_bytes']:
        raise RunnerError('Record snapshot exceeds limit', 413)
    data = _run(source, {'action': action, 'input': payload, 'records': snapshot})
    if isinstance(data, dict) and 'error' in data:
        raise RunnerError('Action failed in guest: ' + str(data['error'])[:160], 500)
    result = _valid_result(data.get('result') if isinstance(data, dict) else None)
    ops = _valid_ops(data.get('ops', []) if isinstance(data, dict) else [])
    return {'status': result['status'], 'body': result['body'], 'ops': ops}


async def invoke_active(source, manifest, records, action, payload):
    return await asyncio.to_thread(invoke_sync, source, manifest, records, action, payload)


def probe_sync(source, manifest, actions):
    """Probe candidate source in a fresh Store with synthetic records only."""
    if not isinstance(source, str) or len(source.encode('utf-8')) > POLICY['max_source_bytes']:
        raise RunnerError('Server source exceeds limit', 413)
    declared = _manifest_actions(manifest)
    checked = []
    for action in actions:
        if action not in declared:
            raise RunnerError('Action not declared in manifest', 422)
        checked.append(action)
    synthetic = [
        {'id': '00000000-0000-4000-8000-000000000001', 'version': 1, 'values': {'text': 'probe', 'done': 'no'}},
    ]
    for action in checked:
        data = _run(source, {'action': action, 'input': {}, 'records': synthetic})
        if isinstance(data, dict) and 'error' in data:
            raise RunnerError('Candidate action failed: ' + str(data['error'])[:160], 422)
        _valid_result(data.get('result') if isinstance(data, dict) else None)
        _valid_ops(data.get('ops', []) if isinstance(data, dict) else [])
    return {'ok': True, 'actions': checked, 'interpreter': INTERPRETER['sha256']}


async def probe_candidate(source, manifest, actions=None):
    declared = _manifest_actions(manifest)
    return await asyncio.to_thread(probe_sync, source, manifest, list(actions or declared[:1]))
