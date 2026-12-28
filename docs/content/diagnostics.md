# Diagnostic Code Reference (`KDxxxx`)

[[toc]]

Kuda v0.11.0 ships **155 cataloged diagnostic codes** defined in `frontend/diag_catalog.go`, each paired with a valid `GoodExample`, severity, category, and remediation hint. Inspect any code directly from the command line:

```sh
kuda explain-error KD3001
kuda explain-error --json KD4212
kuda explain-error --all
```

:::tip
Run `kuda fix --json file.kd` to retrieve structured AutoFix edits for diagnostics that support automated repairs.
:::

## Diagnostic Prefix Overview

| Prefix | Domain | Count |
| --- | --- | ---: |
| `KD1xxx` | Syntax and Grammar | 4 |
| `KD2xxx` | Types, Generics, SIMD, and Symbols | 49 |
| `KD3xxx` | Memory, Ownership, Borrows, and Closures | 31 |
| `KD4xxx` | Capabilities, Grants, Concurrency, and Security | 16 |
| `KD5xxx` | Packages, Manifests, and Lockfiles | 7 |
| `KD6xxx` | Kuda Markup `.kdm` Components | 11 |
| `KD7xxx` | Lint and Architecture Guards | 9 |
| `KD8xxx` | Verification, MIRI, Testing, and Tooling | 27 |
| `KD9xxx` | Internal / Reserved | 1 |

## Syntax and Grammar (`KD1xxx`)

| Code | Severity | Category | Summary | Remediation |
| --- | --- | --- | --- | --- |
| `KD1000` | `error` | `syntax` | Grammar initialization failure | Rebuild the toolchain from a clean checkout and verify `grammar/kuda.bin` passes `go test ./grammar`. |
| `KD1001` | `error` | `syntax` | Syntax error | Fix the unexpected token at the reported line and column; run `kuda fmt` after correcting delimiters. |
| `KD1002` | `error` | `syntax` | Missing token | Insert the missing token named in the diagnostic message (for example `;`, `)`, `}`, or `:`). |
| `KD1003` | `error` | `syntax` | Invalid physical unit literal | Use a supported unit suffix (`ns`, `us`, `ms`, `s`, `m`, `h`, `B`, `KB`, `KiB`, `MB`, `MiB`, `GB`, `GiB`) or dollar amount (`$2.50`). |

## Types, Generics, SIMD, and Symbols (`KD2xxx`)

