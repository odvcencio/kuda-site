# Compilation Targets, Cells, and Self-Hosting

[[toc]]

Every Kuda program is checked once, lowered to a single Typed MIR (`ir/`), and emitted by six specialized backends plus the self-hosted `kudac` compiler. This architecture guarantees consistent semantics across native servers, sandboxed micro-cells, browsers, Go services, portable cross-builds, and CUDA GPUs.

| Target | Package | Primary output | Typical use |
| --- | --- | --- | --- |
| `bin` | `emit/c23` | Default native executable via `ftlc`, `zig cc`, `clang`, or `gcc` (or zero-C `--cc=native`) | Static ELFs, M:N fibers, `cells` sandboxes, CLI tools |
| `wasm32` | `emit/wasm32` | Freestanding WebAssembly + `simd128` | Zero-import browser islands, WebGPU encoders, policies |
| `gopkg` | `emit/gopkg` | `CGO_ENABLED=0` Go package (Plan 9 `.s` + pure-Go twin) | Hot kernels inside Go codebases without CGo |
| `portable` | `emit/portable` | Pure-Go cross-builder (`9` OS/arch targets) | Zero-C builds for Plan 9, FreeBSD, macOS, Windows, WASI |
| `js` | `emit/js` | Minified `@target(js)` MIR ES2022 modules | Core `boot.js` and lazy KGPU v2 `gpu.js` |
| `ptx` | `emit/ptx` | CUDA PTX compute kernels (`sm_90`, `sm_120`) | Parallel loops, reductions, bfloat16, argmax, warp top-k |

## Default Native Binary Backend (`bin`)

The default `bin` target (implemented in `emit/c23`) emits native executables via `ftlc`, `zig cc`, `clang`, or `gcc` across six platforms (`linux`, `darwin`, and `windows` on `amd64` and `arm64`), or directly with zero C compiler via `--cc=native`. Output extensions (`.wasm`, `.js`, `.ptx`) infer their target automatically when `--target` is omitted. Runtime subsystems are strictly opt-in so small programs carry zero dead runtime bytes.

```sh
kuda build -o dist/hello examples/hello_cell.kd
kuda build --target=bin --profile=freestanding -o dist/tiny kernel.kd
kuda build --platform=linux/amd64,darwin/arm64,windows/amd64 -o dist/app .
kuda build --platform=all --attest -o dist/app .
```

:::note
`examples/hello_cell.kd` builds to an exact `1,280 B` static ELF in release mode because bare `println` calls without `uses /io/stdout:wo` are debug-exempt and elided when `debug == false`. Build with `--debug` or add `uses /io/stdout:wo` to emit stdout in release binaries.
:::

### Opt-in runtime components

- **Pure leaves**: Zero libc calls, zero OS I/O, zero heap allocations. `hello_cell.kd` compiles to an exact `1,280 B` static ELF with `zero_alloc=true`.
- **M:N fiber scheduler (`--runtime=fibers`)**: Default concurrency runtime using `4 KiB` pure stacks and automatic `32 KiB` stacks when durable `fs.*` or `net.*` primitives are referenced. Stack canaries execute inside `kd_fiber_suspend`.
- **Linux `epoll` netpoller**: Enabled automatically when `net.*` I/O is used, providing microsecond wakeup with `EPOLLONESHOT`, 32-bit generation tags, and non-Linux POSIX `poll()` fallback.
- **Process execution (`proc.run`)**: Enabled only when a module calls `proc.run` under `uses /proc:exec`. Uses `fork` and `execv` with zero shell invocation, bounded stack `argv` (up to 32 arguments), non-blocking `poll` pipes, and `CLOCK_MONOTONIC` timeout enforcement returning errno `110` (`ETIMEDOUT`).
- **Capability Grant tables**: Fixed 256-entry tables outside fiber stacks, emitted only when a module declares or uses `Grant<Schema, Interface>` handles.

### Native `bin` optimization and verification flags

| Flag | Purpose |
| --- | --- |
| `--cc=auto\|native\|ftlc\|zig\|clang\|gcc\|portable` | Select C or zero-C compiler backend |
| `--opt=-O0\|-O2\|-O3` | Override optimization level (`-O0` implied by `--debug`) |
| `--diff-opt` | Differential check comparing `ftlc -O0` vs `ftlc -O3` |
| `--proof-opt` | Elide proven bounds, divide-by-zero, and overflow checks |
| `--opt-dce` | Enable call-graph dead-function elimination |
| `--explain` | Emit pipeline optimization and fusion proof explanation |
| `--instrument=counts` | Add saturating worker-local loop counters |
| `--simd=auto\|scalar\|avx2\|neon\|simd128` | Select SIMD code generation mode |

