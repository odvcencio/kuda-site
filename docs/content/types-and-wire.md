# Types, Numeric Rules, and Wire Layouts

[[toc]]

Kuda's type system is static, unboxed by default, and explicit about byte widths, endianness, alignment, and pointer-size differences between 64-bit targets (`bin`, `gopkg`, `portable`) and 32-bit targets (`wasm32`).

## Scalar and Built-In Types

| Category | Surface Syntax | 64-bit Size | 32-bit Size | Notes |
| --- | --- | --- | --- | --- |
| Unit & Bool | `void`, `bool` | `0 B`, `1 B` | `0 B`, `1 B` | `bool` is strictly `0` or `1` |
| Unsigned Ints | `u8`, `u16`, `u32`, `u64`, `u128`, `usize` | `1..16 B` (`usize=8`) | `1..16 B` (`usize=4`) | Explicit casts with `as` |
| Signed Ints | `i8`, `i16`, `i32`, `i64`, `i128`, `isize` | `1..16 B` (`isize=8`) | `1..16 B` (`isize=4`) | Two's complement arithmetic |
| Endian Wire Ints | `u16le`, `u32le`, `u64le`, `i16le`, `i32le`, `i64le`, `u16be`, `u32be`, `u64be`, `i16be`, `i32be`, `i64be` | `2, 4, 8 B` | `2, 4, 8 B` | Exact byte order in `@wire` structs |
| Floating Point | `f32`, `f64` | `4 B`, `8 B` | `4 B`, `8 B` | IEEE-754; strict quiet NaN canonicalization |
| Physical Units | `Duration`, `Bytes`, `Money` | `8 B` | `8 B` | Nominal types preventing unit mixups |
| SIMD Values | `vec4f`, `vec4i`, `vec16u8`, `mat4f` | `16 B` (`mat4f=64 B`) | `16 B` (`mat4f=64 B`) | 16-byte aligned; portable `Vec<T, N>` also supported |
| Slices & Strings | `str`, `[]T`, `[]mut T` | `16 B` (`{ptr, len}`) | `8 B` (`{ptr, len}`) | Zero implicit reallocation |
| Handles | `Fid`, `Idx<T>`, `Arena`, `chan<T>` | `4 B`, `4 B`, `24 B`, `8 B` | `4 B`, `4 B`, `12 B`, `4 B` | `Fid` and `Idx<T>` use `0xffffffff` niche |

## Native 128-Bit Integers and Wide Multiplication

Kuda v0.11.0 supports native `i128` and `u128` across all five execution backends (`bin`, `wasm32`, `gopkg`, `portable`, `js`) and `emit/abi` (`kd_i128`, `kd_u128`). Values occupy 16 bytes with 8-byte alignment (low `u64` at offset `0`, high `u64` at offset `8`).

Use `mul_wide` to produce a full-width product without overflow, and `mul_hi` to extract the upper half of a multiplication directly:

```kuda
pkg wide_demo

func WideProductU64(a: u64, b: u64) -> u128 {
    return mul_wide(a, b)
}

func WideProductI64(a: i64, b: i64) -> i128 {
    return mul_wide(a, b)
}

func HighMulMax() -> u64 {
    let m: u128 = 0xffffffffffffffffffffffffffffffffu128
    let h: u128 = mul_hi(m, m)
    return (h >> 64u128) as u64
}

func MinI128() -> i128 {
    return -170141183460469231731687303715884105728i128
}
```

Strict overflow semantics trap on division or remainder by zero and on `MIN / -1`, while `MIN % -1` evaluates to `0`.

## Numeric Literal Precision and Rounding

An explicit floating-point context type sets the precision of unsuffixed literals, and each arithmetic operation rounds at its own precision:

```kuda
pkg numeric_rules

const (
    SampleRate: f64 = 44100
    HalfF64: f64 = 1 / 2
    RoundedF32: f32 = 16777217.0
    IntFirst: f64 = (1 / 2) as f64
)
```

In `HalfF64`, division happens in `f64` and yields `0.5`. In `IntFirst`, `(1 / 2)` finishes in integer arithmetic first (`0`) before the cast produces `0.0`. Decimal literals in an `f32` context round directly to the nearest `f32` (ties to even significand).

Strict scalar `+`, `-`, `*`, `/`, and `sqrt` canonicalize newly produced NaNs to negative quiet NaN (`0xffc00000` for `f32`, `0xfff8000000000000` for `f64`). Code marked `@fastmath` relaxes that guarantee.

## Physical Unit Literals

`Duration`, `Bytes`, and `Money` are distinct 8-byte nominal types that prevent accidentally adding milliseconds to bytes or cents:

| Type | Literal Examples | Purpose |
| --- | --- | --- |
| `Duration` | `500ns`, `10ms`, `2s` | Timeouts, intervals, `alt timeout(...)` |
| `Bytes` | `512B`, `4KiB`, `32KiB`, `1MiB` | Arena capacities, stack budgets, buffer caps |
| `Money` | `$10.00`, `$0.25` | Fixed-point currency without float drift |

```kuda
pkg units_demo

@budget(stack = 32KiB, alloc = 0)
func DefaultTimeout() -> Duration {
    return 250ms
}

func FrameCap() -> Bytes {
    return 64KiB
}
```

## Arrays, Slices, Strings, and Tuples

### Fixed Arrays

A fixed array `[N]T` owns `N` contiguous elements inline and passes and returns by value. `a.len` evaluates to `N` as `usize`.

```kuda
pkg array_demo

func Rows() -> [2][3]i32 {
    return [[1i32, 2i32, 3i32], [4i32, 5i32, 6i32]]
}

func PickCell() -> i32 {
    return Rows()[1][2]
}
```

### Slices and Range Slicing

