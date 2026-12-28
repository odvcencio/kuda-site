# A Tour of Kuda

[[toc]]

This tour walks through Kuda's core language surface in one continuous pass. Every construct shown below compiles through the same `GLR=0` grammar and lowers into one Typed MIR shared by all six targets.

## Program Structure and Imports

Every module file starts with `pkg <name>` (omitted only in single-file scripts). Imports are module-rooted and dotted, and Go-style grouped blocks keep declarations tidy.

```kuda
pkg demo

import std.math

const (
    MaxSamples: usize = 64
    Scale: f64 = 1.5
)

func DemoScaled(x: f64) -> f64 {
    return math.ClampF64(x * Scale, 0.0, MaxSamples as f64)
}
```

Semicolons are optional at line endings thanks to Go-style automatic semicolon insertion (ASI). Capitalized top-level symbols (`MaxSamples`, `Scale`, `Compute`) are exported; lowercase names remain package-private.

## Functions, Bindings, and Mutability

Use `func` to declare functions, `let` for immutable bindings, and `var` for mutable bindings. Local `var` declarations automatically zero-initialize when no initializer is given.

```kuda
pkg tour_basics

func Clamp(x: i64, lo: i64, hi: i64) -> i64 {
    if x < lo {
        return lo
    }
    if x > hi {
        return hi
    }
    return x
}

func SumEven(limit: i64) -> i64 {
    var total: i64 = 0
    var i: i64 = 0
    while i < limit {
        if (i % 2) == 0 {
            total = total + i
        }
        i = i + 1
    }
    return total
}
```

Parameter mutability is explicit: `mut buf: []mut u8` lets a callee mutate caller-owned storage without allocating. Fixed arrays pass and return by value, so mutating a fixed-array parameter does not mutate the caller's copy.

## Control Flow and Pattern Matching

`if`/`else`, `while`, `for i in 0..n`, and `for i, b in slice` cover structured loops. `match` evaluates its scrutinee once and requires exhaustive handling across enum variants.

```kuda
pkg tour_flow

enum Signal : u8 {
    Idle
    Pulse { width: u32 }
    Fault(u16)
}

func Classify(s: Signal) -> i64 {
    return match s {
        .Idle => 0,
        .Pulse { width } => width as i64,
        .Fault(code) => -(code as i64),
    }
}

func CountAbove(xs: []i64, threshold: i64) -> i64 {
    var count: i64 = 0
    for i, v in xs {
        if i >= 1024 {
            break
        }
        if v > threshold {
            count = count + 1
        }
    }
    return count
}
```

Leading-dot enum constructors (`.Idle`, `.Pulse { width: 4 }`, `.Fault(7)`) work whenever the expected type is known from context. Range expressions `xs[lo..hi]` borrow existing storage with clipped unsigned bounds.

## Structs, Enums, and Receiver Methods

Records group typed fields with deterministic layout. Attach methods using Go-style receivers: `&T` for shared borrows, `&mut T` for exclusive mutable borrows, or `T` for value receivers.

```kuda
pkg tour_types

struct Counter {
    value: i64,
    limit: i64,
}

func (c: &Counter) Value() -> i64 {
    return c.value
}

func (c: &mut Counter) Step(delta: i64) -> bool {
    let next: i64 = c.value + delta
    if next > c.limit {
        return false
    }
    c.value = next
    return true
}

func NewCounter(limit: i64) -> Counter {
    return Counter.{ value: 0, limit: limit }
}
```

Struct literals use `Type.{ field: expr }` syntax. Records can also adopt `@wire(size=N, align=A)`, `@repr(c)`, `@repr(packed)`, or `@soa` when exact byte layout or cache-friendly column storage matters.

## Traits, Impls, and Generics

Traits define static compile-time interfaces with zero vtable allocation. Combine them with parametric functions, structs, and const generic dimensions `<T, N>`.

```kuda
pkg tour_traits

trait Scorable {
    func Score(self: &Self) -> i64
}

struct Task {
    weight: i64,
    urgent: bool,
}

impl Scorable for Task {
    func Score(self: &Task) -> i64 {
        if self.urgent {
            return self.weight * 2
        }
        return self.weight
    }
}

func TotalScore<T: Scorable>(items: []T) -> i64 {
    var total: i64 = 0
    for item in items {
        total = total + item.Score()
    }
    return total
}
```

For zero-allocation fixed-capacity collections parameterized by compile-time length, use const generics:

```kuda
pkg tour_const

struct Window<T, N: usize> {
    data: [N]T,
    len: usize,
}

func (w: &Window<i64, 4>) FirstOr(fallback: i64) -> i64 {
    if w.len == 0 {
        return fallback
    }
    return w.data[0]
}
```

## Closures, Iterators, and Tuples