:::tip
Use `--no-mir-opt` only while bisecting optimizer behavior. Default Typed MIR optimization is deterministic and verified for strict pre-/post-optimization parity.
:::

## Freestanding WebAssembly (`emit/wasm32`)

The `wasm32` target emits compact, freestanding WebAssembly modules with optional `simd128` instructions and zero WASI or libc dependencies.

```sh
kuda build --target=wasm32 -o dist/client.wasm client.kd
```

- Pure compute modules and browser islands emit zero host imports.
- Linear `Grant` handles pack `{slot: u32, generation: u32}` into `i64` values and import `env.kd_grant_*` only when reachable.
- `proc.run` returns errno `95` (`EOPNOTSUPP`) cleanly without synthesizing host imports.
- Wide `i128` and `u128` values, closures, fused iterators, rich error unions, and `Vec<T, N>` vectors execute identically to native `bin` builds.

```kuda
pkg wasm_kernel

@export("dot4")
@budget(stack = 4KiB, alloc = 0)
func Dot4(xs: []f32, ys: []f32) -> f32 {
    if xs.len < 4 || ys.len < 4 { return 0.0f32 }
    let a: Vec<f32, 4> = simd.load(xs, 0)
    let b: Vec<f32, 4> = simd.load(ys, 0)
    return simd.reduce_add(a * b)
}
```

## Penalty-Free Go Interop (`emit/gopkg`)

Production Go services often require `CGO_ENABLED=0` for fast cross-compilation, static binaries, and `-race` visibility. Because Go's built-in assembler (`cmd/asm`) is a Plan 9 assembler, `emit/gopkg` pairs `ftlc -O3` position-independent machine code inside `NOSPLIT` Plan 9 `.s` files with an auto-generated pure-Go MIR twin from the same `.kd` source.

| Workload (Linux x86-64, GOMAXPROCS=1) | Pure Go | CGo | Kuda `gopkg` (`CGO_ENABLED=0`) |
| --- | ---: | ---: | ---: |
| `NoopWirePing` | `0.84 ns/op` | `47.99 - 50.24 ns/op` | `1.22 - 1.40 ns/op` (`0 allocs`) |
| `VerifyCellMagic` (`152 B`) | `1.59 ns/op` | `53.75 ns/op` | `2.33 ns/op` (`0 allocs`) |
| `DecodeGSXMHeader` (`24 B`) | `2.40 ns/op` | `49.20 ns/op` | `3.08 ns/op` (`0 allocs`) |
| `DotProductF32` (`16,384` floats) | `8,334 ns/op` | `1,333 ns/op` | `866.8 - 887.4 ns/op` (`147.7 - 151.2 GB/s`) |
| `BatchAABBFrustumCullF32` (`16K` boxes) | `9,167 ns/op` | `2,968 ns/op` | `2,852 ns/op` (`114.9 GB/s`) |

```sh
kuda build --target=gopkg --pkg kernels --emit-parity-test -o internal/kernels kernel.kd
kuda build --target=gopkg --purego --pkg kernels -o internal/kernels kernel.kd
```

- Normal Go builds run the `NOSPLIT` Plan 9 assembly leaves at native AVX2 or NEON speed without CGo overhead.
- Builds with `-race` or unsupported architectures automatically select the pure-Go twin generated from identical Typed MIR.
- Pass `--emit-parity-test` to generate 1,000-trial differential parity and race tests alongside the package.

## Portable Zero-C Builder (`emit/portable`)

When a C compiler is unavailable or reproducible cross-compilation across exotic operating systems is required, `--cc=portable` compiles Typed MIR directly through Go without invoking C tooling.

```sh
kuda build --cc=portable --platform=darwin/arm64,plan9/amd64,wasip1/wasm -o dist/p .
```

The portable builder supports nine targets: `linux/amd64`, `linux/arm64`, `darwin/amd64`, `darwin/arm64`, `windows/amd64`, `windows/arm64`, `freebsd/amd64`, `plan9/amd64`, and `wasip1/wasm`. Outputs are byte-for-byte reproducible.

## Pure-MIR Browser JavaScript (`emit/js`)

