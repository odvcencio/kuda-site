# Verification, Proofs, and Receipts

Kuda treats verification as part of the normal compiler pipeline rather than an optional external tool. Pure signatures, Plan 9 `rfork` isolation, contract attributes, state-machine specs, independent loop-fusion checks, and deterministic receipts form one continuous ladder from millisecond static proofs up to TLA+ temporal liveness and Lean 4 theorems.

[[toc]]

## Why Kuda Is Verifiable by Design

1. **Purity is in the signature**: any function with an empty `uses` row (`ir.Func.IsPure() == true`) cannot perform I/O or mutate globals, and returns errors as values (`!T` or `T ! E`). Pure functions map directly to total mathematical definitions in Lean 4.
2. **Closed state machines via `rfork`**: stateful code interacts only with its mounted Plan 9 namespace. Pairing `rfork` with `verify.FaultyMemFs` (separating volatile page cache from durable `fsync` barriers) and `verify.VirtualClock` turns crash recovery and concurrent protocols into finite-state transition systems.
3. **Explicit epistemic verdicts**: every verification output states exactly what was established:

| Verdict | Meaning |
| --- | --- |
| `proved` | Exhaustive state exploration or static/Lean obligation discharged with `0` violations |
| `bounded` | Model checking finished up to `MaxStates` / `MaxDepth` with `0` violations |
| `sampled` | Property or differential testing passed `N` randomized trials |
| `violated` | Concrete counterexample found, ShortLex-shrunk, and sealed with a replay token |
| `unknown` | Unchecked or vacuous specification |

## The Three-Tier Verification Ladder

```sh
kuda verify .
kuda verify --json main.kd
kuda verify --fusion .
kuda verify --emit-tla ./specs .
kuda verify --emit-lean ./proofs .
```

| Tier | Engine | What It Checks |
| --- | --- | --- |
| Tier 1 | `verify/proof.go` | Zero-dependency interval and difference-logic (`x - y <= c`) abstract interpreter for slice bounds, division by zero, `@wire` sizes, `Dec128` scale, `@requires`/`@ensures`, and `@decreases` termination |
| Tier 2 | `verify/model.go`, `verify/tla_export.go` | Hermetic `rfork` (`FaultyMemFs` + `VirtualClock`) BFS model checking, ShortLex shrinking, iterative Tarjan-SCC `WF`/`SF` temporal liveness, and `.tla`/`.cfg` export |
| Tier 3 | `verify/lean_export.go` | Standalone Lean 4 definitions and theorems, parse-validated in-process via `gotreesitter/grammars/lean` |

## Contract Attributes

Attach preconditions, postconditions, invariants, and static facts directly to declarations:

```kuda
pkg ledger

@requires(balance >= amount)
@ensures(result <= balance)
func settle_transfer(balance: u64, amount: u64) -> u64 {
    return balance - amount
}

@assert_fact(allocates = false)
func double(x: i64) -> i64 {
    return x * 2
}
```

When `kuda verify` proves a slice index or non-zero divisor statically, it marks the obligation `PROVEN_STATIC` with `guard_elided: true`, feeding directly into codegen to drop redundant runtime checks. If an input can violate the obligation, `kuda verify` prints a concrete counterexample with exact witness values and source span.

:::tip
For helper functions that read/write slices by index (such as `word`, `put`, or `crc32c`), explicit guards like `if b.len < 4 || p > b.len - 4 { return 0; }` turn `COUNTEREXAMPLE` findings into `PROVEN_STATIC` and let the optimizer elide the inner bounds checks.
:::

## Budgets and `@realtime` Proofs

`@budget(...)` and `@realtime` activate call-graph analyses inside `verify/freestanding.go` and `verify/realtime.go`:

- **`@budget(stack = 32KiB, alloc = 0)`**: computes `peak(f) = frame(f) + max(peak(callee))` across simultaneously live calls including cleanup paths and deferred calls. Hard fiber ceiling is `32,768 B` (`32,624 B` usable after 16 B canary and 128 B entry adjustment). Exceeding stack triggers `KD8003`; reachable allocation under `alloc = 0` triggers `KD8007`.
- **`@realtime`**: checks every reachable callee for blocking filesystem/network I/O, heap allocation, blocking syscalls, unbounded locks, fiber creation, unverified indirect dispatch, hidden runtime init, and blocking channels. Also verifies zero `.context(...)` trace operations survive specialization (`KD3209`).

