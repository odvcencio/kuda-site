# Closures, Iterators, and Loop Fusion

[[toc]]

Kuda v0.11.0 brings expressive functional pipelines (`|x| ...`, `map`, `filter`, `fold`, `reduce`, `zip`, `enumerate`) to zero-GC systems code. Non-escaping closures and iterator chains lower directly into single-traversal structured loops in Typed MIR before any backend sees them, producing zero heap allocations and zero intermediate buffers.

## Non-Escaping Closures

Closure literals use `|params| body` syntax. Bodies can be a single expression or a `{ ... }` block:

```kuda
pkg closures_demo

func ApplyTwice(xs: []i32, scale: i32) -> i32 {
    return xs.iter().map(|x| x * scale).map(|x| x + 1i32).sum()
}
```

Because closures are strictly non-escaping inside lowered iterator pipelines:

- Captures stay in stack locals directly inside the enclosing function frame.
- Zero closure environment objects are heap-allocated.
- Zero indirect function pointers are emitted, preserving `@realtime` compatibility and enabling full backend optimization.

### Capture Rules

Closures capture enclosing bindings by value or borrow according to use. Capturing a mutable outer variable inside a single fused pipeline works deterministically in source order. Attempting to store or return an unboxed escaping closure is rejected during lowering.

:::note
Run `kuda explain --line <N> --json <file.kd>` on any fused iterator function to inspect the exact capture layout (`name`, `type`, `offset`, `size`) recorded by the compiler without executing user code.
:::

## Composable Iterator Combinators

Start an iterator chain with `.iter()` on a slice or fixed array, compose any sequence of lazy adapters, and terminate with a sink.

### Adapters and Sinks

| Kind | Combinator | Behavior |
| --- | --- | --- |
| Source | `xs.iter()` | Streams elements from `[]T` or `[N]T` in index order |
| Adapter | `.map(\|x\| ...)` | Transforms each element |
| Adapter | `.filter(\|x\| ...)` | Keeps only elements where predicate is `true` |
| Adapter | `.enumerate()` | Pairs each surviving element with its 0-based index `(idx, val)` |
| Adapter | `.zip(other)` | Pairs elements from two inputs, stopping at the shorter length |
| Sink | `.sum()` | Sums all surviving elements |
| Sink | `.fold(init, \|acc, x\| ...)` | Reduces surviving elements starting from `init` |
| Sink | `.reduce(\|a, b\| ...)` | Combines elements, returning `?T` (`none` when empty) |
| Sink | `.any(\|x\| ...)` | Returns `true` if any element matches (short-circuits) |
| Sink | `.all(\|x\| ...)` | Returns `true` if all elements match (short-circuits) |
| Sink | `.find(\|x\| ...)` | Returns `?T` for the first matching element |

### Complete Pipeline Examples

```kuda
pkg iter_examples

@budget(stack = 32KiB, alloc = 0)
func Total(xs: []i32, bias: i32) -> i32 {
    return xs.iter().map(|x| x + bias).filter(|x| x > 3).sum()
}

@budget(stack = 32KiB, alloc = 0)
func FoldWeighted(k: i64) -> i64 {
    let arr: [4]i32 = [1i32, 2i32, 3i32, 4i32]
    return arr.iter().map(|x| (x as i64) + k).fold(10i64, |acc, x| acc + x * 2i64)
}

@budget(stack = 32KiB, alloc = 0)
func SafeReduce(xs: []i32) -> i32 {
    return xs.iter().reduce(|a, b| a + b).unwrap_or(-1i32)
}

@budget(stack = 32KiB, alloc = 0)
func CheckPredicates(xs: []i32, target: i32) -> i32 {
    let has = xs.iter().any(|x| x == target)
    let even = xs.iter().all(|x| (x % 2i32) == 0i32)
    let found = xs.iter().find(|x| x > target).unwrap_or(-1i32)
    if has && even {
        return found + 100i32
    }
    return found
}
```

### Ordering of `enumerate` and `zip`

Adapters execute strictly in pipeline order. Calling `.filter(...).enumerate()` numbers only the elements that pass the filter:

```kuda
pkg iter_order

func FilteredEnumerateSum() -> i64 {
    let arr: [5]i32 = [1i32, 2i32, 3i32, 4i32, 5i32]
    return arr.iter().filter(|x| (x % 2i32) == 0i32).enumerate().fold(0i64, |acc, p| {
        let (idx, val) = p;
        acc + (idx as i64) * 10i64 + (val as i64)
    })
}

func ZipShortSum() -> i64 {
    let a: [4]i32 = [1i32, 2i32, 3i32, 4i32]
    let b: [2]i32 = [10i32, 20i32]
    return a.iter().zip(b).fold(0i64, |acc, p| {
        let (x, y) = p;
        acc + (x as i64) * (y as i64)
    })
}
```