| Code | Severity | Category | Summary | Remediation |
| --- | --- | --- | --- | --- |
| `KD2001` | `error` | `type` | Duplicate declaration or unknown type | Rename duplicate type declarations or declare/import the missing struct or enum type before referencing it. |
| `KD2002` | `error` | `type` | Invalid enum repr or undefined symbol | Use an integer enum repr (`u8`, `u16`, `u32`, `u64`, `i8`, `i16`, `i32`, `i64`), or declare/import the missing variable or function. |
| `KD2003` | `error` | `type` | Invalid enum discriminant or missing member | Specify a constant integer discriminant on enum variants, and verify field or variant names match the type declaration. |
| `KD2004` | `error` | `type` | Duplicate struct field or type mismatch | Keep struct field names unique and ensure expressions match their declared parameter, field, condition, or return types. |
| `KD2005` | `error` | `type` | Unknown type or unimported package | Fix the type spelling, declare the type in the module, or add the missing `import` declaration. |
| `KD2006` | `error` | `type` | Wrong argument count | Pass the exact number of arguments required by the callee signature. |
| `KD2010` | `error` | `attribute` | Unknown @target backend | Use one or more supported `@target` names: `bin`, `gopkg`, `wasm32`, `js`, or `all`. |
| `KD2015` | `error` | `type` | Type mismatch | Change the expression type, fix the annotation, or perform an explicit cast (`as T`) when a conversion is intended. |
| `KD2020` | `error` | `type` | Non-boolean condition | Write an explicit boolean comparison such as `n != 0` or `flag == true`. |
| `KD2030` | `error` | `type` | Unknown struct field | Correct the field name to match the struct definition, or add the field to the struct. |
| `KD2040` | `error` | `type` | Function call arity mismatch | Match the number of call arguments to the function's parameter list. |
| `KD2041` | `error` | `type` | Conflicting floating-point modes | Remove @fastmath from the callee or use a deterministic implementation. |
| `KD2050` | `error` | `imports` | Unused import | Remove the unused import, reference the imported symbol, or mark an intentional side-effect/placeholder import with `as _`. |
| `KD2101` | `error` | `units` | Incompatible physical unit operation | Keep unit operands homogeneous, use unit literals (`10ms`, `64KiB`, `$2.50`), or unwrap explicitly via `.as_u64()` / `.as_i64()`. |
| `KD2201` | `error` | `layout` | Struct layout or @wire size mismatch | Adjust `@wire(size = N)` to match the exact field byte sum or insert explicit padding fields (e.g. `_pad: [N]u8`). |
| `KD2202` | `error` | `layout` | Invalid @wire attribute parameter | Pass positive decimal integer literals to `@wire(size = N, align = A)`. |
| `KD2203` | `error` | `layout` | Enum layout computation error | Ensure every enum payload type is defined, sized, and non-recursive (use `Idx<T>` or `*T` to break cycles). |
| `KD2301` | `error` | `match` | Non-exhaustive match expression | Add match arms for every missing variant or add a `_ => ...` fallback arm. |
| `KD2302` | `error` | `match` | Invalid or mismatched enum variant pattern | Use a variant belonging to the scrutinee's enum type and check spelling. |
| `KD2401` | `error` | `numerics` | Integer literal magnitude exceeds contextual type | Use a literal value within the destination type's range, or choose a wider integer type such as `u128`. |
| `KD2402` | `error` | `numerics` | Invalid wide integer intrinsic or unsupported conversion | Pass two matching integer arguments (`u64`/`i64` for `mul_wide`, or matching `u64`/`i64`/`u128`/`i128` for `mul_hi`). |
| `KD2410` | `error` | `type` | Unsupported portable SIMD vector or mask shape | Choose a supported scalar element type and lane count so sizeof(T) * N <= 64. |
| `KD2411` | `error` | `type` | Incompatible portable SIMD operands, mask, or index shape | Match operand element types, lane counts, Mask<N> widths, and [N]u32 index arrays. |
| `KD2412` | `error` | `type` | Non-constant or out-of-range SIMD shuffle index | Supply N constant integer indices in [0, 2*N). |
| `KD2413` | `error` | `type` | Unsupported SIMD saturating or reduction operation | Use integer vectors for saturating ops and Vec<T, N> for reductions. |
| `KD2414` | `error` | `type` | Requested SIMD CPU feature unavailable for target | Pass --simd=auto, --simd=scalar, or a feature matching the target (avx2/neon for bin/gopkg/native, simd128 for wasm32/js). |
| `KD2501` | `error` | `generics` | Generic type argument arity mismatch | Provide one concrete type argument for each declared type parameter `<T, U, ...>`. |
| `KD2502` | `error` | `generics` | Conflicting generic type inference | Ensure all arguments mapped to the same type parameter share the same concrete type or cast explicitly. |
| `KD2503` | `error` | `generics` | Uninferred generic type parameter | Add an explicit concrete type annotation on the binding, e.g. `let b: Box<i64> = Box.{ val: 1i64 };`. |
| `KD2504` | `error` | `generics` | Recursive generic cycle or instantiation limit | Break recursive value cycles using arena handles (`Idx<T>`) or pointers (`*T`). Check whether recursive calls grow their types or the package uses too many distinct specializations. |
| `KD2505` | `error` | `contracts` | @prove_elided check could not be proven static | Add a dominating `@requires(...)` precondition or guard branch establishing `0 <= i < xs.len` / `d != 0`, or remove `@prove_elided` if the runtime check is intended. |
| `KD2601` | `error` | `contracts` | Invalid @requires or @ensures contract | Write a valid boolean expression over parameters (and `result` in non-void `@ensures`), quoting compound expressions such as `@requires(\"a > 0 && b != 0\")`. |
| `KD2602` | `error` | `autodiff` | Invalid @grad function signature or effect | Keep `@grad` functions pure (no `uses` rows) and return `f64` or `f32`. |
| `KD2701` | `error` | `fsm` | Invalid @fsm or @transition specification | Declare `@fsm(initial = <State>, terminal = \"...\")` and quote every edge as `\"From -> To\"` or `\"From -> To1 \| To2\"` using declared enum variants. |
| `KD2702` | `error` | `fsm` | Unreachable @fsm state | Add a `@transition` path from `initial` reaching the variant, or remove the unreachable variant. |
| `KD2703` | `error` | `fsm` | Non-terminal dead-end @fsm state | Add an outgoing `@transition` edge from the state, or mark it as terminal in `@fsm(terminal = \"...\")`. |
| `KD2801` | `error` | `traits` | Missing required trait method | Implement every abstract method required by the trait (or provide a default body on the trait). |
| `KD2802` | `error` | `traits` | Unsatisfied trait bound at generic call site | Define an `impl Trait for Type` in the current package or import the module providing the impl witness. |
| `KD2803` | `error` | `traits` | Ambiguous lexically imported impl witness | Keep a single unambiguous impl witness in scope, or narrow the import to select the intended implementation. |
| `KD2804` | `error` | `traits` | Overlapping or invalid @specialize impl | Provide at most one `@specialize` implementation per concrete target type. |
| `KD2805` | `error` | `traits` | Trait method receiver or signature mismatch | Match the trait method's receiver mode, parameter list, return type, and compatible `uses` effect row exactly. |
| `KD2806` | `error` | `traits` | Recursive trait bound cycle | Break the cycle so trait bounds form a strict directed acyclic graph. |
| `KD2901` | `error` | `const_generics` | Const generic argument mismatch or invalid expression | Supply the exact number and type of compile-time constant arguments required by the generic declaration. |
| `KD2902` | `error` | `const_generics` | Const expression overflow or division by zero | Fix the constant expression so every intermediate result stays within bounds and divisors are non-zero. |
| `KD2903` | `error` | `units` | Incompatible physical or currency dimension operation | Convert operands explicitly to matching dimensions before adding, subtracting, or comparing. |
| `KD2904` | `error` | `units` | Non-dimensionless argument to unitless function | Divide out the unit to produce a dimensionless scalar ratio before calling transcendental math functions. |
| `KD2905` | `error` | `layout` | Invalid @wire @bits bitfield layout | Pad or adjust `@bits(N)` widths so they sum cleanly to the declared `@wire` byte/word boundary with `@bitorder(lsb)` or `@bitorder(msb)`. |
| `KD2906` | `error` | `const_generics` | Failed const parameter bound | Supply a const generic argument that satisfies the declared `@requires(...)` constraint. |
| `KD2907` | `error` | `const_generics` | Concrete layout exceeds target range | Reduce the const generic capacity or element size so total byte size and offsets fit within target layout limits. |

