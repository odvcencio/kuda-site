# Kuda v0.11.0 Language Specification

[[toc]]

This chapter summarizes the authoritative lexical, syntactic, typing, precedence, capability, and invariant specification for Kuda (`delta andromedae`, `.kd` source files) as implemented at `v0.11.0`.

## Verified Grammar and Build Invariants

| Invariant | Verified value |
| --- | --- |
| Grammar blob (`grammar/kuda.bin`) | `30,895 B` GTSV3 (`1,295` states, `351` symbols, `0` external tokens) |
| LR conflicts | `glr_conflicts=0` (strictly canonical `GLR=0`) |
| Diagnostic catalog | `155` `KDxxxx` entries with valid `GoodExample` |
| Minimal static ELF (`hello_cell.kd`) | `1,280 B`, `zero_alloc=true`, `os_io=false` |
| Build cache schema | `kuda.buildcache.v7` (content-addressed GOB) |
| Browser core (`boot.js`) | `8,161 B` raw, `3,787 B` gzip-9 (zero `.js` source files) |
| Lazy GPU runtime (`gpu.js`) | `10,989 B` raw, `4,607 B` gzip-9 |
| Embedded modules | `16` `std.*` modules + `7` `x.*` modules |
| Visibility keyword | None (pure Go capitalization: uppercase exports) |
| Release status | `v0.11.0` published; `v1.0.0` explicitly held |

:::note
The grammar accepts optional semicolons and Go-style automatic semicolon insertion (ASI) at line endings. Single-file scripts invoked via `#!/usr/bin/env -S kuda run` may omit `pkg main`.
:::

## Six Core Invariants

1. **Namespaces are capabilities**: Functions have zero ambient authority. External effects appear explicitly in the `uses` row and bind lexically via `rfork`, `mount`, and `bind`.
2. **Zero GC, zero lifetime sigils**: Memory safety uses `Copy` values, linear move-only handles, lexical `arena` blocks, typed `Idx<T>` slab indices, and second-class borrowed views without `'a` lifetime annotations.
3. **Wire truth is type truth**: `@wire(size = N, align = A)` structs declare explicit endian fields and reject implicit padding mismatches at compile time.
4. **Canonical `GLR=0` syntax**: `grammar/grammar.go` builds with zero shift/reduce or reduce/reduce conflicts, and `kuda fmt` takes zero configuration flags.
5. **Sealed build receipts**: Every compile records capability rows, `@wire` offsets, Merkle digests, verification ledger counts, and `ftlc --facts` machine-code proofs.
6. **Penalty-free Go interop**: `--target=gopkg` emits `CGO_ENABLED=0` Go packages pairing `NOSPLIT` Plan 9 assembly leaves with an identical pure-Go MIR twin.

## Lexical Elements

- **Comments**: Line comments `// ...` and non-nested block comments `/* ... */`. Both are preserved in the concrete syntax tree for formatting and LSP features.
- **Identifiers**: ASCII letters, digits, and underscore starting with a letter or underscore. Uppercase first letter exports across packages; lowercase stays package-private.
- **Strings**: Regular `"..."`, byte strings `b"..."`, and Swift-style triple-quoted multi-line dedented strings `"""..."""` with `"{expr}"` interpolation.
- **Numeric literals**: Decimal, hex (`0x...`), binary (`0b...`), floats, explicit suffixes (`u8`..`u128`, `i8`..`i128`, `usize`, `isize`, `f32`, `f64`), and physical unit literals (`ns`, `us`, `ms`, `s`, `m`, `h`, `B`, `KB`, `MB`, `GB`, `KiB`, `MiB`, `GiB`, `$10.00`).
- **Attributes**: `@name` or `@name(args...)`, including `@wire`, `@repr`, `@derive`, `@budget`, `@realtime`, `@deterministic`, `@fastmath`, `@requires`, `@ensures`, `@decreases`, `@assert_fact`, `@prove_fused`, `@entry`, `@export`, `@fsm`, `@transition`, `@grad`, `@step`, `@unit`, and `@specialize`.

## Complete Keyword Set

| Category | Keywords |
| --- | --- |
| Declarations | `pkg`, `module`, `import`, `as`, `func`, `extern`, `struct`, `enum`, `trait`, `impl`, `view`, `const`, `type`, `cap`, `capability`, `at`, `file`, `dir` |
| Bindings and modifiers | `let`, `var`, `mut`, `linear`, `uses` |
| Control flow | `if`, `else`, `guard`, `match`, `while`, `for`, `in`, `return`, `fail`, `break`, `continue`, `defer`, `errdefer` |
| Memory and Plan 9 | `arena`, `rfork`, `mount`, `bind` |
| Concurrency | `par`, `alt`, `timeout`, `chan` |
| Literals | `true`, `false`, `none`, `null` |
| Verification and testing | `verify`, `test`, `bench`, `unit`, `integration`, `e2e`, `table`, `property`, `before`, `after`, `each`, `all`, `given`, `when`, `then`, `expect`, `reject`, `matches` |
| Capability modes | `ro`, `wo`, `rw`, `ctl`, `stat`, `exec`, `none` |

:::warning
The pre-v0.10.0 `pub` keyword and legacy `fn` keyword are removed. Using `pub` fails parsing with `KD1001` in `.kd` files and `KD6000` in `.kdm` files.
:::

## Operator Precedence (Lowest `1` to Highest `13`)