In `FilteredEnumerateSum`, the filtered elements `2` and `4` receive indices `0` and `1`, yielding `(0 * 10 + 2) + (1 * 10 + 4) = 16`. In `ZipShortSum`, iteration stops at `b.len == 2`, yielding `1 * 10 + 2 * 20 = 50`.

## Tuple Destructuring

Destructure tuples directly in `let` bindings and inside iterator pipelines such as `.zip(...).fold(...)`:

```kuda
pkg tuple_destructure

func SplitAndSum(a: []i64, b: []i64) -> i64 {
    return a.iter().zip(b).fold(0i64, |acc, p| {
        let (x, y) = p;
        acc + x + y
    })
}
```

Tuple types also work cleanly as function return values (`func Stats(xs: []i64) -> (i64, i64)`) and inside `match` arms.

## Guaranteed Fusion Proofs with `@prove_fused`

Performance regressions often happen silently when an innocent edit breaks loop fusion and introduces a second pass or heap buffer. Kuda v0.11.0 turns fusion into an independently verified compiler property.

Annotate a function with `@prove_fused` or `@assert_fact(fused = true)`:

```kuda
pkg fused_proof

@prove_fused
@assert_fact(fused = true)
@budget(stack = 32KiB, alloc = 0)
func Total(xs: []i64, bias: i64) -> i64 {
    return xs.iter().map(|x| x + bias).filter(|x| x > 3i64).sum()
}
```

Every fused pipeline emits a `FusionProof` bound to a stable loop ID (`pkg.Func#L0`), recording:

- `source`, `stages`, and `sink`
- `captures` byte layout (`name`, `type`, `offset`, `size`)
- `before_digest` (pre-fusion pipeline specification SHA-256)
- `after_digest` (post-fusion MIR loop body SHA-256)
- `checks`: `single_traversal`, `ordered`, `no_escape`, `no_intermediate`, `effects_preserved`, `bounds_preserved`

### Independent Fusion Verifier (`verify/fusion.go`)

`verify.VerifyFusion` inspects the lowered loop CFG and storage operations directly instead of trusting the lowering pass. After `ir.OptimizeModule`, `verify.VerifyFusionPostOpt` re-verifies all structural invariants and rebinds `after_digest` to the final emitted loop.

| Code | Trigger | Remediation |
| --- | --- | --- |
| `KD3401` | `@prove_fused` or `@assert_fact(fused = true)` function produced no verified fused loop | Rewrite as a fused `iter().map(...).filter(...).sum()` pipeline or remove `@prove_fused` |
| `KD3402` | Invalid `--instrument` mode or profiling counter injected inside `@realtime` | Use `--instrument=counts` only on non-`@realtime` functions |
| `KD8101` | Loop MIR digest mismatch, nested loop, or intermediate allocation inside a fused loop | Restore single-traversal structure without intermediate slices or nested loops |
| `KD8102` | Receipt target or Merkle digest does not match the compiled artifact | Rebuild receipt and artifact together from the same source and target |

## Inspecting Fusion Proofs and Profiling Counters

Inspect the exact fusion proof without running user code:

```sh
kuda explain --line 5 --json app.kd
kuda verify --fusion app.kd
```

Emit deterministic v2 build receipts alongside optional saturating `u64` execution counters:

```sh
kuda build --target=bin --explain --instrument=counts --receipt app.kdreceipt.json -o app app.kd
kuda run --profile-out run.json app.kd
```

:::tip
`CounterAdd` nodes are excluded from `HashLoopBody`, so enabling `--instrument=counts` never invalidates a fusion proof. When instrumentation is disabled, all five backends (`bin`, `wasm32`, `gopkg`, `portable`, `js`) emit zero counter declarations and zero extra instructions.
:::

## Cross-Backend Parity

Every fused pipeline obeys identical evaluation order, short-circuiting, overflow, and capture semantics across `miri`, `bin`, `wasm32`, `gopkg`, `portable`, and `js`. For example, a `1,003`-element workload executed under `--instrument=counts` matches the scalar MIRI interpreter exactly (`loop_entry == 1`, `source_elem == 1003`) with zero counter overflow.