A slice `[]T` (read-only) or `[]mut T` (mutable) borrows existing storage as `{ ptr, len }`. Range expressions `a[lo..hi]` include `lo`, exclude `hi`, clip unsigned bounds to the current view length, and return an empty slice when reversed (`lo >= hi`).

- `a[..]` borrows the entire array or slice.
- `a[lo..]` evaluates the base once and uses its length as the upper bound.
- `a.as_bytes()` borrows a fixed byte array `[N]u8` as a read-only `[]u8`.
- Indexing `a[i]` traps when `i >= a.len`, unless `--proof-opt` proves safety statically.

### Strings

Strings (`str`) are UTF-8 byte slices. `str.len` returns byte length, not code-point count: `"Aλ🎹".len` is `7`, and `str.index_of("Aλ🎹", "🎹")` returns `3` (missing matches return `-1i64`). Converting a byte slice via `.as_str()` borrows its storage and obeys the same lifetime rules as slices.

### Tuples

Tuples group heterogeneous values inline without declaring a named struct and pair naturally with destructuring:

```kuda
pkg tuple_demo

func SplitRatio(num: i64, den: i64) -> (i64, i64) {
    return (num / den, num % den)
}

func UseSplit() -> i64 {
    let (q, r) = SplitRatio(17, 5)
    return q * 10 + r
}
```

## Struct Layout Attributes

Kuda offers four explicit representation attributes so you never guess how fields sit in memory:

| Attribute | Meaning | Checks and Guarantees |
| --- | --- | --- |
| `@wire(size=N, align=A)` | Exact binary wire format | Zero implicit padding; compiler fails with byte-offset table if total size != `N` |
| `@repr(c)` | C ABI alignment and tail padding | Emits `_Static_assert` in native `bin` builds and `unsafe.Offsetof` checks in `gopkg` |
| `@repr(packed)` | 1-byte alignment, no padding | Compact storage; explicit access handling |
| `@soa` | Struct-of-Arrays layout | Column-major fields for SIMD and cache-friendly loops |

### Exact `@wire` Framing

Use explicit endian scalar types inside `@wire` structs for network headers, binary file formats, and GPU command frames:

```kuda
pkg wire_demo

@wire(size = 16, align = 4)
struct PacketHeader {
    magic: u32be,
    version: u16be,
    flags: u16be,
    payload_len: u32le,
    crc32c: u32le,
}

func HeaderSize() -> usize {
    return @sizeof(PacketHeader)
}

func PayloadOffset() -> usize {
    return @offsetof(PacketHeader, payload_len)
}
```

Combine `@wire` with `@bits(N)` for sub-byte bitfields and `validate_view` when parsing untrusted external frames.

### C ABI Interop with `@repr(c)`

`@repr(c)` matches the target C ABI exactly, including natural alignment padding around 128-bit fields:

```kuda
pkg abi_demo

@repr(c)
struct PaddedWide {
    tag: u8,
    value: u128,
    tail: u8,
}
```

For exported native functions returning fixed arrays (`@export("Rows") func Rows(...) -> [2][3]i32`), C callers receive a value-owning wrapper struct (`struct kd_return_Rows result = Rows(matrix);`) and read `result.items[1][2]`.

## Compile-Time Introspection Intrinsics

| Intrinsic | Result Type | Behavior |
| --- | --- | --- |
| `@sizeof(T)` | `usize` | Exact byte size of type `T` for the active target pointer width |
| `@offsetof(S, field)` | `usize` | Exact byte offset of `field` within struct `S` |
| `@bytes("...")` | `[]u8` | Embed static byte data in `.rodata` |
| `@mdpp("...")` | `[]u8` | Render inline Markdown++ into highlighted HTML bytes in `.rodata` |
| `@mdpp_file("path")` | `[]u8` | Render a relative Markdown++ file into `.rodata` (blocks path traversal) |

:::tip
Run `kuda explain --line <N> <file.kd>` on any `@wire` or `@repr(c)` declaration to print the compiler's exact field-by-field byte offsets, sizes, alignment, and padding.
:::

## Enums and Niche Optimization

Enums support explicit tag widths (`enum E : u8`), unit variants, tuple payloads, and named struct payloads. `match` enforces exhaustiveness at compile time.

```kuda
pkg enum_demo

enum Op : u8 {
    Nop
    Add(i32)
    Write { addr: u32, val: u32 }
}

func SizeOfOp() -> usize {
    return @sizeof(Op)
}
```

`Fid` and `Idx<T>` reserve the sentinel value `0xffffffff` as their empty niche, so `?Fid` and `?Idx<T>` remain exactly `4 B` with zero extra tag byte.

## Operator Precedence

From lowest (`1`) to highest (`13`):

| Prec | Category | Operators | Associativity |
| ---: | --- | --- | --- |
| `1` | Logical OR | `\|\|` | Left |
| `2` | Logical AND | `&&` | Left |
| `3` | Bitwise OR | `\|` | Left |
| `4` | Bitwise XOR | `^` | Left |
| `5` | Bitwise AND | `&` | Left |
| `6` | Equality | `==`, `!=` | Left |
| `7` | Relational | `<`, `<=`, `>`, `>=` | Left |
| `8` | Shift | `<<`, `>>` | Left |
| `9` | Additive | `+`, `-` | Left |
| `10` | Multiplicative | `*`, `/`, `%` | Left |
| `11` | Explicit Cast | `expr as Type` | Left |
| `12` | Unary / Receive | `-`, `!`, `~`, `*`, `&`, `&mut`, `<-ch` | Prefix |
| `13` | Postfix | `?`, `??`, `f(...)`, `a[i]`, `a[lo..hi]`, `x.field`, `T.{...}` | Left |
