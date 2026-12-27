# Errors, Optionals, and Deterministic Cleanup

[[toc]]

Kuda has no exceptions, no hidden stack unwinding, and no implicit heap allocations for error values. Every failure path is explicit in the function signature, unboxed inline, exhaustively checked by `match`, and paired with deterministic LIFO cleanup via `defer` and `errdefer`.

## Errno Results (`!T`)

Native OS, filesystem, networking, and subprocess builtins return `!T`, pairing a 32-bit `err` field (`0` on success, POSIX errno on failure) with a value `val`:

```kuda
pkg errno_demo

func ReadMagic(path: str, buf: []mut u8) -> !usize uses /fs:ro {
    let fd: i32 = fs.open_ro(path)?
    defer fs.close(fd)
    return fs.pread(fd, 0, buf)?
}
```

You can inspect `.err` and `.val` directly when handling expected errors without propagating them:

```kuda
pkg errno_inspect

func RunChecked(out: []mut u8, out_len: &mut usize) -> i32 uses /proc:exec {
    let args: [1]str = ["hello"]
    let res = proc.run("/bin/echo", args[0..1], b"", out, out_len, 1000)
    if res.err == 110 {
        return -2
    }
    if res.err != 0 {
        return -1
    }
    return res.val
}
```

## Typed Error Unions (`T ! (A | B)`)

For domain errors richer than an integer errno, declare named error enums with unit, tuple, or struct payloads and combine them in union return types `T ! (ErrA | ErrB)`:

```kuda
pkg errorset_demo

enum ParseError {
    InvalidByte { offset: u32, byte: u8 }
    MissingParameter { index: u32 }
    UnterminatedQuote
}

enum IoErr {
    Timeout
    Reset
}

func LegacyErrno(x: i64) -> !i64 {
    if x < 0 {
        fail 22
    }
    return x
}

@budget(stack = 32KiB, alloc = 0)
func ParseByte(x: i64) -> i64 ! ParseError {
    guard x >= 0 else {
        fail ParseError.InvalidByte.{ offset: 7u32, byte: 0x21u8 }
    }
    guard x != 99 else {
        fail ParseError.MissingParameter.{ index: 3u32 }
    }
    guard x != 77 else {
        fail ParseError.UnterminatedQuote
    }
    return x + 10
}
```

### Canonical Sorting and Widening with `?`

Error union sets canonicalize alphabetically regardless of declaration order. `IoErr | Errno | ParseError` and `ParseError | IoErr | Errno` produce the exact same `ir.ErrorSetDef` (`Errno|IoErr|ParseError`) with deterministic tag IDs `[1, 2, 3]`.

The `?` operator automatically widens any subset error (including `!T` errno results) into a wider union return type:

```kuda
pkg errorset_widen

@budget(stack = 32KiB, alloc = 0)
func WidenAndHandle(x: i64) -> i64 ! (IoErr | Errno | ParseError) {
    if x == 55 {
        fail IoErr.Timeout
    }
    if x == -5 {
        return LegacyErrno(-1)?
    }
    let v = ParseByte(x)?
    return v * 2
}

func Probe(x: i64) -> i64 {
    let r = WidenAndHandle(x)
    return match r {
        Result.Ok(v) => v,
        ParseError.InvalidByte { offset, byte } => (offset as i64) * 1000 + (byte as i64),
        ParseError.MissingParameter { index } => 400 + (index as i64),
        ParseError.UnterminatedQuote => 500,
        IoErr.Timeout => 601,
        IoErr.Reset => 602,
        .Errno(code) => 900 + (code as i64),
    }
}
```

On the JavaScript backend, typed error sets emit zero exception-throwing `__kd$Failure` allocations, maintaining parity with `c23`, `wasm32`, `gopkg`, `portable`, and `miri`.

## Optionals (`?T`) and Coalescing (`??`)

Represent absent values cleanly with `?T` (`none` when empty). Use `??` for lazy fallback evaluation: the right-hand side executes only when the left side is `none`.

```kuda
pkg optional_demo

func FirstPositive(xs: []i64) -> ?i64 {
    for v in xs {
        if v > 0 {
            return v
        }
    }
    return none
}

func PickOrDefault(xs: []i64, fallback: i64) -> i64 {
    return FirstPositive(xs) ?? fallback
}
```

`value.unwrap_or(fallback())` shares the same short-circuit rule as `??`. `Fid` and `Idx<T>` use the sentinel `0xffffffff` niche so `?Fid` and `?Idx<T>` stay `4 B`.

## Early Exits with `guard ... else`

`guard cond else { ... }` keeps happy-path logic flat and unindented. The `else` block must exit the current path (`return`, `fail`, `break`, or `continue`):

```kuda
pkg guard_demo

func ValidatePort(port: i32) -> i32 ! ParseError {
    guard port > 0 && port <= 65535 else {
        fail ParseError.MissingParameter.{ index: 0u32 }
    }
    return port
}
```

## Deterministic Cleanup: `defer` and `errdefer`

Every block maintains its own LIFO cleanup stack.

- `defer` runs on both normal exit and error exit.
- `errdefer` runs only on error exit (`fail`, a failed `?`, or returning a result with a nonzero error tag).
- Using `errdefer` inside an infallible function is rejected with `KD3205`.
- Each loop iteration has its own cleanup scope: `continue` and `break` run active `defer` handlers for that iteration (and any nested blocks exited) without triggering `errdefer` or draining outer function cleanups.
- Return expressions evaluate before cleanup handlers run.

```kuda
pkg errdefer_demo

func StepDirect(out: &mut i64) -> i64 ! ParseError {
    errdefer {
        *out = *out + 1
    }
    fail ParseError.UnterminatedQuote
}

func StepPropagate(out: &mut i64) -> i64 ! (ParseError | IoErr) {
    errdefer {
        *out = *out + 10
    }
    let v = StepDirect(out)?
    return v
}
```

When `StepPropagate` propagates the failure from `StepDirect`, `out` increments first by `1` (inner handler) and then by `10` (outer handler), producing `11` in exact reverse registration order.

## Caller-Buffered `.context()` Traces

Rich error diagnostics often need breadcrumb context without allocating strings on the heap. Kuda supports caller-buffered `.context()` traces using a fixed `ErrorTrace` buffer passed in by the caller.

- Context strings must be static literals (`KD3208` rejects non-literal context text).
- Functions adding `.context()` must bind a trace buffer (`KD3207` catches missing bindings).
- Fixed-size traces truncate deterministically rather than overflowing memory or invoking `malloc`.
- Inside `@realtime` functions, trace recording is automatically stripped at compile time so zero trace operations survive into hard-realtime code (`KD3209` verifies no trace survives).

## Error-Handling Diagnostics

| Code | Meaning |
| --- | --- |
| `KD3201` | Missing `Result.Ok` arm in exhaustive result match |
| `KD3205` | `errdefer` used inside an infallible function |
| `KD3206` | Duplicate error pattern in `match` |
| `KD3207` | Missing trace buffer binding for `.context()` |
| `KD3208` | Non-literal text passed to `.context()` |
| `KD3209` | Trace operation survived `@realtime` specialization |
| `KD3210` | Undeclared error set member |

:::tip
Prefer `T ! (A | B)` for library and domain APIs where callers branch on distinct failure cases, and `!T` for thin POSIX/Plan 9 wrappers that directly surface OS errno codes.
:::
