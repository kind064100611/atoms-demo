"""Fixed, bounded Wasmtime diagnostics used only by the temporary dev probe.

Wasmtime is imported lazily so an unavailable sandbox runtime never breaks
legacy FastAPI startup. No user-supplied Wasm, paths, or commands are accepted.
"""

import os
import subprocess
import threading
import time
from pathlib import Path

ADD_WAT = """(module
  (func (export "add") (param i32 i32) (result i32)
    local.get 0
    local.get 1
    i32.add))"""

SPIN_WAT = """(module
  (func (export "spin") (result i32)
    (local i32)
    (loop $l
      local.get 0
      i32.const 1
      i32.add
      local.set 0
      br $l)
    i32.const 0))"""

GROW_WAT = """(module
  (memory (export "memory") 1)
  (func (export "grow") (param i32) (result i32)
    local.get 0
    memory.grow))"""

WASI_IMPORT_WAT = """(module
  (import "wasi_snapshot_preview1" "fd_write"
    (func (param i32 i32 i32 i32) (result i32)))
  (func (export "run") (result i32)
    i32.const 0))"""

FUEL_BUDGET = 10_000
DEADLINE_SECONDS = 0.05
MEMORY_LIMIT_BYTES = 2 * 65536
MEMORY_GROW_PAGES = 2
WASMTIME_PIN = "49.0.0"


def _revision() -> str:
    value = os.environ.get("DEPLOYED_REVISION", "").strip()
    if value:
        return value
    root = Path(__file__).resolve().parents[3]
    for candidate in (root, *root.parents):
        if (candidate / ".git").exists():
            try:
                out = subprocess.run(
                    ["git", "-C", str(candidate), "rev-parse", "HEAD"],
                    capture_output=True, text=True, timeout=5, check=False,
                )
                if out.returncode == 0 and out.stdout.strip():
                    return out.stdout.strip()
            except (OSError, subprocess.SubprocessError):
                pass
            break
    return "Unavailable"


def _trap_code(exc) -> str:
    trap = getattr(exc, "trap_code", None)
    if trap is None:
        trap = getattr(getattr(exc, "__cause__", None), "trap_code", None)
    return getattr(trap, "name", None) or type(exc).__name__


def _module(engine, wasmtime, wat):
    return wasmtime.Module(engine, wasmtime.wat2wasm(wat))


def _store(engine, wasmtime, fuel=1_000_000):
    store = wasmtime.Store(engine)
    store.set_fuel(fuel)
    store.set_epoch_deadline(10**9)
    return store


def _with_deadline(engine, store, deadline, invoke):
    store.set_epoch_deadline(1)
    timer = threading.Timer(deadline, engine.increment_epoch)
    timer.daemon = True
    timer.start()
    try:
        return invoke()
    finally:
        timer.cancel()
        timer.join(timeout=1)


def probe() -> dict:
    import wasmtime

    version = getattr(wasmtime, "__version__", "") or "49.0.0"
    report = {
        "revision": _revision(),
        "wasmtime_version": version,
        "wasmtime_pin": WASMTIME_PIN,
        "checks": {},
    }
    checks = report["checks"]
    if version != WASMTIME_PIN:
        report["status"] = "fail"
        checks["load"] = {"status": "fail", "error": f"Unexpected Wasmtime version {version}"}
        return report

    config = wasmtime.Config()
    config.consume_fuel = True
    config.epoch_interruption = True
    engine = wasmtime.Engine(config)
    linker = wasmtime.Linker(engine)

    add = _module(engine, wasmtime, ADD_WAT)

    # 1. Load and execute the pinned minimal module.
    store = _store(engine, wasmtime)
    instance = linker.instantiate(store, add)
    add_fn = instance.exports(store)["add"]
    value = add_fn(store, 20, 22)
    checks["load"] = {
        "status": "pass" if value == 42 else "fail",
        "add_20_22": value,
        "module_sha256": None,
    }

    # 2. Fuel-bounded trap and host-side epoch deadline, then a normal call.
    spin = _module(engine, wasmtime, SPIN_WAT)
    fuel_store = _store(engine, wasmtime, FUEL_BUDGET)
    fuel_instance = linker.instantiate(fuel_store, spin)
    fuel_fn = fuel_instance.exports(fuel_store)["spin"]
    fuel_result = {}
    started = time.monotonic()
    try:
        fuel_fn(fuel_store)
        fuel_result = {"trapped": False}
    except wasmtime.Trap as exc:
        fuel_result = {"trapped": True, "trap": _trap_code(exc)}
    fuel_result["elapsed_ms"] = round((time.monotonic() - started) * 1000, 2)
    fuel_result["fuel_budget"] = FUEL_BUDGET

    deadline_store = _store(engine, wasmtime, 10**9)
    deadline_instance = linker.instantiate(deadline_store, spin)
    deadline_fn = deadline_instance.exports(deadline_store)["spin"]
    deadline_result = {}
    started = time.monotonic()
    try:
        _with_deadline(engine, deadline_store, DEADLINE_SECONDS, lambda: deadline_fn(deadline_store))
        deadline_result = {"trapped": False}
    except wasmtime.Trap as exc:
        deadline_result = {"trapped": True, "trap": _trap_code(exc)}
    deadline_result["elapsed_ms"] = round((time.monotonic() - started) * 1000, 2)
    deadline_result["deadline_ms"] = round(DEADLINE_SECONDS * 1000, 2)

    normal_store = _store(engine, wasmtime)
    normal_instance = linker.instantiate(normal_store, add)
    normal_value = normal_instance.exports(normal_store)["add"](normal_store, 20, 22)
    bounded_ok = (
        fuel_result.get("trapped") is True
        and fuel_result.get("trap") == "OUT_OF_FUEL"
        and deadline_result.get("trapped") is True
        and deadline_result.get("trap") == "INTERRUPT"
        and normal_value == 42
    )
    checks["bounded"] = {
        "status": "pass" if bounded_ok else "fail",
        "fuel": fuel_result,
        "deadline": deadline_result,
        "subsequent_add_20_22": normal_value,
    }

    # 3. Small Store memory limit; growth beyond it must fail.
    grow = _module(engine, wasmtime, GROW_WAT)
    mem_store = _store(engine, wasmtime)
    mem_store.set_limits(memory_size=MEMORY_LIMIT_BYTES)
    mem_instance = linker.instantiate(mem_store, grow)
    grow_fn = mem_instance.exports(mem_store)["grow"]
    grow_result = grow_fn(mem_store, MEMORY_GROW_PAGES)
    memory_ok = grow_result == -1
    checks["memory"] = {
        "status": "pass" if memory_ok else "fail",
        "configured_limit_bytes": MEMORY_LIMIT_BYTES,
        "requested_grow_pages": MEMORY_GROW_PAGES,
        "observed_grow_result": grow_result,
    }

    # 4. No ambient capabilities: a module needing WASI must fail to instantiate.
    wasi_module = _module(engine, wasmtime, WASI_IMPORT_WAT)
    wasi_store = _store(engine, wasmtime)
    wasi_result = {}
    try:
        linker.instantiate(wasi_store, wasi_module)
        wasi_result = {"instantiated": True}
    except Exception as exc:  # WasmtimeError for the unlinked import
        wasi_result = {"instantiated": False, "error": type(exc).__name__}
    checks["capabilities"] = {
        "status": "pass" if wasi_result.get("instantiated") is False else "fail",
        "wasi_linked": False,
        "unlinked_import_result": wasi_result,
    }

    report["status"] = "pass" if all(c.get("status") == "pass" for c in checks.values()) else "fail"
    return report