```kuda
pkg dsp_rt

@realtime
@budget(stack = 32KiB, alloc = 0)
func process_sample(x: f32, gain: f32) -> f32 {
    return x * gain
}
```

## Finite State Machines (`@fsm` and `@transition`)

Declare explicit state enums and allowed transitions to verify protocol state machines statically:

```kuda
pkg proto

@fsm
enum ConnState : u8 {
    Closed = 0,
    Open = 1,
    Draining = 2,
}

@transition(from = Closed, to = Open)
func open_conn(s: ConnState) -> ConnState {
    return ConnState.Open
}

@transition(from = Open, to = Draining)
func begin_drain(s: ConnState) -> ConnState {
    return ConnState.Draining
}
```

`kuda verify` checks every transition target, rejects invalid state jumps, and records `fsms.all_verified` in the JSON report.

## Loop Fusion Proofs and `--explain`

To prove that iterator chains (`map`, `filter`, `sum`, `fold`) compile to a single allocation-free loop, annotate the kernel with `@prove_fused` or `@assert_fact(fused = true)` and inspect with `kuda explain` and `kuda verify --fusion`:

```sh
kuda explain --line 12 --json kernel.kd
kuda build --explain --receipt build.receipt.json kernel.kd -o dist/kernel
kuda verify --fusion kernel.kd
```

| Diagnostic | Rule |
| --- | --- |
| `KD3401` | Required loop fusion could not be established |
| `KD3402` | Unsupported `--instrument` mode or incompatible `@realtime` instrumentation |
| `KD8101` | Independent fusion verifier detected a second traversal (or durable replay divergence) |
| `KD8102` | Receipt binding mismatch (or non-serializable `@task` capture) |

:::note
When `--instrument=counts` is enabled for non-realtime builds, Kuda emits fixed worker-local saturating `u64` loop counters with an overflow flag. When instrumentation is disabled (all regular builds), zero counter instructions are emitted.
:::

## Profiling with `--instrument=counts`

Measure exact loop iteration counts during execution and write structured JSON output:

```sh
kuda build --instrument=counts kernel.kd -o dist/kernel-inst
kuda run --profile-out run.json kernel.kd
```

Attempting to instrument a `@realtime` function fails explicitly with `KD3402` so no clock calls or counter writes ever enter a real-time callback.

## Sealed Receipts (Schema Version 2)

`kuda build --receipt` and `--attest` emit deterministic, reproducible **v2 receipts** (backward-compatible when reading v1 receipts, marking missing v1 `resources` as `unavailable`). Receipts normalize file paths for identical hashes across separate clean build directories and carry:

- `proven_static` and `unproven_obligations` counts
- `model_checked_states` and `lasso_violations`
- `fusion_proofs` and `counter_table` digests
- `resources` (stack, arena, allocation proofs)
- Binary SHA-256 and platform/toolchain attestation

```sh
kuda build --platform=all --attest -o dist/app app.kd
kuda verify-receipt dist/app-linux-amd64 dist/app-linux-amd64.slsa.json --sbom dist/app-linux-amd64.cdx.json
```

## Exporting TLA+ and Lean 4

- **`kuda verify --emit-tla ./specs .`**: emits TLC/Apalache-ready `.tla` modules and paired `.cfg` files containing `SPECIFICATION`, `INVARIANT`, and `PROPERTY` directives for temporal specs (`Eventually`, `AlwaysEventually`, `EventuallyAlways`, `LeadsTo` under weak/strong fairness).
- **`kuda verify --emit-lean ./proofs .`**: emits standalone Lean 4 modules with `decide` and `omega` obligations for wire layouts, conservation laws, and loop-bounds refinements. Every emitted `.lean` file is syntax-checked in-process before being written.