| Prec | Category | Operators | Associativity |
| ---: | --- | --- | --- |
| `1` | Logical OR | `\|\|` | Left |
| `2` | Logical AND | `&&` | Left |
| `3` | Bitwise OR | `\|` | Left |
| `4` | Bitwise XOR | `^` | Left |
| `5` | Bitwise AND | `&` | Left |
| `6` | Equality | `==`, `!=` | Left |
| `7` | Relational | `<`, `<=`, `>`, `>=` | Left |
| `8` | Bitwise shift | `<<`, `>>` | Left |
| `9` | Additive | `+`, `-` | Left |
| `10` | Multiplicative | `*`, `/`, `%` | Left |
| `11` | Explicit cast | `expr as Type` | Left |
| `12` | Prefix unary / receive | `-`, `!`, `~`, `*`, `&`, `&mut`, `<-ch` | Prefix |
| `13` | Postfix try / coalesce / call / access | `expr?`, `expr ?? fallback`, `f(...)`, `a[i]`, `a[lo..hi]`, `x.field`, `T.{...}` | Left |

## Primitive and Built-In Types

| Category | Types | 64-bit size | 32-bit size | Notes |
| --- | --- | ---: | ---: | --- |
| Unit and bool | `void`, `bool` | `0 B`, `1 B` | `0 B`, `1 B` | `bool` is strictly `0` or `1` |
| Signed integers | `i8`, `i16`, `i32`, `i64`, `i128`, `isize` | `1..16 B` | `1..16 B` | `isize` matches pointer width |
| Unsigned integers | `u8`, `u16`, `u32`, `u64`, `u128`, `usize` | `1..16 B` | `1..16 B` | `usize` matches pointer width |
| Endian wire ints | `u16le..u64le`, `i16le..i64le`, `u16be..u64be`, `i16be..i64be` | `2..8 B` | `2..8 B` | Authoritative byte order inside `@wire` |
| Floating-point | `f32`, `f64` | `4 B`, `8 B` | `4 B`, `8 B` | IEEE 754 with typed literal precision |
| Physical units | `Duration`, `Bytes`, `Money` | `8 B` | `8 B` | Nominal types prevent raw unit mixing |
| Fixed SIMD | `vec4f`, `vec4i`, `vec16u8`, `mat4f` | `16 B` (`mat4f=64 B`) | `16 B` (`mat4f=64 B`) | 16-byte aligned hardware vectors |
| Portable SIMD | `Vec<T, N>`, `Mask<N>` | `N * sizeof(T)` | `N * sizeof(T)` | Ordered reductions, scalar fallback |
| Slices and strings | `str`, `[]T`, `[]mut T` | `16 B` | `8 B` | `{ptr, len}`, never reallocate implicitly |
| Handles | `Fid`, `Idx<T>`, `Arena`, `chan<T>`, `Grant<S, I>` | `4`, `4`, `24`, `8`, `8 B` | `4`, `4`, `12`, `4`, `8 B` | `Grant` is linear `{slot: u32, gen: u32}` |
| Sums and results | `enum`, `?T`, `!T`, `T ! (A \| B)` | Unboxed inline | Unboxed inline | Canonical sorted error-set identity |

### Typed numeric expressions

An explicit floating-point binding gives unsuffixed numeric literals their precision, and each operation rounds at its own precision:

```kuda
pkg numeric_spec

const rate: f64 = 44100
const half: f64 = 1 / 2
const truncated: f64 = (1 / 2) as f64
const rounded: f32 = 16777217.0

func Check() -> bool {
    return rate == 44100.0 && half == 0.5 && truncated == 0.0 && rounded == 16777216.0
}
```

## Layout Attributes

- **`@wire(size = N, align = A)`**: Zero implicit compiler padding. Rejects any mismatch between summed field sizes and `N`, reporting exact byte offsets.
- **`@repr(c)`**: Matches C ABI alignment and tail padding; emits `_Static_assert` checks in native `bin` builds and offset assertions in `gopkg`.
- **`@repr(packed)`**: 1-byte field alignment without padding.
- **`@soa`**: Structure-of-arrays layout for SIMD-friendly batch storage.

## Plan 9 Capability Lattice

| Mode | Subsumes | Typical primitives |
| --- | --- | --- |
| `none` | `none` | Pure mathematical functions |
| `stat` | `stat` | Metadata inspection |
| `ro` | `ro`, `stat` | `fs.open_ro`, `fs.pread`, `clock.wall_ns`, `rand.fill` |
| `wo` | `wo` | `io.write`, stdout logging |
| `rw` | `rw`, `ro`, `wo`, `stat` | `fs.open_rw`, `fs.pwrite`, `net.listen`, `net.read`, `net.write` |
| `exec` | `exec` | `proc.run` (zero-shell `fork` + `execv`) |
| `ctl` | `ctl`, `rw`, `ro`, `wo`, `stat`, `exec` | Full administrative control |

Prefix subsumption ensures `/fs:rw` satisfies `/fs/data:ro`, while `/proc:rw` does NOT satisfy `/proc:exec`.

## Package and Module Layout

- One directory equals one package. Mixed `pkg` declarations in the same directory fail with `KD5005`.
- `*_test.kd` files are excluded from non-test builds.
- `FindModuleRoot` walks upward to the nearest `kuda.toml`.
- Module-rooted dotted imports resolve embedded `std.*` and `x.*` modules, local path dependencies, and subpackages; relative quoted imports fail with `KD5003`.
- `internal/` package visibility is enforced across canonical symlink-resolved paths (`KD5004`).

## Release Hold Criteria for `v1.0.0`

Kuda `v0.11.0` is published and verified, while `v1.0.0` remains explicitly held until:

1. Sustained production usage by external teams across real workloads.
2. Stabilization of standard library and `x.*` module surfaces under real compatibility pressure.
3. Explicit maintainer sign-off closing remaining parity or verification gaps.