Kuda ships zero hand-written `.js` runtime files inside `emit/js/`. Both browser ES2022 modules are lowered directly from Kuda `@target(js)` Typed MIR and minified through `emitjs.Emit` with dead-code elimination:

| Module | Flag | Minified raw | Gzip-9 | Exports |
| --- | --- | ---: | ---: | --- |
| `boot.js` | `--browser-runtime` | `8,161 B` | `3,787 B` | `applyGSXM`, `createBridge`, `managedLink`, `swapPage`, `navigation`, `boot`, `connectLive` |
| `gpu.js` | `--gpu-runtime` | `10,989 B` | `4,607 B` | `decodeKGPU`, `createGPUPlayer` |

```sh
kuda build --target=js --browser-runtime -o dist/boot.js
kuda build --target=js --gpu-runtime -o dist/gpu.js
```

`boot.js` never statically imports `gpu.js`. It loads `gpu.js` via dynamic `import()` only when a `[data-shimu-scene]` element exists on initial load or arrives during soft navigation. Pages without islands or 3D scenes ship `0 B` of JavaScript.

:::note
The `js` target enforces runtime sink guards and Plan 9 `Fid` capability attenuation across `/nav`, `/dom`, and `/gpu`.
:::

## CUDA PTX GPU Compute (`emit/ptx`)

The `ptx` target lowers `@parallel` / `par for` loops and `@fastmath` reductions directly to CUDA PTX compute kernels targeting `sm_90` and `sm_120`.

```sh
kuda build --target=ptx --march=sm_90 -o dist/kernel.ptx kernel.kd
```

Specialized kernel codegen flags support modern inference and scientific workloads:

| Flag | Kernel capability |
| --- | --- |
| `--ptx-groups=N` | Grouped PTX kernels for up to `N` jobs (`1..32`) |
| `--ptx-rows` | Row-batched PTX entries for block reductions with a map |
| `--ptx-block-rows` | 256-thread block per `@fastmath` PTX row sum |
| `--ptx-split-rows` | Split PTX row argmax and fast column-major sums |
| `--ptx-batch-rows=N` | Share one weight row across `N` vectors per warp (`2..8`) |
| `--ptx-indexed-rows` | Select matrix banks from device indices for row sums |

PTX kernels also cover `bfloat16` arithmetic, fast `exp2`/`exp`, and warp-level `top-k` selection.

## Tier-1 Cells Sandbox (`cells`)

`kuda cell-run` compiles a `.kd` program to a zero-alloc static ELF and executes it inside a hardened Linux namespace sandbox using `CLONE_NEWUSER`, `NEWNS`, `NEWPID`, `NEWUTS`, `NEWIPC`, and `NEWNET`, overlayfs root isolation, Landlock filesystem rules, and Seccomp-BPF syscall filtering.

```sh
kuda cell-run examples/hello_cell.kd --cap9p --diff-opt
```

Sealed `CELLBIN\x01` artifacts begin with a compile-time verified `152 B` header carrying alignment, manifest offset, table of contents offsets, unpacked size, Merkle root, and base ABI hash.

## Self-Hosted Compiler (`selfhost/` and `kudac`)

Kuda ships a self-hosted compiler written entirely in Kuda (`selfhost/compiler.kd`) alongside the full native `kudac` CLI (`kudac/`).

- **Bootstrap fixed point**: Stage 0 (Go compiler) compiles `selfhost/compiler.kd` into Stage 1, Stage 1 emits Stage 2, and Stage 2 emits Stage 3. Both emitted source (`253,095 B`) and static ELF binaries (`116,224 B`) match bit-for-bit (`sha256(stage2) == sha256(stage3)`), with `75/75` functions verified `allocates: null`.
- **Stage-2 native batch parser (`emit/c23parser`)**: Passes `100/100` byte-exact CST S-expression parity against `gotreesitter` with zero engine allocations or syscalls.
- **Native `kudac` CLI**: Achieves `33/33` oracle parity with the Go CLI on `check`, `lint`, `fmt`, `verify`, `pkg`, `build`, and `version`, producing a static ELF over `100x` smaller than the Go binary with standalone native LSP and MCP servers.

```sh
kuda bootstrap
kuda bootstrap --emit-kudac
kuda emit-c23-parser -o dist/c23parser
```

:::warning
Stage-2 and Stage-3 self-host checks verify determinism without relying on timestamps or pointer iteration order. Any non-deterministic map order or ambient syscall breaks the cryptographic fixed point.
:::
