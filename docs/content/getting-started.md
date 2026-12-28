# Getting Started with Kuda

[[toc]]

Kuda is a zero-GC systems, web, 3D, scientific, and formal-verification language built around Plan 9 capability discipline and a single Typed MIR. One source tree compiles to native binaries (`bin`, via `ftlc`, `zig cc`, `clang`, or `gcc`), pure-Go `portable` binaries, `gopkg` dual-mode Go packages, freestanding `wasm32` modules, minified `@target(js)` ES modules, and CUDA PTX compute kernels.

This guide walks from installation through creating a project, configuring `kuda.toml`, building a `1,280 B` static ELF binary, running the daily toolchain loop, and writing single-file executable KudaScripts.

## Install and Verify the Toolchain

Build the `kuda` CLI from source using Go 1.25 or later, then verify every detected backend and optional C compiler with `kuda doctor`.

```sh
git clone https://github.com/odvcencio/kuda.git
cd kuda
GOWORK=off go build -o kuda ./cmd/kuda
./kuda version
./kuda doctor
```

`kuda version` prints the active compiler release (`kuda 0.11.0`, Delta Andromedae). `kuda doctor` checks available host C compilers (`ftlc`, `zig`, `clang`, `gcc`), Go toolchain support, and target availability.

| Command | Purpose |
| --- | --- |
| `kuda version` | Print compiler version and optional release revision |
| `kuda doctor` | Probe host compilers, linkers, and target backends |
| `kuda new <name>` | Scaffold a new project directory with `kuda.toml` and starter files |
| `kuda init` | Initialize `kuda.toml` inside an existing directory |
| `kuda help` | Show the complete CLI command reference |

:::tip
For static zero-libc Linux binaries down to `1,280 B`, install `ftlc` alongside `kuda`. When `ftlc` is absent, `kuda build` (`--target=bin`) automatically falls back to `zig cc`, `clang`, or `gcc`, and `--cc=native` or `--cc=portable` builds cross-platform binaries with no C compiler at all.
:::

## Create a Project

Scaffold a project with `kuda new`:

```sh
kuda new hello_cell
cd hello_cell
```

Kuda uses a flat Go-style package layout. One directory equals one package, test files end in `*_test.kd` and are excluded from production builds, and mixing different `pkg` declarations in the same directory is rejected with `KD5005`.

```text
hello_cell/
├── kuda.toml
├── kuda.lock
├── main.kd
└── main_test.kd
```

Exports use pure Go capitalization visibility with zero visibility keywords. An identifier starting with an uppercase letter (`Open`, `Header`, `ReadFrame`) is exported from its package. An identifier starting with a lowercase letter (`parse_len`, `slot`) is private to its package. Packages placed under an `internal/` directory can only be imported by sibling or descendant packages rooted at the parent of `internal/` (`KD5004`).

:::warning
Kuda has no `pub` keyword and rejects legacy `fn`, `let mut`, and `::` path syntax at parse time. Always write `func`, `var` or `mut` bindings, and dotted `.` paths.
:::

## The `kuda.toml` Manifest Schema

`kuda.toml` lives at the module root. Commands such as `kuda build`, `kuda check`, `kuda run`, and `kuda verify` walk upward to find the nearest `kuda.toml`, so running commands from subdirectories works seamlessly.

```toml
[package]
name = "hello_cell"
version = "0.1.0"
edition = "2026"

[dependencies]
shimu = { path = "../shimu" }
codec = { path = "../codec", caps = ["/fs/data:ro"], pure = false }

[capabilities]
allow = ["/fs/data:ro", "/io/stdout:wo", "/proc:exec"]

[targets]
enabled = ["bin", "wasm32"]

[profile]
opt = "O3"
```

### Manifest Sections

| Table | Key | Description |
| --- | --- | --- |
| `[package]` | `name`, `version`, `edition`, `src_dir` | Module identity, semver version, edition (`"2026"`), optional source root |
| `[workspace]` | `members` | List of member directory paths for multi-package workspace builds |
| `[dependencies]` | `path`, `version`, `caps`, `pure`, `unsafe`, `max_arena` | Local path or versioned dependencies with default-deny capability and arena ceilings |
| `[capabilities]` | `allow` | Module-wide Plan 9 capability allowlist (`KD4202` rejects functions exceeding it) |
| `[targets]` | `enabled` | Target names enabled for builds (`bin`, `wasm32`, `gopkg`, `portable`, `js`, `ptx`) |
| `[profile]` | `opt` | Default optimization profile applied to builds |

:::note
Quoted relative imports are rejected with `KD5003`. Use module-rooted dotted imports such as `import std.math` or `import shimu.net.http`, and keep every resolved path inside the module root or declared dependency directories.
:::

## Build the `1,280 B` `hello_cell` Binary

A minimal Kuda program with no ambient OS I/O or optional runtimes compiles to a static `1,280 B` ELF binary via `ftlc`:

```kuda
pkg main

func main() -> i32 {
    return 0
}
```

Compile and inspect the build receipt (`bin` is the default target, and `-o` infers `.wasm`, `.js`, and `.ptx` automatically):

```sh
kuda build -o dist/hello_cell .
kuda build --target=bin -o dist/hello_cell .
ls -lh dist/hello_cell
kuda verify-receipt dist/hello_cell dist/hello_cell.kdreceipt.json
```