## Memory, Ownership, Borrows, and Closures (`KD3xxx`)

| Code | Severity | Category | Summary | Remediation |
| --- | --- | --- | --- | --- |
| `KD3001` | `error` | `memory` | Unsupported reference storage | Keep borrowed references in a local struct or store an owned value or typed index in the enum. |
| `KD3002` | `error` | `memory` | Escaping or overlapping borrow | Keep the view local or borrow storage supplied by the caller. For mutable slices, use non-overlapping constant ranges or share one split index. |
| `KD3003` | `error` | `memory` | Unconsumed linear handle (Rule 2) | Consume the handle explicitly with `plan9.clunk(fd)` or register `defer plan9.clunk(fd);` immediately after opening. |
| `KD3004` | `error` | `memory` | Use after move of linear handle (Rule 2) | Move or close each linear handle exactly once; remove the duplicate use after consumption. |
| `KD3005` | `error` | `memory` | Invalid mutation or overlapping references | Use a mutable binding or view for writes. Pass references to separate variables or disjoint fields. |
| `KD3006` | `error` | `budget` | Static @budget resource limit exceeded | Shrink nested arena capacities, reduce concurrent `par` branches, or raise the declared `@budget(...)` limit. |
| `KD3007` | `error` | `concurrency` | Data race across par branches | Write to disjoint branch-local variables, communicate via bounded `chan<T>`, or synchronize shared counters with `atomic.*`. |
| `KD3101` | `error` | `linear` | Unconsumed linear value at scope exit or overwrite | Consume every `linear` value along all control-flow paths or implement a deterministic `func drop(self: &mut T)` destructor. |
| `KD3102` | `error` | `linear` | Use after move of linear value | Use or consume each `linear` value exactly once, or pass `&T` before the final consuming call. |
| `KD3103` | `error` | `typestate` | Illegal typestate @fsm transition | Follow a declared `@transition` path from the handle's current state to the target state. |
| `KD3104` | `error` | `typestate` | Typestate handle dropped in non-terminal state | Transition the typestate handle to a declared terminal state before returning or leaving scope. |
| `KD3105` | `error` | `concurrency` | Cancellation-unsafe mutation inside alt arm | Add a `defer` rollback handler, keep mutations arm-local until completion, or annotate the step `@atomic_step`. |
| `KD3106` | `error` | `linear` | Linear drop violates @no_drop_alloc or @no_panic | Keep `drop` strictly non-allocating and panic-free; surface fallible cleanup via an explicit consuming `func close(self: T)`. |
| `KD3201` | `error` | `errors` | Non-exhaustive error union match | Handle every variant in the error union explicitly or add a wildcard `_ => ...` arm. |
| `KD3202` | `error` | `errors` | Incompatible error propagation via ? | Widen the caller's error union to include the propagated error variant, or map/handle the error locally. |
| `KD3203` | `error` | `errors` | Discarded unhandled T ! E result | Propagate the error with `?`, inspect it with `match`, or handle it explicitly. |
| `KD3204` | `error` | `errors` | @no_panic function can panic | Guard partial operations explicitly or return a `T ! E` error union instead of trapping. |
| `KD3205` | `error` | `errors` | errdefer requires a fallible function | Use defer for unconditional cleanup or declare a fallible return type. |
| `KD3206` | `error` | `errors` | Duplicate or unreachable error pattern | Remove or merge the duplicate error arm, or move any guarded arm before the unguarded catch-all arm. |
| `KD3207` | `error` | `errors` | Missing, escaping, or aliased context buffer | Add `@trace(trace)` and a `trace: &mut ErrorTrace` parameter, and avoid returning or aliasing the trace buffer. |
| `KD3208` | `error` | `errors` | Nonliteral or oversized error context | Replace the dynamic argument with a static UTF-8 string literal no longer than 65,535 bytes. |
| `KD3209` | `error` | `errors` | Trace operation survives @realtime specialization | Ensure `@realtime` callers strip trace appends and trace-only literals transitively. |
| `KD3210` | `error` | `errors` | Undeclared error member or malformed payload | Widen the function's return error set to include the error type and supply matching payload fields. |
| `KD3301` | `error` | `closures` | Closure parameter or return type cannot be inferred | Annotate lambda parameters explicitly (` |
| `KD3302` | `error` | `closures` | Closure or captured view escapes its region | Keep closures within their defining scope and invoke them directly or via a fused iterator pipeline. |
| `KD3303` | `error` | `closures` | Invalid linear capture or unsupported callback storage | Do not implicitly capture linear handles inside closures or discard linear values with `_`. |
| `KD3304` | `error` | `closures` | Tuple shape, binding count, or duplicate binding mismatch | Match the number of bindings to the tuple arity and ensure each non-wildcard binding name is unique. |
| `KD3305` | `error` | `iterators` | Consumed iterator reused or invalid stage signature | Pass the expected stage closure/argument and build a fresh `.iter()` pipeline for each traversal. |
| `KD3306` | `error` | `iterators` | Structural mutation during collection iteration | Finish iterating over the collection before mutating or rehashing it. |
| `KD3401` | `error` | `fusion` | Required loop fusion could not be established | Rewrite the computation as a fused iterator pipeline (e.g. `iter().map(...).filter(...).sum()`) or remove `@prove_fused`. |
| `KD3402` | `error` | `profiling` | Unsupported instrumentation mode or incompatible @realtime instrumentation | Use `--instrument=counts` on non-realtime workloads or keep clock/profiling calls outside `@realtime` kernels. |

## Capabilities, Grants, Concurrency, and Security (`KD4xxx`)

| Code | Severity | Category | Summary | Remediation |
| --- | --- | --- | --- | --- |
| `KD4200` | `error` | `capability` | Invalid Plan 9 capability mode | Use a valid capability mode from the lattice: `none`, `stat`, `ro`, `wo`, `rw`, `ctl`, or `exec`. |
| `KD4201` | `error` | `capability` | Missing Plan 9 capability in uses row | Add the minimal required `uses /path:mode` row to the enclosing function signature, or remove the capability-bearing call. |
| `KD4202` | `error` | `capability` | Capability exceeds kuda.toml manifest allowlist | Grant the minimal required `/path:mode` under `[capabilities]` in `kuda.toml`, or downgrade the function's `uses` row. |
| `KD4210` | `error` | `capability` | Unknown capability verb or invalid interface signature | Use one of `open`, `walk`, `read`, `write`, `ctl`, `stat`, `watch`, or `clunk` with its checked signature. |
| `KD4211` | `error` | `capability` | Missing, ambiguous, or incompatible capability schema binding | Bind to an existing schema entry with `@entry(\"name\")` whose access mode subsumes every method in the interface. |
| `KD4212` | `error` | `capability` | Delegation widens path, mode, or verb authority | Delegate only to an equal or descendant path, a subsumed mode (e.g. `rw` to `ro`), and a subset of verbs. |
| `KD4213` | `error` | `capability` | Capability constraint lacks a valid witness | Provide an `@entry(\"...\") impl Interface for Schema {}` binding for the schema. |
| `KD4214` | `error` | `capability` | Statically known revoked grant use | Call `clunk(g)` after revoking instead of invoking operations on the revoked handle. |
| `KD4215` | `error` | `capability` | Invalid delegation depth or namespace escape | Keep delegation depth at or below 8 and restrict paths inside the parent grant prefix. |
| `KD4301` | `error` | `unsafe` | Raw pointer dereference without /unsafe/raw | Prefer safe references (`&T`) or slices (`[]T`), or explicitly declare `uses /unsafe/raw:ro` / `/unsafe/raw:rw` on the function. |
| `KD4302` | `error` | `unsafe` | extern \"C\" call without /unsafe/ffi | Declare `uses /unsafe/ffi:ctl` on the caller or wrap the FFI call behind a small audited safe adapter. |
| `KD4303` | `error` | `unsafe` | volatile / MMIO access without /unsafe/mmio | Declare `uses /unsafe/mmio:ro` or `uses /unsafe/mmio:rw` to isolate hardware register access in the capability row. |
| `KD4304` | `error` | `unsafe` | Inline assembly without /unsafe/asm | Declare `uses /unsafe/asm:ctl` on the function and keep inline assembly wrapped in minimal target-gated helpers. |
| `KD4305` | `error` | `supply_chain` | Dependency capability, budget, or @shareable regression vs kuda.lock | Inspect the capability diff printed by `kuda audit` / `--locked`, revert unexpected authority widening, or explicitly approve the change. |
| `KD4306` | `error` | `supply_chain` | Unapproved /unsafe capability introduced in dependency | Audit the dependency's new `/unsafe/*` sites before approving the updated envelope in `kuda.lock`. |
| `KD4401` | `error` | `security` | Constant-time timing side-channel violation | Replace secret-dependent branches, loop bounds, table indices, and `/` or `%` with branchless bitwise masks (`ct_select` / `std.pqc` primitives) and re-run `VerifyConstantTimeAfterOpt`. |

## Packages, Manifests, and Lockfiles (`KD5xxx`)

| Code | Severity | Category | Summary | Remediation |
| --- | --- | --- | --- | --- |
| `KD5001` | `error` | `package` | Circular package import cycle | Extract shared types or functions into a third lower-level package imported by both modules. |
| `KD5002` | `error` | `package` | Unknown embedded module | Run `kuda doctor` to list the embedded modules. Use the correct namespace, such as `std.core` or `x.web`. |
| `KD5003` | `error` | `package` | Imported package path not found or unsupported relative import | Use module-rooted dotted imports (for example `import myapp.storage` or `import std.wire`), check spelling, or add external dependencies under `[dependencies]` in `kuda.toml`. |
| `KD5004` | `error` | `package` | Use of internal package outside allowed parent tree | Move the importing package beneath the parent directory of `internal/`, or expose a public wrapper package outside `internal/`. |
| `KD5005` | `error` | `package` | Mixed package declarations in one directory | Give every `.kd` file in the same directory the same `pkg <name>` declaration, or move files for distinct packages into their own directories. |
| `KD5010` | `error` | `package` | Lockfile verification failure | Inspect the modified files reported by the lockfile diff, revert unintended edits, or regenerate `kuda.lock` explicitly. |
| `KD5011` | `error` | `package` | Duplicate workspace member name | Give every workspace member package a unique name in its `kuda.toml`. |

## Kuda Markup `.kdm` Components (`KD6xxx`)

| Code | Severity | Category | Summary | Remediation |
| --- | --- | --- | --- | --- |
| `KD6000` | `error` | `kdm` | Kuda Markup (.kdm) syntax error or duplicate component | Close every open tag, match directive braces cleanly, and give each component a unique name within the `.kdm` file. |
| `KD6001` | `error` | `kdm` | Raw HTML inline event attribute forbidden | Replace raw `on*=\"...\"` attributes with typed `@click={handler}`, `@input={handler}`, or `@submit={handler}` bindings inside an `@island` component. |
| `KD6002` | `error` | `kdm` | Dangerous raw HTML tag forbidden in .kdm | Remove raw executable/embedding tags; express interactivity via capability-gated `@island` components compiled to freestanding WASM32. |
| `KD6003` | `error` | `kdm` | Unsafe URL scheme in .kdm attribute | Use safe relative paths, `https://`, `http://`, or `mailto:` URLs; dynamic URLs are also fail-closed validated by `SafeURL` during SSR. |
| `KD6004` | `warning` | `kdm` | Accessibility or @for key requirement in .kdm | Provide `alt` text on every `<img>`, text or `aria-label` on every `<button>`, and a stable `key={item.id}` on every `@for` loop. |
| `KD6005` | `error` | `kdm` | Unsafe or malformed CSS in .kdm <style> | Keep component CSS strictly scoped inside `<style>` with balanced braces and safe property values free of `@import`, `expression(`, `behavior:`, or script URLs. |
| `KD6006` | `error` | `kdm` | Missing Plan 9 capability or invalid @island binding | Declare `@island` on stateful/event-handling components and add the minimal required `uses /dom/<name>:rw` (or `/nav:ctl` / path) capability row. |
| `KD6007` | `error` | `kdm` | Cyclic reactive derived dependency graph | Break the cycle so every `derived` value depends strictly on `signal` inputs or earlier acyclic `derived` bindings. |
| `KD6008` | `error` | `kdm` | Component formal verification failure | Inspect the reported counterexample trace or fairness lasso, add the missing state guard or transition, and keep `@fair(handler)` referencing declared handlers and `old(...)` strictly inside `@ensures(...)`. |
| `KD6009` | `error` | `kdm` | Invalid .kd module import or call in .kdm | Ensure the imported `.kd` file exists, export the target function with an uppercase leading letter, and match the declared parameter arity. |
| `KD6010` | `error` | `kdm` | Invalid child component prop in .kdm | Pass every required prop with a compatible type and remove unknown prop names. |

## Lint and Architecture Guards (`KD7xxx`)

| Code | Severity | Category | Summary | Remediation |
| --- | --- | --- | --- | --- |
| `KD7001` | `error` | `arch` | Coarse GPU boundary violation (per-iteration /gpu I/O) | Batch per-draw or per-op commands into a `FrameGraph` or `GPUCommandEncoder` and submit once outside the loop. |
| `KD7002` | `error` | `arch` | Coarse .kdm DOM patch violation | Compute signal, derived, and FSM updates in WASM locals/globals and flush a single fused GSXM patch batch per dispatch. |
| `KD7003` | `error` | `arch` | memfs or Plan 9 I/O inside pure code | Keep pure compiler passes, math libraries, and `@grad` functions strictly in memory; restrict `memfs` to testing, sandboxing, and `rfork` boundaries. |
| `KD7004` | `error` | `arch` | Capability schema exceeds minimal 7-verb limits | Collapse bespoke endpoints into a shallow minimal 7-verb Plan 9 capability tree with at most one canonical `ctl` file. |
| `KD7010` | `warning` | `lint` | Unused local variable | Remove the unused binding or prefix its name with `_` if it is intentionally discarded. |
| `KD7011` | `warning` | `lint` | Dead branch or unreachable loop | Remove the dead loop/branch or replace the constant literal with the intended runtime condition. |
| `KD7012` | `warning` | `lint` | Unbudgeted disk write in public function | Declare `@budget(disk_write = <size>)` on the function or call `disk.set_write_budget(<size>)` before writing. |
| `KD7013` | `warning` | `lint` | Unverified .kdm @island component | Add `@invariant(...)` or `@eventually(...)` properties so `kuda kdm verify` can prove safety and liveness for the island. |
| `KD7014` | `warning` | `lint` | Unused import or imported item | Remove the unused import declaration or unused item from the import list. |

## Verification, MIRI, Testing, and Tooling (`KD8xxx`)

| Code | Severity | Category | Summary | Remediation |
| --- | --- | --- | --- | --- |
| `KD8001` | `error` | `miri` | Undefined behavior detected by kuda miri | Fix the offending operation or guard bounds, initialization, lifetimes, and divisors before executing. |
| `KD8002` | `error` | `miri` | Pointer provenance or aliasing violation in /unsafe/raw | Preserve disjoint mutable ownership and derive pointers only from their originating allocation. |
| `KD8003` | `error` | `freestanding` | Freestanding call-graph stack budget exceeded or unbounded recursion | Convert unbounded recursion to iteration, reduce frame-local buffer sizes, or raise the declared `@budget(stack = ...)` ceiling. |
| `KD8004` | `error` | `dst` | Deterministic simulation testing (DST) invariant failure | Replay the minimal `kdv1_` token with `kuda test --sim --replay=...` to isolate and fix the fault-handling bug. |
| `KD8005` | `error` | `budget` | Loop-fuel WCET @budget(steps = N) exceeded or unproven | Bound loop trip counts explicitly or raise `@budget(steps = N)` to cover the proven worst-case path. |
| `KD8006` | `error` | `opt_cert` | Optimizer equivalence certificate mismatch | Disable the offending optimization pass with `--no-mir-opt` and file a minimal reproducer for the optimizer divergence. |
| `KD8101` | `error` | `durability` | Durable replay divergence | Restore the recorded step keys and order or start a new run. |
| `KD8102` | `error` | `task` | Non-serializable @task capture | Replace borrowed data with fixed arrays or bounded @wire fields. |
| `KD8103` | `error` | `task` | Illegal linear capture or transfer in @task | Consume the resource to produce a transferable descriptor before capture. |
| `KD8104` | `error` | `task` | Task capability escalation | Declare the required uses and check that the parent grants them. |
| `KD8105` | `error` | `task` | Unsupported @task entry or unresolved layout | Use one concrete @wire parameter and resolve all field and result layouts. |
| `KD8106` | `error` | `task` | Task environment exceeds the KDT1 inline limit | Reduce the environment to at most 65,384 bytes. |
| `KD8107` | `error` | `task` | Unprovable @task budget containment | Use positive thread and timeout limits and keep all limits within the parent budget. |
| `KD8108` | `error` | `task` | Capability dictionary exceeds 64-bit UsesMask capacity | Remove unused capability requests or split tasks across modules. |
| `KD8201` | `error` | `testing` | Invalid test declaration or discovery | Give each case a distinct literal description. |
| `KD8202` | `error` | `testing` | Invalid assertion or matcher | Check the operand types and pass the arguments the matcher requires. |
| `KD8203` | `error` | `testing` | Invalid fixture, factory, or double | Create mutable state in a setup hook for each case. |
| `KD8204` | `error` | `testing` | Invalid capability substitution | Declare the required path and restrict access to the modes the test needs. |
| `KD8205` | `error` | `testing` | Invalid generator, corpus, or replay | Match input types to the parameters and replay the saved example. |
| `KD8206` | `error` | `testing` | Execution resource or budget failure | Bound the work in each case and check the configured limit. |
| `KD8207` | `error` | `testing` | Invalid snapshot or comparison artifact | Check the saved result and regenerate it only after reviewing the change. |
| `KD8208` | `error` | `testing` | Silent-drop contract violation | Report the unsupported node with a small example and stop compilation. |
| `KD8210` | `error` | `testing` | Uncovered meaningful source bytes | Inspect the reported byte range and the preceding delimiter. |
| `KD8211` | `error` | `testing` | Semantic preservation failure | Trace its source ID and retain the check or record why it was removed. |
| `KD8212` | `error` | `testing` | Test inventory mismatch | Compare the discovered, selected and executed IDs for missing or repeated entries. |
| `KD8213` | `error` | `tooling` | Stale snapshot targeted by tooling operation | Refresh the document and request a new edit, CodeLens, or command against the current snapshot. |
| `KD8214` | `warning` | `tooling` | Tooling capability unavailable or incompatible | Check the reported capability, enable compatible client settings or open a valid workspace, then run kuda lsp --probe again. |

## KD9xxx

| Code | Severity | Category | Summary | Remediation |
| --- | --- | --- | --- | --- |
| `KD9000` | `error` | `backend` | Native / ftlc backend diagnostic | Inspect the attached `ftlc` message, notes, and `#line`-mapped source location to resolve the backend error. |

## Example Diagnostic Inspection

Common invalid patterns intentionally marked with `no_check` trigger cataloged errors before code generation:

```kuda no_check
// Triggers KD4201: missing capability row
func ReadLog(path: str) -> !usize {
    let f = fs.open_ro(path)?
    return fs.fsize(f)? as usize
}
```
