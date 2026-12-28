# Why Kuda

[[toc]]

Most languages ask you to pick two of three properties: low-level memory control without garbage collection, fast and pleasant day-to-day ergonomics, and strong compile-time safety guarantees across deployments. Kuda (`δ&`, Delta Andromedae) is engineered to deliver all three from a single small specification by borrowing the cleanest ideas from Plan 9, Go, Swift, and verified native systems compilation.

## The Design Problem

Modern systems teams often split one product across four toolchains: C or Rust for hot paths, Go for servers and CLIs, TypeScript plus a bundler for the browser, and CUDA or WGSL for compute and 3D rendering. Every boundary introduces serialization glue, divergent error semantics, duplicated validation, and fresh security exposure.

Kuda collapses those boundaries by compiling one source language into one Typed MIR (`ir/`), then emitting six specialized backends from that single source of truth:

| Target | Backend | Primary Role |
| --- | --- | --- |
| `bin` | `emit/c23` | Tiny static ELFs (`1,280 B` minimum), M:N fibers, `epoll`, `proc.run`, native libs |
| `portable` | `emit/portable` | Zero-C `CGO_ENABLED=0` cross-builds across 9 platforms (`~100 ms` each) |
| `gopkg` | `emit/gopkg` | Dual-mode Go package: `NOSPLIT` Plan 9 `.s` + pure-Go MIR twin for `-race` |
| `wasm32` | `emit/wasm32` | Freestanding `wasm32` + `simd128` modules with zero WASI or libc |
| `js` | `emit/js` | Zero hand-written `.js` files: minified `@target(js)` MIR split `boot.js` + lazy `gpu.js` |
| `ptx` | `emit/ptx` | CUDA PTX compute kernels (`sm_90`/`sm_120`) for parallel loops and reductions |

## Plan 9 Capability Roots

Plan 9 from Bell Labs replaced ambient global authority with small, explicit, per-process namespaces. Kuda brings that discipline into the type system and compiler receipts.

Every side-effecting function declares its exact authority in a `uses` clause:

```kuda
pkg philosophy

func ReadHeader(path: str, buf: []mut u8) -> !usize uses /fs:ro {
    let fd: i32 = fs.open_ro(path)?
    defer fs.close(fd)
    return fs.pread(fd, 0, buf)?
}
```

A function without `uses` is statically pure. It cannot open files, create sockets, read the system clock, sample entropy, or spawn subprocesses. At the project level, `kuda.toml` enforces `[capabilities]` allowlists (`KD4202`), and `kuda.lock` v2 records capability ceilings for every dependency (`KD4305` and `KD4306`).

Unlike coarse process-level sandboxes written as separate YAML files after the fact, Kuda synthesizes capability tables, Landlock/Seccomp descriptions, and browser bridge guards directly from the verified function rows.

## Zero-GC Without `'a` Lifetime Annotations

Garbage collectors simplify code at the cost of tail-latency spikes, hidden heap churn, and runtime weight that disqualifies freestanding WASM or `1,280 B` ELFs. Manual `malloc`/`free` avoids GC pauses but opens use-after-free, double-free, and leak bugs. Full Hindley-Milner lifetime annotations (`'a`) prevent those bugs at the cost of heavy cognitive load inside ordinary application code.

Kuda uses **stratified ownership** instead of general lifetime parameters:

1. **Stack and value types by default**: Scalars, structs, enums, and fixed arrays live on the stack and pass/return by value with zero implicit heap allocation.
2. **Lexical `arena` blocks**: Bulk dynamic work allocates from explicit bump-pointer arenas (`arena scratch(4KiB) { ... }`). Escape analysis (`ArenaDepth`) guarantees no reference or slice escapes a shorter-lived arena (`KD3002`).
3. **Disjoint mutable slice borrows**: `split_at_mut_left` / `split_at_mut_right` and range checks (`[0..mid]` alongside `[mid..buf.len]`) prove non-overlapping mutation statically without runtime locks.
4. **Borrowed `view` structs**: Temporary projections carry explicit ownership discipline so parsers and serializers stay zero-copy.
5. **`linear` move-only handles**: File descriptors, Plan 9 `Fid`s, and typed `Grant` handles must be consumed or closed exactly once (`KD3010`, `KD3011`).

The result is deterministic zero-GC memory safety with function signatures that read like Go or Swift.

## One Typed MIR, Six Verified Targets

In Kuda, type checking, ownership verification, capability checking, const evaluation, closure lowering, iterator fusion, and error-set canonicalization all happen before backend emission. Backends never re-invent language semantics.

```text
.kd / .kdm source
      │
      ▼  grammar/kuda.bin (GLR=0)
  Syntax Tree
      │
      ▼  frontend/ (sema, borrows, caps, closures, errors)
  Typed MIR (ir/) ◄──► verify/ (realtime, fusion, contracts, FSM, MIRI)
      │
      ├──► emit/c23       (static ELF, ftlc/zig/clang/gcc)
      ├──► emit/portable  (zero-C 9-target builder)
      ├──► emit/gopkg     (Go package + Plan 9 asm)
      ├──► emit/wasm32    (freestanding wasm32 + simd128)
      ├──► emit/js        (minified ES2022 MIR runtime)
      └──► emit/ptx       (CUDA PTX kernels)
```

