# Memory, Ownership, and Borrows

[[toc]]

Kuda delivers deterministic zero-GC memory safety without requiring general `'a` lifetime annotations on every function signature. Memory safety rests on five explicit mechanisms: value types on the stack, lexical bump arenas, disjoint mutable slice borrows, borrowed `view` structs, and `linear` move-only handles.

## Stratified Ownership Overview

| Layer | Construct | Lifetime Rule | Allocation Cost |
| --- | --- | --- | --- |
| Values | Scalars, structs, enums, `[N]T` | Copied/moved by value; zero dangling refs | Stack only (`0` heap) |
| Scratch Memory | `arena name(size) { ... }` | Freed atomically at block exit; no escape (`KD3002`) | O(1) bump pointer |
| Shared Borrows | `&T`, `[]T`, `str` | Multiple concurrent readers allowed | `{ ptr, len }` (`0` heap) |
| Exclusive Borrows | `&mut T`, `[]mut T` | Non-overlapping mutation proven statically | `{ ptr, len }` (`0` heap) |
| Linear Resources | `linear struct`, `Fid`, `Grant` | Consumed or closed exactly once (`KD3010`, `KD3011`) | Zero-cost handle |

## Lexical `arena` Blocks

When a function needs temporary variable-sized storage (for example reading stdin or formatting transient messages), allocate from an explicit lexical `arena` block:

```kuda
pkg arena_demo

func CountInputBytes() -> usize uses /io/stdin:ro {
    arena scratch(4KiB) {
        let data: []u8 = io.read_stdin(scratch)
        return data.len
    }
}
```

When execution leaves the `arena` block, the bump pointer resets in a single instruction. No destructor loops run, no fragmentation accumulates, and Kuda's escape analyzer (`ArenaDepth`) guarantees that no slice, string, or pointer derived from `scratch` can escape the block.

Attempting to return a slice or `str` pointing into a local array or inner arena fails compilation with `KD3002`.

```kuda no_check
pkg bad_escape

func Dangling() -> []u8 {
    var local: [16]u8
    return local[0..16]
}
```

To return variable-length bytes or text, accept a caller-owned buffer and return a view of the written prefix:

```kuda
pkg good_escape

func WritePrefix(dst: []mut u8) -> []u8 {
    if dst.len >= 2 {
        dst[0] = 79u8
        dst[1] = 75u8
        return dst[0..2]
    }
    return dst[0..0]
}
```

## Disjoint Mutable Slice Borrows

Mutating two non-overlapping regions of the same buffer is a classic systems pattern. Kuda proves disjointness statically for complementary range splits using the exact same unchanged index expression:

```kuda
pkg disjoint_demo

func SwapHalves(buf: []mut u8, mid: usize) {
    let left: []mut u8 = buf[0..mid]
    let right: []mut u8 = buf[mid..buf.len]
    if left.len > 0 && right.len > 0 {
        let tmp: u8 = left[0]
        left[0] = right[0]
        right[0] = tmp
    }
}
```

Two read-only views may overlap freely. Overlapping mutable views such as `buf[0..513]` alongside `buf[512..1024]`, repeated mutable borrows of the same buffer, or unrelated dynamic bounds (`buf[a..b]` and `buf[c..d]`) are rejected with `KD3002`.

`split_at_mut` and `restrict` semantics lower `[]mut T` parameters to `T * restrict` in native `bin` builds, letting `ftlc`, `gcc`, and `clang` emit clean non-aliasing vector code.

## Fixed Arrays, Slices, and String Views

Fixed byte arrays own their elements inline and expose read-only or mutable views explicitly:

- `a.as_bytes()` borrows `[N]u8` as a read-only `[]u8`. The view cannot outlive `a`.
- `a[..]` borrows a mutable array as `[]mut u8`.
- `bytes.as_str()` borrows a byte slice as UTF-8 `str`, inheriting its exact lifetime through copies, slices, optionals, and `??`.
- Storing a view of a local byte array into a caller-supplied `[]mut str` is rejected with `KD3002`, even through generic methods or struct fields.