Kuda tree-shakes every optional runtime subsystem (Plan 9 namespace mounts, string helpers, networking, durable filesystem, atomics, subprocess execution, 128-bit math helpers, and fiber scheduling) unless the reachable call graph actually uses it. As a result, `hello_cell` emits zero heap allocations (`"allocates": null`), zero optional runtimes, and a byte-for-byte reproducible `1,280 B` static ELF.

In `examples/hello_cell.kd`, `println` calls do not declare `uses /io/stdout:wo`, so default release builds elide them to keep `os_io=false` and the exact `1,280 B` binary size. Pass `--debug` (or add `uses /io/stdout:wo` to `main`) when you want stdout emitted in release builds.

Cross-compile multiple OS/arch artifacts in a single invocation with `--platform`, or infer `wasm32` from the output extension:

```sh
kuda build --platform=linux/amd64,darwin/arm64,windows/amd64 -o dist/app .
kuda build --platform=all -o dist/app .
kuda build -o dist/hello_cell.wasm .
```

## Reproducible Builds and `kuda.lock` v2

Kuda locks source hashes, manifests, dependency capabilities, and stdlib digests in `kuda.lock` (v2). Run `kuda lock` to record or refresh the lockfile, `kuda audit` to verify dependency capability ceilings (`KD4305` and `KD4306`), and pass `--locked` on CI builds to fail closed on any drift (`KD5010`).

```sh
kuda lock
kuda audit
kuda build --locked --target=bin -o dist/app .
```

Packaged `.kdmod` archives support Ed25519 and hybrid `ed25519+wots-sha256` signatures via `kuda mod pack` and `kuda mod verify`. Incremental builds store content-addressed artifacts inside `.kuda/cache/` keyed by compiler version (`kuda-0.11.0`, cache schema `v7`), target, pointer width, manifest digest, and source hashes. Pass `--no-cache` whenever you want a clean build from scratch.

## Daily CLI Loop

Most projects use a tight six-command workflow:

```sh
kuda fmt --check .
kuda check .
kuda lint .
kuda test .
kuda verify --fusion .
kuda build --target=bin -o dist/app .
```

| Command | Role in the Loop |
| --- | --- |
| `kuda fmt [--check]` | Format `.kd` source files deterministically (`--check` exits non-zero on drift) |
| `kuda check` | Run full type, ownership, borrow, and capability checking |
| `kuda lint` | Audit architectural and style rules (`KD7001`–`KD7014`) |
| `kuda test` | Execute built-in `test`, `unit`, `integration`, `table`, `property`, and `bench` suites |
| `kuda verify [--fusion]` | Verify `@realtime`, contracts, `@fsm`, budgets, constant-time rules, and loop-fusion proofs |
| `kuda explain --line N --json` | Inspect `@wire` layouts, capability rows, and fusion proofs without executing user code |
| `kuda build` | Optimize Typed MIR and emit target output plus deterministic v2 `.kdreceipt.json` |
| `kuda run` | Compile (with caching) and execute a project or single-file script |

Use `kuda build --explain --instrument=counts --receipt out.kdreceipt.json` to attach proof explanations and deterministic saturating execution counters during profiling. Pass `--profile-out run.json` to `kuda run` to write counter measurements separately from the deterministic build receipt.

## Single-File KudaScript (`#!/usr/bin/env -S kuda run`)

For automation, build helpers, and CLI filters, Kuda supports executable single-file scripts that omit `pkg main`. Add a shebang line at the top, mark the file executable (`chmod +x hello.kd`), and run it directly.

```kuda
#!/usr/bin/env -S kuda run

func main() -> i32 uses /io/stdout:wo, /io/stdin:ro {
    let arg: str = if os.argc() > 1 { os.argv(1) } else { "none" }
    arena scratch(4KiB) {
        let data: []u8 = io.read_stdin(scratch)
        let text: str = str.from_bytes(data)
        println("arg={} stdin={} len={}", arg, text, data.len)
    }
    return 0
}
```

Execute it with piped input and command-line arguments:

```sh
chmod +x hello.kd
printf 'stream-payload' | ./hello.kd delta
```

You can also pipe a script straight from stdin using `-`:

```sh
printf 'func main() -> i32 uses /io/stdout:wo { println("FROM_STDIN"); return 0; }\n' | kuda run --no-cache -
```

### Script Cache and Capabilities

Kuda compiles scripts into native ELF binaries stored with mode `0700` inside `KUDA_SCRIPT_CACHE` (or the default user cache directory). Warm invocations reuse the exact cached binary without recompiling. Even inside single-file scripts, capability rules fail closed: reading stdin uses an `arena` buffer and `io.read_stdin(scratch)`, writing stdout requires `uses /io/stdout:wo`, and executing external binaries without a shell requires `uses /proc:exec` with `proc.run`.

```kuda
#!/usr/bin/env -S kuda run

func main() -> i32 uses /proc:exec, /io/stdout:wo {
    let args: [1]str = ["kuda-script"]
    var out: [256]u8
    var out_len: usize = 0
    let res = proc.run("/bin/echo", args[0..1], b"", out[0..256], &mut out_len, 2000)
    if res.err != 0 {
        return res.err
    }
    let text: str = str.from_bytes(out[0..out_len])
    println("exit={} out={}", res.val, text)
    return 0
}
```

:::note
Single-file scripts can also import `std.*` and `x.*` modules directly (for example `import ( x.web )`). The CLI detects those imports and automatically routes the script through the package resolver.
:::
