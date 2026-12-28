# Plan 9 Capabilities and Grants

Kuda enforces zero ambient authority. Functions cannot touch files, sockets, clocks, randomness, DOM nodes, GPUs, or subprocesses unless their signature declares a subsuming `uses /path:mode` clause and the enclosing `kuda.toml` manifest allows it. For fine-grained delegation between components, Kuda adds typed `capability` interfaces and linear 8-byte generational `Grant<Schema, Interface>` handles.

[[toc]]

## Capability Rows (`uses /path:mode`)

Every effectful function states its required authority right after its return type. A function with no `uses` clause is pure and cannot call effectful helpers.

```kuda
pkg config

func read_settings(path: str) -> ![]u8 uses /fs:ro {
    return fs.read_file(path)
}

func add_numbers(a: i64, b: i64) -> i64 {
    return a + b
}
```

### The Permission Mode Lattice

Modes form a strict lattice checked on every call site and `kuda.toml` allowlist:

| Mode | Meaning | Subsumes |
| --- | --- | --- |
| `none` | No access | `none` |
| `stat` | Metadata inspection only | `stat`, `none` |
| `ro` | Read-only access | `ro`, `stat`, `none` |
| `wo` | Write-only access | `wo`, `stat`, `none` |
| `rw` | Read and write access | `rw`, `ro`, `wo`, `stat`, `none` |
| `exec` | Subprocess execution (e.g. `/proc:exec`) | `exec`, `none` |
| `ctl` | Control operations (full authority for path prefix) | All modes |

Path prefixes follow directory boundaries: `/fs` subsumes `/fs/journal` and `/fs/journal/active.wal`, while `/fs` does **not** subsume `/fs2`.

### Common Namespace Prefixes

| Prefix | Subsystem |
| --- | --- |
| `/fs` | Filesystem reads, writes, `mmap_ro`, directory operations |
| `/net` | TCP/UDP sockets, HTTP, listeners |
| `/proc` | Subprocess execution (`proc.run`) |
| `/io/stdout`, `/io/stderr` | Standard output/error streams for non-debug builds |
| `/clock` | Monotonic time, wall clock, timers |
| `/rand` | Cryptographic randomness |
| `/dom` | Browser DOM handles inside `.kdm` `@island` components |
| `/nav` | Browser history and soft navigation |
| `/gpu` | Batched GPU command submission and buffers |
| `/unsafe` | Narrowed into `/unsafe/raw`, `/unsafe/ffi`, `/unsafe/mmio`, `/unsafe/asm` |

### Output, Diagnostics, and Debug-Exempt Prints

Kuda separates real program output, structured diagnostic logging, and temporary printf tracing into three layers:

1. **Program output (`uses /io/stdout:wo` or `/io/stderr:wo`)**: `print`, `println`, `eprint`, and `eprintln` with the matching capability row are always emitted and form part of the function's explicit authority contract.
2. **Built-in zero-alloc logging (`log.debug`, `log.info`, `log.warn`, `log.error`)**: Always-on diagnostics written to `stderr` with **zero capability contagion** (no `uses /io/stderr:wo` required). Controlled at compile time via `--log-level=off|error|warn|info|debug` (default `info` in release builds, `debug` under `--debug`/`-g` or `kuda test`). Elided cleanly inside `@realtime` functions and when `--log-level=off`.
3. **Debug-exempt bare `println`**: Bare `print`/`println` without `/io/stdout:wo` (and `eprint`/`eprintln` without `/io/stderr:wo`) are elided in default release builds (`debug == false`) and inside `@realtime` functions so `os_io=false` is preserved. This is why `examples/hello_cell.kd` compiles to an exact `1,280 B` release ELF and prints output only when built with `--debug`/`-g`, run via `kuda test`, or updated to declare `uses /io/stdout:wo`.

| Mechanism | Capability required | Default release | `--debug` / `kuda test` | `@realtime` |
| --- | --- | --- | --- | --- |
| `println` / `print` | `/io/stdout:wo` | Emitted | Emitted | Rejected |
| `eprintln` / `eprint` | `/io/stderr:wo` | Emitted | Emitted | Rejected |
| `log.error` / `warn` / `info` | None | Emitted (`--log-level`) | Emitted | Elided |
| `log.debug` | None | Elided | Emitted | Elided |
| Bare `println` / `eprintln` | None (debug-exempt) | Elided | Emitted | Elided |

## Manifest Allowlists (`kuda.toml` and `KD4202`)

Projects declare an upper bound on authority inside `[capabilities]` in `kuda.toml`. Even if a library function declares `uses /net:rw`, the compiler rejects the build with `KD4202` unless the project manifest grants it.

```toml
[package]
name = "worker"
version = "0.1.0"

[capabilities]
allow = ["/fs/data:ro", "/clock:ro", "/proc:exec"]
```

| Diagnostic | Rule |
| --- | --- |
| `KD4200` | Invalid Plan 9 capability mode outside the lattice |
| `KD4201` | Missing `uses /path:mode` row on caller for an effectful operation or callee |
| `KD4202` | Function `uses` row exceeds the `kuda.toml` `[capabilities]` allowlist |

```kuda no_check
pkg missing_cap

func illegal_open() -> !usize {
    arena a(4KiB) {
        let data = fs.read_file(a, "/etc/hosts")?
        return data.len
    }
}

func main() -> i32 {
    let _ = illegal_open()
    return 0
}
```

## Typed `cap` Schemas

A `cap` declaration maps a typed schema to a Plan 9 namespace mount point using `at "/..."`. Entries describe files and directories with exact element types and modes:

```kuda
pkg audio_caps

cap Samples at "/samples" {
    file "pcm": rw u8,
}
```

Standard Plan 9 schemas in `stdlib/plan9.kd` also define wire envelopes (`P9Header`, `P9Qid`), `OpenMode` (`Read`, `Write`, `RdWr`, `Append`), mount flags (`MOUNT_REPL`, `MOUNT_BEFORE`, `MOUNT_AFTER`, `MOUNT_READONLY`), and `ClockTree`:

```kuda
pkg clock_sample

cap ClockTree at "/clock" {
    file "mono": ro Duration,
    file "wall": ro u64,
    file "after": rw Duration,
}
```

## Typed Capability Interfaces and Grants

For runtime delegation with strict least-privilege attenuation, Kuda supports `capability` interface declarations, `@entry(...)` schema bindings, and linear 8-byte generational `Grant<Schema, Interface>` handles.

```kuda
pkg capiface

capability ReadWriteSamples {
    read(dst: []mut u8) -> !usize;
    write(src: []u8) -> !usize
}

capability ReadSamples {
    read(dst: []mut u8) -> !usize
}

cap Samples at "/samples" {
    file "pcm": rw u8,
}

@entry("pcm")
impl ReadWriteSamples for Samples {}

@entry("pcm")
impl ReadSamples for Samples {}

@budget(stack = 32KiB, alloc = 0)
func run_cap_flow(dst: []mut u8) -> !usize uses /samples/pcm:rw {
    let parent = Samples_open_pcm_as_ReadWriteSamples()?;
    let c1: Grant<Samples, ReadSamples> = delegate(&parent)?;
    let c2: Grant<Samples, ReadSamples> = delegate(&parent)?;
    let n1 = c1.read(dst)?;
    revoke(&c1);
    let n2 = c2.read(dst)?;
    revoke(&parent);
    clunk(c1);
    clunk(c2);
    clunk(parent);
    return n1 + n2;
}
```

### Generational Handles and Grant Tables

Each `Grant<Schema, Interface>` is a linear, move-only 8-byte handle packing a table slot index and a monotonic generation counter. Grant state lives outside fiber stacks in a fixed 256-entry table (keeping fiber stack overhead minimal).

- **Acquire**: opens a bound `@entry` on a schema and returns a live root grant.
- **Delegate (`delegate(&parent)?`)**: derives a child grant with equal or narrower path prefix, mode, and verb mask. Attempting to widen `ro` to `rw`, add verbs, or escape the path prefix fails with `KD4212` or `KD4215`.
- **Revoke (`revoke(&handle)`)**: invalidates the handle and every descendant derived from it transitively. Sibling grants derived from the same parent remain valid.
- **Clunk (`clunk(handle)`)**: consumes the linear handle and retires its slot, advancing the generation counter so any stale copy fails closed with errno `13` (`EACCES`). When a slot's generation wraps around, the slot is permanently retired.

:::warning
Missing capability adapters on restricted targets (such as WASM32 without imported `env.kd_grant_*` hooks) fail closed with errno `13`. Never fall back to unrestricted ambient access.
:::

### Capability Interface Diagnostics

| Diagnostic | Rule |
| --- | --- |
| `KD4210` | Unknown capability verb or invalid interface signature |
| `KD4211` | Missing, ambiguous, or incompatible capability schema binding |
| `KD4212` | Delegation widens path, mode, or verb authority |
| `KD4213` | Capability constraint lacks a valid witness |
| `KD4214` | Statically known use of a revoked grant |
| `KD4215` | Invalid delegation depth or namespace escape |

```kuda no_check
pkg escalate_bad

capability ReadOnly {
    read(dst: []mut u8) -> !usize
}

capability ReadWrite {
    read(dst: []mut u8) -> !usize;
    write(src: []u8) -> !usize
}

cap Store at "/store" {
    file "data": rw u8,
}

@entry("data")
impl ReadOnly for Store {}

@entry("data")
impl ReadWrite for Store {}

func widen_denied() -> !usize uses /store/data:rw {
    let ro = Store_open_data_as_ReadOnly()?;
    let rw: Grant<Store, ReadWrite> = delegate(&ro)?;
    clunk(rw);
    clunk(ro);
    return 0;
}
```

## Zero-Shell Subprocess Execution (`proc.run`)

Spawning external commands requires `uses /proc:exec`. Kuda avoids `/bin/sh -c` entirely and invokes executables directly with explicit argument arrays (`argv`), eliminating shell-injection vulnerabilities by construction.

```kuda
pkg tool

func check_version(bin: str) -> !usize uses /proc:exec {
    let out = proc.run(bin, ["--version"])?
    return out.len
}
```

:::tip
Pair `uses /proc:exec` with `allow = ["/proc:exec"]` in `kuda.toml`. In single-file KudaScript (`#!/usr/bin/env -S kuda run`), declare `uses /proc:exec` directly on `main` or helper functions.
:::

## Unsafe Sub-Capabilities

Low-level operations live under four explicit sub-capabilities rather than an unchecked escape hatch:

| Path | Permits |
| --- | --- |
| `/unsafe/raw` | Raw pointer dereferences (`*T`, `*mut T`) |
| `/unsafe/ffi` | `extern "C"` calls |
| `/unsafe/mmio` | `volatile_load` and `volatile_store` |
| `/unsafe/asm` | Inline assembly barriers (`asm.barrier()`) |

Audited wrappers marked `@audited_unsafe` let pure or safe callers reuse validated low-level helpers without propagating raw `/unsafe` privileges across an entire codebase.