Fixed arrays return by value, so returning a `[N]T` copies the owned elements before any `defer` handlers run.

## Borrowed View Structs

Zero-copy parsers and frame decoders often hold multiple slices into the same caller-owned buffer. Any `struct` carrying slice fields automatically acts as a borrowed view: the compiler tracks that the struct borrows external storage and cannot escape its source buffer's lifetime or be stored in global state (`KD3002`).

```kuda
pkg view_demo

struct FrameView {
    header: []u8,
    payload: []u8,
}

func SplitFrame(raw: []u8) -> FrameView {
    return FrameView.{
        header: raw[0..4],
        payload: raw[4..raw.len],
    }
}
```

Borrowed view structs require zero heap allocation and carry zero runtime reference counts.

## `linear` Move-Only Handles

External resources such as Plan 9 `Fid` handles and typed `Grant<Schema, Interface>` capability tokens must never be silently leaked or closed twice. Mark custom resource wrappers with `linear struct`:

```kuda
pkg linear_demo

linear struct Handle {
    fd: i32,
}

func CloseHandle(h: Handle) {
    let _id: i32 = h.fd
    let _ = h
}

func UseOnce(fd: i32) {
    let h: Handle = Handle.{ fd: fd }
    CloseHandle(h)
}
```

And the corresponding leak rejected by `KD3101`:

```kuda no_check
pkg linear_leak

linear struct Handle {
    fd: i32,
}

func LeakHandle(fd: i32) {
    let _h: Handle = Handle.{ fd: fd }
}
```

Passing `h` by value transfers ownership. Reading `h` after the move produces a use-after-move error, and exiting scope without consuming `h` produces a resource-leak error. Always pair `linear` handles with `defer` or `errdefer` so early returns and error paths release resources deterministically.

## `Idx<T>` and Generational Indices

Instead of storing raw heap pointers inside graphs, trees, or ASTs, store elements in flat contiguous slices or arenas and link them with 4-byte typed indices `Idx<T>`.

- `Idx<T>` prevents mixing an index for one slab with another slab at compile time.
- The sentinel value `0xffffffff` acts as the empty niche, so `?Idx<T>` occupies exactly `4 B` with zero extra tag byte.
- Flat index-addressed slabs stay trivial to serialize, cache-friendly, and free of cyclic ownership bugs.

For capability tokens and long-lived handles where slot reuse could create stale-handle bugs, Kuda pairs slot indices with generation counters inside 8-byte `Grant<Schema, Interface>` handles so revoked or retired slots fail closed immediately.

## Stack Budgets and Fiber Sizing

Every function frame has a statically computed stack size. Declare explicit ceilings with `@budget(stack = ..., alloc = 0)`:

```kuda
pkg budget_demo

@budget(stack = 32KiB, alloc = 0)
func ProcessChunk(data: []u8) -> u64 {
    var acc: u64 = 0u64
    for b in data {
        acc = acc + (b as u64)
    }
    return acc
}
```

### Default Fiber Stack Sizes

Inside the native `bin` M:N fiber runtime (`--runtime=fibers`), Kuda chooses the default stack size based on reachable runtime features:

| Workload | Default Fiber Stack | Notes |
| --- | --- | --- |
| Pure compute fibers | `4 KiB` | Minimal footprint (`10k` fibers stay compact and zero-alloc) |
| Durable `fs.*`, `net.*`, or `proc.run` | `32 KiB` | Automatically raised so path buffers and syscall frames never trip the stack canary |

:::warning
If you override `FiberStackBytes` manually below `4096 + feat.pathScratch` for code that touches filesystem paths, the native emitter fails compilation rather than risking a runtime stack overflow.
:::

Verify budgets across an entire module with `kuda verify`:

```sh
kuda verify --json .
```

The verifier combines static frame sizes, arena depths, and call-graph reachability into the `budgets` report and stamps verified resource bounds into version 2 `.kdreceipt.json` receipts.