Non-escaping closures use `|params| expr` syntax and lower directly into inline loops with zero heap capture objects. Iterator chains fuse into a single traversal, and tuple destructuring keeps paired values concise.

```kuda
pkg tour_iter

@prove_fused
@assert_fact(fused = true)
func SumFiltered(xs: []i64, bias: i64) -> i64 {
    return xs.iter().map(|x| x + bias).filter(|x| x > 3i64).sum()
}

func ZipPairSum(a: []i64, b: []i64) -> i64 {
    return a.iter().zip(b).fold(0i64, |acc, p| {
        let (x, y) = p;
        acc + (x * y)
    })
}
```

Annotate critical pipelines with `@prove_fused` so `verify/fusion.go` independently proves single traversal and zero intermediate allocations during `kuda verify --fusion` and `kuda build`.

## Error Unions, Optionals, and Cleanup

Fallible functions return `!T` (errno-backed) or typed error unions `T ! (ErrA | ErrB)`. Use `?` to propagate and widen errors, `??` to unwrap optionals `?T`, `guard ... else` for early exits, and `defer` / `errdefer` for deterministic LIFO cleanup.

```kuda
pkg tour_errors

enum ParseErr {
    Empty
    BadByte { offset: u32, byte: u8 }
}

func ParseFirst(data: []u8) -> u8 ! ParseErr {
    guard data.len > 0 else {
        fail ParseErr.Empty
    }
    let b: u8 = data[0]
    guard b != 0u8 else {
        fail ParseErr.BadByte.{ offset: 0u32, byte: b }
    }
    return b
}

func SafeRead(data: []u8, fallback: ?u8) -> u8 {
    let parsed = ParseFirst(data)
    return match parsed {
        Result.Ok(v) => v,
        ParseErr.Empty => fallback ?? 1u8,
        ParseErr.BadByte { offset, byte } => (offset as u8) ^ byte,
    }
}
```

Inside fallible functions, `errdefer` runs only on error exit (`fail`, failed `?`, or nonzero error return), while `defer` runs on both normal and error exits.

## Strings, Interpolation, and Multi-Line Text

Strings are UTF-8 byte slices `{ ptr, len }` with zero implicit allocation. Use `"{expr}"` for interpolation and Swift-style `"""..."""` for dedented multi-line strings.

```kuda
pkg tour_strings

func Greeting() -> str {
    let doc: str = """
        line one
        line two
        """
    return doc
}
```

Convert byte slices with `.as_str()` when borrowing static or caller-owned storage. Returning a string backed by a local byte array is rejected with `KD3002`.

## Plan 9 Capabilities

Side effects are explicit on function signatures via `uses /path:mode`. A pure function declares no `uses` row and cannot touch the filesystem, network, clock, entropy, or subprocesses.

```kuda
pkg tour_caps

func RunProbe(out: []mut u8) -> !usize uses /proc:exec {
    let args: [1]str = ["ok"]
    var written: usize = 0
    let _rc = proc.run("/bin/echo", args[0..1], b"", out, &mut written, 1000)?
    return written
}
```

Supported modes are `none`, `stat`, `ro`, `wo`, `rw`, `ctl`, and `exec` (orthogonal: only `exec` or `ctl` subsumes `exec`).

## Built-In Tests and Compile-Time Markdown++

Tests live directly beside code in `*_test.kd` files using Kuda's built-in test DSL, and `@mdpp(...)` renders Markdown++ into static `.rodata` HTML bytes at compile time.

```kuda
pkg tour_test

unit "clamp bounds" {
    expect Clamp(-5, 0, 10) == 0
    expect Clamp(5, 0, 10) == 5
    expect Clamp(42, 0, 10) == 10
}
```

:::tip
In Kuda v0.11.0, `@mdpp("...")` and `@mdpp_file("guide.md")` evaluate at compile time into `[]u8` slices containing syntax-highlighted HTML with zero runtime parsing cost. See the Markdown and Docs chapter for full details.
:::

## Quick Syntax Cheat Sheet

| Feature | Kuda Syntax |
| --- | --- |
| Function & return | `func Name(x: i64) -> i64 { ... }` |
| Fallible function | `func Open(p: str) -> !i32 uses /fs:ro { ... }` |
| Immutable / mutable | `let x: i64 = 1` / `var y: i64 = 0` |
| Struct literal | `Point.{ x: 1, y: 2 }` |
| Optional & coalesce | `?T`, `opt ?? fallback` |
| Early exit | `guard cond else { return }` |
| Error propagation | `let v = call()?` |
| Cleanup | `defer close(fd)` / `errdefer rollback()` |
| Closure | `\|x\| x * 2` |
| Tuple destructuring | `let (a, b) = pair` |
| Capability row | `uses /fs/data:ro, /proc:exec` |
| Multi-line string | `""" ... """` |