Because every backend consumes the exact same Typed MIR, Kuda runs differential parity suites across `miri`, `bin`, `wasm32`, `gopkg`, `portable`, and `js` simultaneously. A subtle shift bug, overflow trap, or iterator ordering mismatch is caught before merge.

## Strictly `GLR=0` Grammar

A language meant for both humans and coding tools must parse unambiguously, quickly, and reproducibly. Kuda's grammar (`grammar/grammar.go`) compiles to a compact binary blob (`grammar/kuda.bin`, `30,895 B` with `1,295` states and `351` symbols) with **zero GLR conflicts** (`glr_conflicts=0`).

- Zero external C scanner code is required.
- The exact same `kuda.bin` blob drives Go `frontend/`, the freestanding native parser (`emit/c23parser`, `100/100` parity at `88+ MB/s`), `lsp`, `gotreesitter` syntax highlighting, and the self-hosted `kudac` compiler.
- Ambiguous constructs and legacy aliases are rejected outright rather than patched with fragile parser hacks.

## Core Architectural Invariants

Kuda guards its own architecture automatically in CI via `lint/arch_guard_test.go` (`AuditRepoArchitecture`) and enforces the same rules on user code via `kuda lint`.

| Code | Invariant | Why It Matters |
| --- | --- | --- |
| `KD7001` | Coarse `/gpu` boundary | Never call `p9.read` or `p9.write` element-by-element inside loops. Batch work into framed GPU commands. |
| `KD7002` | Coarse batched `.kdm` DOM patches | Emit at most one fused 24-byte `GSXM` frame per event dispatch rather than chatty per-field writes. |
| `KD7003` | No synthetic `memfs` inside pure passes | Use typed structs, slices, arenas, and `Idx<T>` slabs in memory. Reserve `memfs` for tests and `rfork` boundaries. |
| `KD7004` | Minimal 7-verb `cap` schemas | Keep `cap` blocks compact (`<= 16` entries, `<= 3` path segments) so authority remains auditable. |
| `KD7010` | No unused locals | Flag dead local bindings (ignoring `_`-prefixed names) to reduce accidental bugs. |
| `KD7011` | No dead constant branches | Surface `if true`, `if false`, and `while false` branches. |
| `KD7012` | Budgeted disk writes | Warn when filesystem writes omit `@budget(disk_write=...)` or `disk.set_write_budget`. |
| `KD7013` | Verified `.kdm` islands | Flag interactive `@island` signals lacking `@invariant` or `@eventually` specifications. |
| `KD7014` | No unused imports | Keep dependency graphs minimal and explicit. |

:::note
Good engineering stays small at rest. In Kuda, unused features cost zero bytes in the emitted binary, zero milliseconds in the build, and zero entries in the capability table.
:::

## Built-In Proofs Without a Separate Tool

Formal verification often dies because it lives in an optional second language nobody keeps in sync. Kuda attaches lightweight proofs directly to functions:

- **`@realtime`** proves no heap allocation, blocking I/O, locks, spawns, or unbounded channels exist anywhere in the reachable call graph.
- **`@deterministic`** verifies bit-reproducible math across platforms using Kuda's zero-libm `std.math` library.
- **`@prove_fused`** and **`@assert_fact(fused = true)`** run an independent CFG/storage verifier (`verify/fusion.go`) confirming single traversal and zero intermediate allocation.
- **`@budget(stack = 32KiB, alloc = 0)`** enforces per-function stack and allocation bounds.
- **`@fsm` / `@transition`** verifies state-machine reachability and exports TLA+ or Lean 4 obligations.

Every build records those verified facts in a deterministic version 2 `.kdreceipt.json` receipt so reviewers, deployment gates, and CI pipelines can verify artifact properties without trusting prose claims.

## When Kuda Fits Best

:::tip
Reach for Kuda when you need deterministic latency, tiny deployable binaries, auditable capability boundaries, or shared logic across native servers, freestanding WASM, browser islands, and GPU kernels.
:::

- **Edge and embedded services**: `1,280 B` to `200 KiB` static ELFs with zero GC pauses and explicit stack budgets.
- **Security-sensitive daemons and sandboxes**: Plan 9 capability rows, fail-closed `kuda.lock` allowlists, and zero-shell `proc.run`.
- **Full-stack zero-Node web apps**: Native SSR, 3-tier JS budgets (`0 B` static, `3.7 KB` gz `boot.js`, lazy `4.6 KB` gz `gpu.js`), and `GSXM` reactive islands.
- **Scientific, DSP, and 3D pipelines**: Portable SIMD `Vec<T, N>`, deterministic math, CUDA PTX kernels, and `KGPU v2` WebGPU replay from one codebase.
