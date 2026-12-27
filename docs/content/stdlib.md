# Standard Library Reference (`std.*`)

[[toc]]

Kuda embeds 16 core standard library modules directly inside the compiler binary under `stdlib/*.kd`. Every module is designed for zero heap allocation using caller-owned buffers and fixed arrays.

| Module | Import | Source lines | Exported symbols | Purpose |
| --- | --- | ---: | ---: | --- |
| `stdlib/collections.kd` | `import std.collections` | 2020 | 265 | Caller-buffered zero-alloc `BitSet256`, `Ring64`, generational `Slab64`, `HashMap64`, `MapU64`, generic `Map<K, V>`, `Set<T>`, `OrderedMap<K, V>`, `SlabArena`, and typed arena vectors. |
| `stdlib/core.kd` | `import std.core` | 205 | 23 | Core comparison, clamping, alignment, bit utilities, and invariant helpers. |
| `stdlib/crypto.kd` | `import std.crypto` | 558 | 36 | Constant-time SHA-256, HMAC-SHA256, HKDF, ChaCha20, Poly1305, and AEAD helpers. |
| `stdlib/decimal.kd` | `import std.decimal` | 82 | 13 | Exact 128-bit scaled fixed-point `Dec128` arithmetic compatible with financial ledgers. |
| `stdlib/json.kd` | `import std.json` | 610 | 21 | Zero-allocation streaming RFC 8259 JSON scanner and buffered writer. |
| `stdlib/math.kd` | `import std.math` | 983 | 87 | Deterministic libm-free scalar math (`ExpF64`, `LogF64`, trig, rounding, IEEE-754 bit helpers). |
| `stdlib/math3d.kd` | `import std.math3d` | 359 | 33 | Vectors, quaternions, 4x4 matrices, projections, and transforms for graphics and simulation. |
| `stdlib/path.kd` | `import std.path` | 272 | 9 | Traversal-safe POSIX and Plan 9 path cleaning, joining, splitting, and extension helpers. |
| `stdlib/plan9.kd` | `import std.plan9` | 70 | 18 | Plan 9 wire constants, capability path helpers, and message framing utilities. |
| `stdlib/pqc.kd` | `import std.pqc` | 378 | 25 | Post-quantum cryptographic primitives (constant-time checked). |
| `stdlib/sci.kd` | `import std.sci` | 535 | 36 | Scientific computing kernels including FFT, DSP windows, statistics, and numerical solvers. |
| `stdlib/sort.kd` | `import std.sort` | 341 | 24 | Zero-allocation in-place sorting and binary search helpers. |
| `stdlib/task.kd` | `import std.task` | 110 | 14 | Durable task journal descriptors, frame validation, and resume metadata helpers. |
| `stdlib/text.kd` | `import std.text` | 1032 | 64 | Caller-buffered `StringBuilder`, UTF-8 checks, ASCII trimming, Base64/Base64URL, HTML/URL escaping, integer and float parsing/formatting. |
| `stdlib/time.kd` | `import std.time` | 259 | 18 | Civil date calendar conversion, RFC 3339 / ISO 8601 parsing and formatting, and expiry checks. |
| `stdlib/wire.kd` | `import std.wire` | 448 | 59 | Exact `GsxmHeader` / `CellbinHeader` validation, CRC32-IEEE, varint/zigzag, and endian-explicit `ByteReader`/`ByteWriter` cursors. |

:::note
Every exported symbol begins with an uppercase letter (pure Go capitalization visibility). All embedded modules ship offline inside the `kuda` compiler binary with zero external dependencies.
:::

## Quick Example

```kuda
pkg stdlib_demo

import std.collections as c
import std.text

func main() -> i32 {
    var slots: [4]c.MapSlot<str, i32>
    var presets: c.Map<str, i32>
    presets.Init(slots[..])
    if !presets.Put("low", 61) || !presets.Put("high", 67) { return 1 }

    var buf: [32]u8
    var line = text.NewStringBuilder(buf[..])
    if !line.AppendI64((presets.Get("low") ?? 0) as i64) { return 2 }
    if !line.Append(",") { return 3 }
    if !line.AppendI64((presets.Get("high") ?? 0) as i64) { return 4 }
    if line.String() != "61,67" { return 5 }
    return 0
}
```

## `std.collections` (`stdlib/collections.kd`)

Caller-buffered zero-alloc `BitSet256`, `Ring64`, generational `Slab64`, `HashMap64`, `MapU64`, generic `Map<K, V>`, `Set<T>`, `OrderedMap<K, V>`, `SlabArena`, and typed arena vectors.

### `std.collections` types and constants

```kuda no_check
struct BitSet256
struct Ring64
struct GenHandle
struct Slab64
struct HashMap64
struct MapU64
trait TableKey
struct MapSlot<K, V>
struct Map<K, V>
struct Set<T>
struct OrderedMap<K, V>
enum ArenaErr : u8
struct SlabArena
struct ArenaBlock
struct Vec<T>
struct VecResult<T>
struct ArenaMap
struct ArenaMapResult
struct TestingAllocator
struct Ring<T>
struct Deque<T>
struct GenIdx<T>
struct SlabSlot<T>
struct Slab<T>
struct SmallVec<T>
struct Heap<T>
struct List<T>
struct ArrayVec<T, const N: usize>
struct RingSegments<T>
struct Ring<T, const N: usize>
struct BitSet<const N: usize>
struct SmallVec<T, const N: usize>
```

### `std.collections` functions (233)

```kuda no_check
func BitsetInit(bs: &mut BitSet256)
func BitsetSet(bs: &mut BitSet256, bit: u32)
func BitsetClear(bs: &mut BitSet256, bit: u32)
func BitsetHas(bs: &BitSet256, bit: u32) -> bool
func BitsetCount(bs: &BitSet256) -> u32
func BitsetPopcount(bs: &BitSet256) -> u32
func BitsetFirstSet(bs: &BitSet256) -> i32
func Ring64Init(r: &mut Ring64)
func RingLen(r: &Ring64) -> u32
func RingIsFull(r: &Ring64) -> bool
func Ring64Push(r: &mut Ring64, val: i64) -> bool
func Ring64Pop(r: &mut Ring64) -> i64
func Slab64Init(s: &mut Slab64)
func SlabAlloc(s: &mut Slab64, val: i64) -> GenHandle
func Slab64Has(s: &Slab64, h: GenHandle) -> bool
func Slab64Get(s: &Slab64, h: GenHandle) -> i64
func SlabFree(s: &mut Slab64, h: GenHandle) -> bool
func MapInit(m: &mut HashMap64)
func MapPut(m: &mut HashMap64, key: u64, val: i64) -> bool
func MapHas(m: &HashMap64, key: u64) -> bool
func MapGet(m: &HashMap64, key: u64) -> i64
func MapDel(m: &mut HashMap64, key: u64) -> bool
func MapLen(m: &HashMap64) -> u32
func MapU64Init(m: &mut MapU64)
func MapU64Len(m: &MapU64) -> u32
func MapU64Put(m: &mut MapU64, key: u64, val: u64) -> bool
func MapU64Has(m: &MapU64, key: u64) -> bool
func MapU64Get(m: &MapU64, key: u64) -> u64
func MapU64Del(m: &mut MapU64, key: u64) -> bool
func TableInit<K, V>(m: &mut Map<K, V>, mut slots: []mut MapSlot<K, V>)
func TableFind<K, V>(m: &Map<K, V>, key: K) -> usize
func TableGet<K, V>(m: &Map<K, V>, key: K) -> MapSlot<K, V>
func TablePut<K, V>(m: &mut Map<K, V>, key: K, value: V) -> bool
func TableDelete<K, V>(m: &mut Map<K, V>, key: K) -> bool
func SetInit<T>(s: &mut Set<T>, mut slots: []mut MapSlot<T, u8>)
func SetInsert<T>(s: &mut Set<T>, key: T) -> bool
func SetHas<T>(s: &Set<T>, key: T) -> bool
func SetDelete<T>(s: &mut Set<T>, key: T) -> bool
func OrderedMapInit<K, V>(m: &mut OrderedMap<K, V>, mut slots: []mut MapSlot<K, V>, mut order: []mut usize) -> bool
func OrderedMapPut<K, V>(m: &mut OrderedMap<K, V>, key: K, value: V) -> bool
func OrderedMapAt<K, V>(m: &OrderedMap<K, V>, pos: usize) -> MapSlot<K, V>
func OrderedMapDelete<K, V>(m: &mut OrderedMap<K, V>, key: K) -> bool
func ArenaInit(mut slab: []mut u8) -> SlabArena
func ArenaUsed(a: &SlabArena) -> usize
func ArenaRemaining(a: &SlabArena) -> usize
func ArenaHighWater(a: &SlabArena) -> usize
func ArenaReset(a: &mut SlabArena)
func ArenaAlloc(a: &mut SlabArena, size: usize) -> ArenaBlock
func VecInit<T>(v: &mut Vec<T>)
func VecLen<T>(v: &Vec<T>) -> usize
func VecCap<T>(v: &Vec<T>) -> usize
func VecClear<T>(v: &mut Vec<T>)
func VecReserve<T>(v: &mut Vec<T>, a: &mut SlabArena, needed: usize) -> ArenaErr
func VecSet<T>(v: &Vec<T>, a: &mut SlabArena, index: usize, value: T) -> ArenaErr
func VecPush<T>(v: &mut Vec<T>, a: &mut SlabArena, value: T) -> ArenaErr
func VecGet<T>(v: &Vec<T>, a: &SlabArena, index: usize) -> VecResult<T>
func VecPop<T>(v: &mut Vec<T>, a: &SlabArena) -> VecResult<T>
func ArenaVecU8Init(v: &mut ArenaVecU8)
func ArenaVecU8Len(v: &ArenaVecU8) -> usize
func ArenaVecU8Cap(v: &ArenaVecU8) -> usize
func ArenaVecU8Clear(v: &mut ArenaVecU8)
func ArenaVecU8Reserve(v: &mut ArenaVecU8, a: &mut SlabArena, needed: usize) -> ArenaErr
func ArenaVecU8Set(v: &ArenaVecU8, a: &mut SlabArena, index: usize, value: u8) -> ArenaErr
func ArenaVecU8Push(v: &mut ArenaVecU8, a: &mut SlabArena, value: u8) -> ArenaErr
func ArenaVecU8Get(v: &ArenaVecU8, a: &SlabArena, index: usize) -> VecResult<u8>
func ArenaVecU8Pop(v: &mut ArenaVecU8, a: &SlabArena) -> VecResult<u8>
func ArenaVecU32Init(v: &mut ArenaVecU32)
func ArenaVecU32Len(v: &ArenaVecU32) -> usize
func ArenaVecU32Cap(v: &ArenaVecU32) -> usize
func ArenaVecU32Clear(v: &mut ArenaVecU32)
func ArenaVecU32Reserve(v: &mut ArenaVecU32, a: &mut SlabArena, needed: usize) -> ArenaErr
func ArenaVecU32Set(v: &ArenaVecU32, a: &mut SlabArena, index: usize, value: u32) -> ArenaErr
func ArenaVecU32Push(v: &mut ArenaVecU32, a: &mut SlabArena, value: u32) -> ArenaErr
func ArenaVecU32Get(v: &ArenaVecU32, a: &SlabArena, index: usize) -> VecResult<u32>
func ArenaVecU32Pop(v: &mut ArenaVecU32, a: &SlabArena) -> VecResult<u32>
func ArenaVecI64Init(v: &mut ArenaVecI64)
func ArenaVecI64Len(v: &ArenaVecI64) -> usize
func ArenaVecI64Cap(v: &ArenaVecI64) -> usize
func ArenaVecI64Clear(v: &mut ArenaVecI64)
func ArenaVecI64Reserve(v: &mut ArenaVecI64, a: &mut SlabArena, needed: usize) -> ArenaErr
func ArenaVecI64Set(v: &ArenaVecI64, a: &mut SlabArena, index: usize, value: i64) -> ArenaErr
func ArenaVecI64Push(v: &mut ArenaVecI64, a: &mut SlabArena, value: i64) -> ArenaErr
func ArenaVecI64Get(v: &ArenaVecI64, a: &SlabArena, index: usize) -> VecResult<i64>
func ArenaVecI64Pop(v: &mut ArenaVecI64, a: &SlabArena) -> VecResult<i64>
func ArenaVecF32Init(v: &mut ArenaVecF32)
func ArenaVecF32Len(v: &ArenaVecF32) -> usize
func ArenaVecF32Cap(v: &ArenaVecF32) -> usize
func ArenaVecF32Clear(v: &mut ArenaVecF32)
func ArenaVecF32Reserve(v: &mut ArenaVecF32, a: &mut SlabArena, needed: usize) -> ArenaErr
func ArenaVecF32Set(v: &ArenaVecF32, a: &mut SlabArena, index: usize, value: f32) -> ArenaErr
func ArenaVecF32Push(v: &mut ArenaVecF32, a: &mut SlabArena, value: f32) -> ArenaErr
func ArenaVecF32Get(v: &ArenaVecF32, a: &SlabArena, index: usize) -> VecResult<f32>
func ArenaVecF32Pop(v: &mut ArenaVecF32, a: &SlabArena) -> VecResult<f32>
func ArenaVecF64Init(v: &mut ArenaVecF64)
func ArenaVecF64Len(v: &ArenaVecF64) -> usize
func ArenaVecF64Cap(v: &ArenaVecF64) -> usize
func ArenaVecF64Clear(v: &mut ArenaVecF64)
func ArenaVecF64Reserve(v: &mut ArenaVecF64, a: &mut SlabArena, needed: usize) -> ArenaErr
func ArenaVecF64Set(v: &ArenaVecF64, a: &mut SlabArena, index: usize, value: f64) -> ArenaErr
func ArenaVecF64Push(v: &mut ArenaVecF64, a: &mut SlabArena, value: f64) -> ArenaErr
func ArenaVecF64Get(v: &ArenaVecF64, a: &SlabArena, index: usize) -> VecResult<f64>
func ArenaVecF64Pop(v: &mut ArenaVecF64, a: &SlabArena) -> VecResult<f64>
func ArenaMapLen(m: &ArenaMap) -> usize
func ArenaMapCap(m: &ArenaMap) -> usize
func ArenaMapTombstones(m: &ArenaMap) -> usize
func ArenaMapInit(m: &mut ArenaMap, a: &mut SlabArena, slots: usize) -> ArenaErr
func ArenaMapReclaim(m: &mut ArenaMap, a: &mut SlabArena)
func ArenaMapPut(m: &mut ArenaMap, a: &mut SlabArena, key: u64, value: u64) -> ArenaErr
func ArenaMapGet(m: &ArenaMap, a: &SlabArena, key: u64) -> ArenaMapResult
func ArenaMapHas(m: &ArenaMap, a: &SlabArena, key: u64) -> bool
func ArenaMapDelete(m: &mut ArenaMap, a: &mut SlabArena, key: u64) -> ArenaErr
func StringBufInit(b: &mut StringBuf)
func StringBufLen(b: &StringBuf) -> usize
func StringBufCap(b: &StringBuf) -> usize
func StringBufReset(b: &mut StringBuf)
func StringBufAsStr(b: &StringBuf, a: &SlabArena) -> str
func StringBufAppendByte(b: &mut StringBuf, a: &mut SlabArena, x: u8) -> ArenaErr
func StringBufAppendStr(b: &mut StringBuf, a: &mut SlabArena, s: str) -> ArenaErr
func StringBufAppendI64(b: &mut StringBuf, a: &mut SlabArena, x: i64) -> ArenaErr
func StringBufAppendF64(b: &mut StringBuf, a: &mut SlabArena, value: f64) -> ArenaErr
func TestingAllocatorInit(mut slab: []mut u8) -> TestingAllocator
func TestingAllocatorAlloc(t: &mut TestingAllocator, size: usize) -> ArenaBlock
func TestingAllocatorFree(t: &mut TestingAllocator, start: usize) -> ArenaErr
func TestingAllocatorAllocCount(t: &TestingAllocator) -> usize
func TestingAllocatorFreeCount(t: &TestingAllocator) -> usize
func TestingAllocatorLiveBytes(t: &TestingAllocator) -> usize
func TestingAllocatorPeakBytes(t: &TestingAllocator) -> usize
func TestingAllocatorAssertNoLeaks(t: &TestingAllocator) -> ArenaErr
func TestingAllocatorAssertZeroAlloc(t: &TestingAllocator) -> ArenaErr
func RingInit<T>(r: &mut Ring<T>, mut data: []mut T)
func RingPush<T>(r: &mut Ring<T>, x: T) -> ArenaErr
func RingPop<T>(r: &mut Ring<T>) -> VecResult<T>
func DequeInit<T>(d: &mut Deque<T>, mut data: []mut T)
func DequePushBack<T>(d: &mut Deque<T>, x: T) -> ArenaErr
func DequePopFront<T>(d: &mut Deque<T>) -> VecResult<T>
func DequePushFront<T>(d: &mut Deque<T>, x: T) -> ArenaErr
func DequePopBack<T>(d: &mut Deque<T>) -> VecResult<T>
func SlabInit<T>(s: &mut Slab<T>, mut slots: []mut SlabSlot<T>) -> ArenaErr
func SlabInsert<T>(s: &mut Slab<T>, x: T) -> GenIdx<T>
func SlabHas<T>(s: &Slab<T>, id: GenIdx<T>) -> bool
func SlabGet<T>(s: &Slab<T>, id: GenIdx<T>) -> VecResult<T>
func SlabRemove<T>(s: &mut Slab<T>, id: GenIdx<T>) -> ArenaErr
func SmallVecInit<T>(v: &mut SmallVec<T>)
func SmallVecPush<T>(v: &mut SmallVec<T>, a: &mut SlabArena, x: T) -> ArenaErr
func SmallVecGet<T>(v: &SmallVec<T>, a: &SlabArena, i: usize) -> VecResult<T>
func HeapInit<T>(h: &mut Heap<T>, mut data: []mut T)
func HeapPush<T>(h: &mut Heap<T>, x: T) -> ArenaErr
func HeapPop<T>(h: &mut Heap<T>) -> VecResult<T>
func (m: &mut Map<K, V>) Init(mut slots: []mut MapSlot<K, V>) { TableInit(m, slots) }
func (m: &Map<K, V>) Len() -> usize { return m.count }
func (m: &Map<K, V>) Has(key: K) -> bool { return TableFind(m, key) < m.slots.len }
func (m: &Map<K, V>) Get(key: K) -> ?V
func (m: &mut Map<K, V>) Put(key: K, value: V) -> bool { return TablePut(m, key, value) }
func (m: &mut Map<K, V>) Delete(key: K) -> bool { return TableDelete(m, key) }
func (s: &mut Set<T>) Init(mut slots: []mut MapSlot<T, u8>) { SetInit(s, slots) }
func (s: &Set<T>) Len() -> usize { return s.table.count }
func (s: &Set<T>) Has(key: T) -> bool { return SetHas(s, key) }
func (s: &mut Set<T>) Insert(key: T) -> bool { return SetInsert(s, key) }
func (s: &mut Set<T>) Delete(key: T) -> bool { return SetDelete(s, key) }
func (m: &mut OrderedMap<K, V>) Init(mut slots: []mut MapSlot<K, V>, mut order: []mut usize) -> bool
func (m: &OrderedMap<K, V>) Len() -> usize { return m.table.count }
func (m: &OrderedMap<K, V>) Has(key: K) -> bool { return m.table.Has(key) }
func (m: &OrderedMap<K, V>) Get(key: K) -> ?V { return m.table.Get(key) }
func (m: &OrderedMap<K, V>) At(index: usize) -> MapSlot<K, V> { return OrderedMapAt(m, index) }
func (m: &mut OrderedMap<K, V>) Put(key: K, value: V) -> bool { return OrderedMapPut(m, key, value) }
func (m: &mut OrderedMap<K, V>) Delete(key: K) -> bool { return OrderedMapDelete(m, key) }
func NewList<T>(mut data: []mut T) -> List<T>
func (v: &List<T>) Len() -> usize { return v.count }
func (v: &List<T>) Cap() -> usize { return v.data.len }
func (v: &mut List<T>) Clear() { v.count = 0 }
func (v: &List<T>) Items() -> []T { return v.data[0..v.count] }
func (v: &mut List<T>) MutItems() -> []mut T { return v.data[0..v.count] }
func (v: &mut List<T>) Push(value: T) -> bool
func (v: &mut List<T>) Extend(items: []T) -> bool
func (v: &mut List<T>) Pop() -> ?T
func (v: &mut List<T>) Remove(index: usize) -> ?T
func (v: &mut List<T>) SwapRemove(index: usize) -> ?T
func (v: &mut Vec<T>) Init() { VecInit(v) }
func (v: &Vec<T>) Len() -> usize { return VecLen(v) }
func (v: &Vec<T>) Cap() -> usize { return VecCap(v) }
func (v: &mut Vec<T>) Clear() { VecClear(v) }
func (v: &mut Vec<T>) Reserve(a: &mut SlabArena, needed: usize) -> ArenaErr { return VecReserve(v, a, needed) }
func (v: &Vec<T>) Set(a: &mut SlabArena, index: usize, value: T) -> ArenaErr { return VecSet(v, a, index, value) }
func (v: &mut Vec<T>) Push(a: &mut SlabArena, value: T) -> ArenaErr { return VecPush(v, a, value) }
func (v: &Vec<T>) Get(a: &SlabArena, index: usize) -> VecResult<T> { return VecGet(v, a, index) }
func (v: &mut Vec<T>) Pop(a: &SlabArena) -> VecResult<T> { return VecPop(v, a) }
func (v: &mut SmallVec<T>) Init() { SmallVecInit(v) }
func (v: &SmallVec<T>) Len() -> usize { return v.count }
func (v: &mut SmallVec<T>) Push(a: &mut SlabArena, x: T) -> ArenaErr { return SmallVecPush(v, a, x) }
func (v: &SmallVec<T>) Get(a: &SlabArena, i: usize) -> VecResult<T> { return SmallVecGet(v, a, i) }
func (r: &mut Ring<T>) Init(mut data: []mut T) { RingInit(r, data) }
func (r: &Ring<T>) Len() -> usize { return r.count }
func (r: &Ring<T>) Cap() -> usize { return r.data.len }
func (r: &mut Ring<T>) Push(x: T) -> ArenaErr { return RingPush(r, x) }
func (r: &mut Ring<T>) Pop() -> VecResult<T> { return RingPop(r) }
func (d: &mut Deque<T>) Init(mut data: []mut T) { DequeInit(d, data) }
func (d: &Deque<T>) Len() -> usize { return d.ring.count }
func (d: &Deque<T>) Cap() -> usize { return d.ring.data.len }
func (d: &mut Deque<T>) PushBack(x: T) -> ArenaErr { return DequePushBack(d, x) }
func (d: &mut Deque<T>) PopFront() -> VecResult<T> { return DequePopFront(d) }
func (d: &mut Deque<T>) PushFront(x: T) -> ArenaErr { return DequePushFront(d, x) }
func (d: &mut Deque<T>) PopBack() -> VecResult<T> { return DequePopBack(d) }
func (h: &mut Heap<T>) Init(mut data: []mut T) { HeapInit(h, data) }
func (h: &Heap<T>) Len() -> usize { return h.count }
func (h: &Heap<T>) Cap() -> usize { return h.data.len }
func (h: &mut Heap<T>) Push(x: T) -> ArenaErr { return HeapPush(h, x) }
func (h: &mut Heap<T>) Pop() -> VecResult<T> { return HeapPop(h) }
func (s: &mut Slab<T>) Init(mut slots: []mut SlabSlot<T>) -> ArenaErr { return SlabInit(s, slots) }
func (s: &Slab<T>) Len() -> usize { return s.count }
func (s: &Slab<T>) Cap() -> usize { return s.slots.len }
func (s: &mut Slab<T>) Insert(x: T) -> GenIdx<T> { return SlabInsert(s, x) }
func (s: &Slab<T>) Has(id: GenIdx<T>) -> bool { return SlabHas(s, id) }
func (s: &Slab<T>) Get(id: GenIdx<T>) -> VecResult<T> { return SlabGet(s, id) }
func (s: &mut Slab<T>) Remove(id: GenIdx<T>) -> ArenaErr { return SlabRemove(s, id) }
func (v: &mut ArrayVec<T, N>) push(val: T) -> bool
func (v: &mut ArrayVec<T, N>) pop() -> ?T
func (v: &ArrayVec<T, N>) get(idx: usize) -> ?T
func (v: &ArrayVec<T, N>) as_slice() -> []T
func (v: &mut ArrayVec<T, N>) clear()
func (r: &mut Ring<T, N>) push(val: T) -> bool
func (r: &mut Ring<T, N>) pop() -> ?T
func (r: &Ring<T, N>) peek() -> ?T
func (r: &Ring<T, N>) segments() -> RingSegments<T>
func (bs: &mut BitSet<N>) set(bit: usize)
func (bs: &mut BitSet<N>) clear(bit: usize)
func (bs: &BitSet<N>) test(bit: usize) -> bool
func (bs: &BitSet<N>) count() -> u32
func (bs: &mut BitSet<N>) union(other: &BitSet<N>)
func (bs: &mut BitSet<N>) intersect(other: &BitSet<N>)
func (v: &mut SmallVec<T, N>) attach_spill(mut buf: []mut T) -> bool
func (v: &mut SmallVec<T, N>) push(val: T) -> bool
func (v: &mut SmallVec<T, N>) pop() -> ?T
func (v: &SmallVec<T, N>) as_slice() -> []T
```

## `std.core` (`stdlib/core.kd`)

Core comparison, clamping, alignment, bit utilities, and invariant helpers.

### `std.core` types and constants

```kuda no_check
struct Pair<A, B>
struct Box<T>
```

### `std.core` functions (21)

```kuda no_check
func Id<T>(x: T) -> T
func MinI64(a: i64, b: i64) -> i64
func MaxI64(a: i64, b: i64) -> i64
func ClampI64(v: i64, lo: i64, hi: i64) -> i64
func AbsI64(v: i64) -> i64
func MinF64(a: f64, b: f64) -> f64
func MaxF64(a: f64, b: f64) -> f64
func ClampF64(v: f64, lo: f64, hi: f64) -> f64
func IsPowerOfTwo(x: u64) -> bool
func AlignUp(v: u64, align: u64) -> u64
func SatAddI64(a: i64, b: i64) -> i64
func SatSubI64(a: i64, b: i64) -> i64
func Fnv1a64(data: []u8) -> u64
func BsearchI64(xs: []i64, target: i64) -> i64
func SortI64(mut xs: []mut i64)
func PopcountU64(x: u64) -> u32
func NextPow2U64(x: u64) -> u64
func IsAsciiDigit(b: u8) -> bool
func IsAsciiAlpha(b: u8) -> bool
func IsAsciiSpace(b: u8) -> bool
func ToLowerAscii(b: u8) -> u8
```

## `std.crypto` (`stdlib/crypto.kd`)

Constant-time SHA-256, HMAC-SHA256, HKDF, ChaCha20, Poly1305, and AEAD helpers.

### `std.crypto` types and constants

```kuda no_check
const HLC_LOGICAL_BITS: u32 = 20u32
const HLC_LOGICAL_MASK: u64 = 0xfffffu64
const HLC_PHYS_MASK: u64 = 0xfffffffffffu64
const FNV64A_OFFSET_BASIS: u64 = 0xcbf29ce484222325u64
const FNV64A_PRIME: u64 = 0x00000100000001b3u64
const CRC32C_POLY_REV: u32 = 0x82f63b78u32
struct Sha256Digest
struct Sha256State
struct SipState
struct HybridLogicalClock
struct Sha1Digest { bytes: [20]u8 }
struct Sha1State
```

### `std.crypto` functions (24)

```kuda no_check
func Sha256Init(st: &mut Sha256State)
func Sha256Update(st: &mut Sha256State, data: []u8)
func Sha256Final(st: &mut Sha256State, out: &mut Sha256Digest)
func Sha256Oneshot(data: []u8, out: &mut Sha256Digest)
func Crc32cUpdate(crc: u32, data: []u8) -> u32
func Crc32cBytes(data: []u8) -> u32
func Fnv64aInit() -> u64
func Fnv64aUpdate(h: u64, data: []u8) -> u64
func Fnv64aBytes(data: []u8) -> u64
func Siphash24U64(k0: u64, k1: u64, data: []u8) -> u64
func HlcPack(phys_ms: u64, logical: u32) -> u64
func HlcPhysMs(ts: u64) -> u64
func HlcLogical(ts: u64) -> u32
func HlcTick(prev: u64, now_ms: u64) -> u64
func HlcMerge(local: u64, remote: u64, now_ms: u64) -> u64
func ConstTimeEq(a: []u8, b: []u8) -> bool
func Sha1Init(st: &mut Sha1State)
func Sha1Update(st: &mut Sha1State, data: []u8)
func Sha1Final(st: &mut Sha1State, out: &mut Sha1Digest)
func Sha1Oneshot(data: []u8, out: &mut Sha1Digest)
func HmacSha256(key: []u8, msg: []u8, out: &mut Sha256Digest)
func Sha1Into(data: []u8, mut out: []mut u8) -> bool
func HmacSha256Into(key: []u8, msg: []u8, mut out: []mut u8) -> bool
func Sha256Into(data: []u8, mut out: []mut u8) -> bool
```

## `std.decimal` (`stdlib/decimal.kd`)

Exact 128-bit scaled fixed-point `Dec128` arithmetic compatible with financial ledgers.

### `std.decimal` types and constants

```kuda no_check
enum RoundMode : u8
struct Dec64
```

### `std.decimal` functions (11)

```kuda no_check
func Dec64FromCents(cents: i64) -> Dec64
func Dec64Add(a: Dec64, b: Dec64) -> Dec64
func Dec64Sub(a: Dec64, b: Dec64) -> Dec64
func Dec64IsZero(d: Dec64) -> bool
func Dec64IsNegative(d: Dec64) -> bool
func Comp3ByteLen(total_digits: u32) -> u32
func RoundModeIsBankers(mode: RoundMode) -> bool
func FeeBpsI64(amount: i64, bps: i64) -> i64
func DiscountBpsI64(amount: i64, bps: i64) -> i64
func ClampScaled(v: i64, lo: i64, hi: i64) -> i64
func SplitEven(total: i64, parts: i64) -> i64
```

## `std.json` (`stdlib/json.kd`)

Zero-allocation streaming RFC 8259 JSON scanner and buffered writer.

### `std.json` types and constants

```kuda no_check
struct JsonBuf
struct JsonSpan
struct JsonI64
struct JsonBool
```

### `std.json` functions (17)

```kuda no_check
func JsonInit(cap: usize) -> JsonBuf
func ObjBegin(w: &mut JsonBuf, mut out: []mut u8)
func ObjEnd(w: &mut JsonBuf, mut out: []mut u8)
func ArrBegin(w: &mut JsonBuf, mut out: []mut u8)
func ArrEnd(w: &mut JsonBuf, mut out: []mut u8)
func Key(w: &mut JsonBuf, mut out: []mut u8, name: []u8)
func StrVal(w: &mut JsonBuf, mut out: []mut u8, val: []u8)
func U64Val(w: &mut JsonBuf, mut out: []mut u8, val: u64)
func I64Val(w: &mut JsonBuf, mut out: []mut u8, val: i64)
func BoolVal(w: &mut JsonBuf, mut out: []mut u8, val: bool)
func NullVal(w: &mut JsonBuf, mut out: []mut u8)
func SkipWs(data: []u8, pos: usize) -> usize
func ScanString(data: []u8, pos: usize) -> JsonSpan
func ScanBool(data: []u8, pos: usize) -> JsonBool
func ScanI64(data: []u8, pos: usize) -> JsonI64
func SkipValue(data: []u8, pos: usize) -> usize
func FindFieldValue(data: []u8, target_key: []u8) -> JsonSpan
```

## `std.math` (`stdlib/math.kd`)

Deterministic libm-free scalar math (`ExpF64`, `LogF64`, trig, rounding, IEEE-754 bit helpers).

### `std.math` types and constants

```kuda no_check
struct FrexpResultF64
struct FrexpResultF32
struct SinCosResultF64
struct SinCosResultF32
```

### `std.math` functions (83)

```kuda no_check
func IsFiniteF32(x: f32) -> bool
func IsFiniteF64(x: f64) -> bool
func IsNaNF32(x: f32) -> bool
func IsNaNF64(x: f64) -> bool
func IsSubnormalF32(x: f32) -> bool
func IsSubnormalF64(x: f64) -> bool
func CopySignF32(x: f32, sign: f32) -> f32
func CopySignF64(x: f64, sign: f64) -> f64
func FlushSubnormalF32(x: f32) -> f32
func FlushSubnormalF64(x: f64) -> f64
func LdexpF64(x: f64, exponent: i32) -> f64
func LdexpF32(x: f32, exponent: i32) -> f32
func FrexpF64(x: f64) -> FrexpResultF64
func FrexpF32(x: f32) -> FrexpResultF32
func NextAfterF64(x: f64, y: f64) -> f64
func NextAfterF32(x: f32, y: f32) -> f32
func UlpF64(x: f64) -> f64
func UlpF32(x: f32) -> f32
func FmaF64(x: f64, y: f64, z: f64) -> f64
func FmaF32(x: f32, y: f32, z: f32) -> f32
func FloorF64(x: f64) -> f64
func FloorF32(x: f32) -> f32
func CeilF64(x: f64) -> f64
func CeilF32(x: f32) -> f32
func RoundF64(x: f64) -> f64
func RoundF32(x: f32) -> f32
func RoundEvenF64(x: f64) -> f64
func RoundEvenF32(x: f32) -> f32
func TruncF64(x: f64) -> f64
func TruncF32(x: f32) -> f32
func FractF64(x: f64) -> f64
func FractF32(x: f32) -> f32
func ClampF64(x: f64, lo: f64, hi: f64) -> f64
func ClampF32(x: f32, lo: f32, hi: f32) -> f32
func SignF64(x: f64) -> f64
func SignF32(x: f32) -> f32
func SaturateF64(x: f64) -> f64
func SaturateF32(x: f32) -> f32
func LerpF64(a: f64, b: f64, t: f64) -> f64
func LerpF32(a: f32, b: f32, t: f32) -> f32
func RemapF64(x: f64, a: f64, b: f64, lo: f64, hi: f64) -> f64
func RemapF32(x: f32, a: f32, b: f32, lo: f32, hi: f32) -> f32
func ExpF64(x: f64) -> f64
func Exp2F64(x: f64) -> f64
func Expm1F64(x: f64) -> f64
func LogF64(x: f64) -> f64
func Log2F64(x: f64) -> f64
func Log10F64(x: f64) -> f64
func Log1pF64(x: f64) -> f64
func ExpF32(x: f32) -> f32
func Exp2F32(x: f32) -> f32
func Expm1F32(x: f32) -> f32
func LogF32(x: f32) -> f32
func Log2F32(x: f32) -> f32
func Log10F32(x: f32) -> f32
func Log1pF32(x: f32) -> f32
func SinCosF64(x: f64) -> SinCosResultF64
func SinCosF32(x: f32) -> SinCosResultF32
func SinF64(x: f64) -> f64
func CosF64(x: f64) -> f64
func TanF64(x: f64) -> f64
func SinF32(x: f32) -> f32
func CosF32(x: f32) -> f32
func TanF32(x: f32) -> f32
func SinRadiansF64(x: f64) -> f64
func CosRadiansF64(x: f64) -> f64
func SinRadiansF32(x: f32) -> f32
func CosRadiansF32(x: f32) -> f32
func SinPiF64(x: f64) -> f64
func CosPiF64(x: f64) -> f64
func SinPiF32(x: f32) -> f32
func CosPiF32(x: f32) -> f32
func SinTurnsF64(phase: f64) -> f64
func SinTurnsF32(phase: f64) -> f32
func AtanF64(x: f64) -> f64
func Atan2F64(y: f64, x: f64) -> f64
func Atan2F32(y: f32, x: f32) -> f32
func SinhF64(x: f64) -> f64
func CoshF64(x: f64) -> f64
func TanhF64(x: f64) -> f64
func SinhF32(x: f32) -> f32
func CoshF32(x: f32) -> f32
func TanhF32(x: f32) -> f32
```

## `std.math3d` (`stdlib/math3d.kd`)

Vectors, quaternions, 4x4 matrices, projections, and transforms for graphics and simulation.

### `std.math3d` types and constants

```kuda no_check
const FX_ONE: i64 = 65536
const FX_HALF_PI: i64 = 102944
const FX_PI: i64 = 205887
const FX_TWO_PI: i64 = 411775
struct Vec3f
struct Quat
struct Mat4f
struct AABB3f
struct Vec3Fx
```

### `std.math3d` functions (24)

```kuda no_check
func Vec3Add(a: Vec3f, b: Vec3f) -> Vec3f
func Vec3Dot(a: Vec3f, b: Vec3f) -> f32
func Vec3Cross(a: Vec3f, b: Vec3f) -> Vec3f
func QuatIdentity() -> Quat
func QuatMul(a: Quat, b: Quat) -> Quat
func QuatNorm(q: Quat) -> Quat
func QuatRotateVec3(q: Quat, v: Vec3f) -> Vec3f
func QuatSlerpApprox(a: Quat, b: Quat, t: f32) -> Quat
func Mat4Identity() -> Mat4f
func Mat4Translate(tx: f32, ty: f32, tz: f32) -> Mat4f
func Mat4Scale(sx: f32, sy: f32, sz: f32) -> Mat4f
func Mat4Perspective(tan_half_fov: f32, aspect: f32, near: f32, far: f32) -> Mat4f
func Mat4Mul(a: Mat4f, b: Mat4f) -> Mat4f
func Mat4TransformVec3(m: Mat4f, v: Vec3f) -> Vec3f
func AabbIntersects(a: AABB3f, b: AABB3f) -> bool
func RayAabbHit(origin: Vec3f, inv_dir: Vec3f, box_v: AABB3f) -> bool
func SpringStepF32(pos: f32, vel: f32, target: f32, omega: f32, dt: f32) -> f32
func FxMul(a: i64, b: i64) -> i64
func FxDiv(a: i64, b: i64) -> i64
func FxSqrt(x: i64) -> i64
func FxSin(angle: i64) -> i64
func FxCos(angle: i64) -> i64
func FxVec3Dot(a: Vec3Fx, b: Vec3Fx) -> i64
func FxVec3Dist2(a: Vec3Fx, b: Vec3Fx) -> i64
```

## `std.path` (`stdlib/path.kd`)

Traversal-safe POSIX and Plan 9 path cleaning, joining, splitting, and extension helpers.

### `std.path` functions (9)

```kuda no_check
func IsAbs(p: []u8) -> bool
func Basename(p: []u8) -> []u8
func Dirname(p: []u8) -> []u8
func Ext(p: []u8) -> []u8
func Stem(p: []u8) -> []u8
func HasExt(p: []u8, want: []u8) -> bool
func Join(a: []u8, b: []u8, mut out: []mut u8) -> usize
func Clean(p: []u8, mut out: []mut u8) -> usize
func IsSafeRel(p: []u8) -> bool
```

## `std.plan9` (`stdlib/plan9.kd`)

Plan 9 wire constants, capability path helpers, and message framing utilities.

### `std.plan9` types and constants

```kuda no_check
const MOUNT_REPL: u32 = 1
const MOUNT_BEFORE: u32 = 2
const MOUNT_AFTER: u32 = 4
const MOUNT_READONLY: u32 = 8
const P9_TVERSION: u8 = 100
const P9_TATTACH: u8 = 104
const P9_TWALK: u8 = 110
const P9_TLOPEN: u8 = 12
const P9_TREAD: u8 = 116
const P9_TWRITE: u8 = 118
const P9_TCLUNK: u8 = 120
const P9_QTFILE: u8 = 0
const P9_QTDIR: u8 = 128
enum OpenMode : u8
struct P9Header
struct P9Qid
```

### `std.plan9` functions (2)

```kuda no_check
func P9IsDir(qid: P9Qid) -> bool
func P9ModeAllowsWrite(mode: OpenMode) -> bool
```

## `std.pqc` (`stdlib/pqc.kd`)

Post-quantum cryptographic primitives (constant-time checked).

### `std.pqc` types and constants

```kuda no_check
const MLKEM_Q: i32 = 3329
const MLKEM_QINV: i32 = -3327
const MLKEM_NINV: i32 = 3303
struct IntervalI64
struct IntervalF64
```

### `std.pqc` functions (20)

```kuda no_check
func CtSelectU32(mask: u32, a: u32, b: u32) -> u32
func CtSelectI16(mask: i32, a: i16, b: i16) -> i16
func CtLtU32(a: u32, b: u32) -> u32
func CtEqU64(a: u64, b: u64) -> u64
func CtEqBytes32(a: []u8, b: []u8) -> u64
func KeccakF1600(mut st: []mut u64)
func Sha3256Oneshot(msg: []u8, mut st: []mut u64, st_ro: []u64, mut out32: []mut u8)
func Shake256Squeeze(msg: []u8, mut st: []mut u64, st_ro: []u64, mut out: []mut u8, out_len: usize)
func BarrettReduce(a: i16) -> i16
func MontgomeryReduce(a: i32) -> i16
func Ntt256(mut r: []mut i16, r_ro: []i16)
func InvNtt256(mut r: []mut i16, r_ro: []i16)
func IvI64Add(a: IntervalI64, b: IntervalI64) -> IntervalI64
func IvI64Sub(a: IntervalI64, b: IntervalI64) -> IntervalI64
func IvI64Mul(a: IntervalI64, b: IntervalI64) -> IntervalI64
func IvI64Contains(iv: IntervalI64, x: i64) -> bool
func IvF64Add(a: IntervalF64, b: IntervalF64) -> IntervalF64
func IvF64Sub(a: IntervalF64, b: IntervalF64) -> IntervalF64
func IvF64Mul(a: IntervalF64, b: IntervalF64) -> IntervalF64
func IvF64Contains(iv: IntervalF64, x: f64) -> bool
```

## `std.sci` (`stdlib/sci.kd`)

Scientific computing kernels including FFT, DSP windows, statistics, and numerical solvers.

### `std.sci` types and constants

```kuda no_check
enum MemOrder : u8
enum IndexBase : u8
struct TensorShape2D
struct Dual64
struct Vec3
struct WelfordState
```

### `std.sci` functions (30)

```kuda no_check
func TensorNumel2d(shape: TensorShape2D) -> u64
func TensorOffset2d(shape: TensorShape2D, row: u64, col: u64) -> u64
func DotF32Slice(a: []f32, b: []f32) -> f32
func AxpyF32Slice(alpha: f32, x: []f32, mut y: []mut f32)
func DualAdd(a: Dual64, b: Dual64) -> Dual64
func DualMul(a: Dual64, b: Dual64) -> Dual64
func SmoothstepF64(edge0: f64, edge1: f64, x: f64) -> f64
func DotF64(a: []f64, b: []f64) -> f64
func SumF64(xs: []f64) -> f64
func MeanF64(xs: []f64) -> f64
func L2SqF64(xs: []f64) -> f64
func HypotF64(x: f64, y: f64) -> f64
func HypotF32(x: f32, y: f32) -> f32
func Normalize3(v: Vec3) -> Vec3
func Cross3(a: Vec3, b: Vec3) -> Vec3
func Distance3(a: Vec3, b: Vec3) -> f64
func FFT(mut re: []mut f64, mut im: []mut f64) -> bool
func IFFT(mut re: []mut f64, mut im: []mut f64) -> bool
func Convolve1D(x: []f64, h: []f64, mut dst: []mut f64) -> usize
func CatmullRomF64(a: f64, b: f64, c: f64, d: f64, t: f64) -> f64
func ResampleLinear(src: []f64, mut dst: []mut f64) -> usize
func ResampleCubic(src: []f64, mut dst: []mut f64) -> usize
func ResampleSinc(src: []f64, mut dst: []mut f64, radius: usize) -> usize
func KahanSumF64(xs: []f64) -> f64
func NeumaierSumF64(xs: []f64) -> f64
func WelfordUpdate(s: WelfordState, x: f64) -> WelfordState
func VarianceF64(xs: []f64) -> f64
func StdDevF64(xs: []f64) -> f64
func QuantileF64(xs: []f64, q: f64, mut scratch: []mut f64) -> f64
func MedianF64(xs: []f64, mut scratch: []mut f64) -> f64
```

## `std.sort` (`stdlib/sort.kd`)

Zero-allocation in-place sorting and binary search helpers.

### `std.sort` types and constants

```kuda no_check
struct OrderU32
struct OrderI64
struct OrderU64
struct OrderF64
struct EqualRun
```

### `std.sort` functions (19)

```kuda no_check
func (self: &OrderU32) less(x: u32, y: u32) -> bool
func (self: &OrderI64) less(x: i64, y: i64) -> bool
func (self: &OrderU64) less(x: u64, y: u64) -> bool
func (self: &OrderF64) less(x: f64, y: f64) -> bool
func Heapify<C, T>(order: &C, mut a: []mut T)
func HeapPush<C, T>(order: &C, mut a: []mut T)
func HeapPop<C, T>(order: &C, mut a: []mut T) -> usize
func Partition<C, T>(order: &C, mut a: []mut T, pivot: T) -> usize
func SortBy<C, T>(order: &C, mut a: []mut T)
func StableSortBy<C, T>(order: &C, mut a: []mut T, mut scratch: []mut T) -> bool
func NthElement<C, T>(order: &C, mut a: []mut T, nth: usize) -> bool
func LowerBound<C, T>(order: &C, a: []T, key: T) -> usize
func UpperBound<C, T>(order: &C, a: []T, key: T) -> usize
func BinarySearch<C, T>(order: &C, a: []T, key: T) -> usize
func Dedup<C, T>(order: &C, mut a: []mut T) -> usize
func SortU32(mut a: []mut u32)
func SortI64(mut a: []mut i64)
func SortU64(mut a: []mut u64)
func SortF64(mut a: []mut f64)
```

## `std.task` (`stdlib/task.kd`)

Durable task journal descriptors, frame validation, and resume metadata helpers.

### `std.task` functions (14)

```kuda no_check
func Crc32cUpdate(seed: u32, data: []u8) -> u32
func Crc32cFinish(crc: u32) -> u32
func Crc32c(data: []u8) -> u32
func Kdt1HeaderLen() -> usize { return 152; }
func Kdt1MaxFrameLen() -> usize { return 65536; }
func Kdt1MaxEnvLen() -> usize { return 65384; }
func Kdj1HeaderLen() -> usize { return 64; }
func Kdt1ValidateHeader(data: []u8) -> bool
func Kdj1RecordBytes(n: usize) -> usize
func Kdj1ValidateHeader(data: []u8) -> bool
func ParFoldLeafSumI64(xs: []i64) -> i64
func ParFoldTreeSumI64(xs: []i64) -> i64
func ParFoldLeafSumF64(xs: []f64) -> f64
func ParFoldTreeSumF64(xs: []f64) -> f64
```

## `std.text` (`stdlib/text.kd`)

Caller-buffered `StringBuilder`, UTF-8 checks, ASCII trimming, Base64/Base64URL, HTML/URL escaping, integer and float parsing/formatting.

### `std.text` types and constants

```kuda no_check
struct SplitSpan
struct ParseU64Result
struct ParseI64Result
struct Codepoint
struct StringBuilder
struct DecimalDigits
struct ParseF64Result
```

### `std.text` functions (57)

```kuda no_check
func IsAsciiWs(b: u8) -> bool
func IndexOfByte(data: []u8, needle: u8) -> i64
func LastIndexOfByte(data: []u8, needle: u8) -> i64
func IndexOfSub(hay: []u8, needle: []u8) -> i64
func EqIgnoreAsciiCase(a: []u8, b: []u8) -> bool
func TrimAscii(data: []u8) -> []u8
func TrimPrefix(data: []u8, prefix: []u8) -> []u8
func TrimSuffix(data: []u8, suffix: []u8) -> []u8
func SplitNextStart(data: []u8, pos: usize, delim: u8) -> usize
func SplitNextEnd(data: []u8, start: usize, delim: u8) -> usize
func SplitNext(data: []u8, pos: usize, delim: u8) -> SplitSpan
func ParseU64(data: []u8) -> ParseU64Result
func ParseI64(data: []u8) -> ParseI64Result
func ParseHexU64(data: []u8) -> ParseU64Result
func FmtU64(v: u64, mut out: []mut u8) -> usize
func FmtI64(v: i64, mut out: []mut u8) -> usize
func FmtHexU64(v: u64, mut out: []mut u8) -> usize
func UTF8Next(data: []u8, pos: usize) -> Codepoint
func ValidUTF8(data: []u8) -> bool
func LowerASCII(b: u8) -> u8
func UpperASCII(b: u8) -> u8
func NewStringBuilder(mut buf: []mut u8) -> StringBuilder
func AppendByte(b: &mut StringBuilder, value: u8) -> bool
func AppendStr(b: &mut StringBuilder, s: str) -> bool
func AppendCodepoint(b: &mut StringBuilder, cp: u32) -> bool
func BuilderString(b: &StringBuilder) -> str
func BuilderReset(b: &mut StringBuilder)
func (b: &StringBuilder) Len() -> usize { return b.count }
func (b: &StringBuilder) Cap() -> usize { return b.buf.len }
func (b: &StringBuilder) Remaining() -> usize
func (b: &StringBuilder) Bytes() -> []u8 { return b.buf[0..b.count] }
func (b: &StringBuilder) String() -> str { return b.buf[0..b.count].as_str() }
func (b: &mut StringBuilder) Reset() { BuilderReset(b) }
func (b: &mut StringBuilder) Append(s: str) -> bool { return AppendStr(b, s) }
func (b: &mut StringBuilder) AppendByte(value: u8) -> bool { return AppendByte(b, value) }
func (b: &mut StringBuilder) AppendCodepoint(cp: u32) -> bool { return AppendCodepoint(b, cp) }
func (b: &mut StringBuilder) AppendI64(value: i64) -> bool
func (b: &mut StringBuilder) AppendU64(value: u64) -> bool
func (b: &mut StringBuilder) AppendHex(value: u64) -> bool
func (b: &mut StringBuilder) AppendF64(value: f64, precision: usize) -> bool
func LowerUnicode(cp: u32) -> u32
func UpperUnicode(cp: u32) -> u32
func ParseF64(data: []u8) -> ParseF64Result
func FmtF64(value: f64, precision: usize, scientific: bool, width: usize, pad: u8, mut out: []mut u8) -> usize
func Bad() -> usize { return 2147483647 }
func Put(mut dst: []mut u8, at: usize, src: []u8) -> usize
func Byte(mut dst: []mut u8, at: usize, b: u8) -> usize
func EqIgnoreCaseASCII(a: []u8, b: []u8) -> bool { return EqIgnoreAsciiCase(a,b) }
func Equal(a: []u8, b: []u8) -> bool
func Base64Encode(data: []u8, mut out: []mut u8) -> usize { return base64_encode(data,out,false) }
func Base64Decode(data: []u8, mut out: []mut u8) -> usize { return base64_decode(data,out,false) }
func Base64UrlEncode(data: []u8, mut out: []mut u8) -> usize { return base64_encode(data,out,true) }
func Base64UrlDecode(data: []u8, mut out: []mut u8) -> usize { return base64_decode(data,out,true) }
func HtmlEscape(data: []u8, mut out: []mut u8) -> usize
func UrlEncode(data: []u8, mut out: []mut u8) -> usize
func UrlDecode(data: []u8, mut out: []mut u8) -> usize { return url_decode(data,out,false) }
func FormDecode(data: []u8, mut out: []mut u8) -> usize { return url_decode(data,out,true) }
```

## `std.time` (`stdlib/time.kd`)

Civil date calendar conversion, RFC 3339 / ISO 8601 parsing and formatting, and expiry checks.

### `std.time` types and constants

```kuda no_check
struct CivilDate
struct Instant
struct DurationResult
```

### `std.time` functions (15)

```kuda no_check
func IsLeapYear(y: i64) -> bool
func ValidDate(d: CivilDate) -> bool
func DaysFromCivil(d: CivilDate) -> i64
func CivilFromDays(days: i64) -> CivilDate
func CivilFromDaysInto(days: i64, date: &mut CivilDate) -> bool
func UnixUTC(seconds: i64, nanos: i64) -> Instant
func AddDuration(t: Instant, nanos: i64) -> Instant
func DurationBetween(a: Instant, b: Instant) -> DurationResult
func ParseISODate(src: []u8) -> CivilDate
func ParseRFC3339(src: []u8) -> Instant
func ParseISO8601(src: []u8) -> Instant
func FormatISODate(d: CivilDate, mut dst: []mut u8) -> usize
func FormatRFC3339(t: Instant, mut dst: []mut u8) -> usize
func FormatISO8601(t: Instant, mut dst: []mut u8) -> usize
func BeforeExpiry(now: i64, expires: i64) -> bool
```

## `std.wire` (`stdlib/wire.kd`)

Exact `GsxmHeader` / `CellbinHeader` validation, CRC32-IEEE, varint/zigzag, and endian-explicit `ByteReader`/`ByteWriter` cursors.

### `std.wire` types and constants

```kuda no_check
const GSXM_MAGIC: u32 = 0x4d585347
const GSXM_VERSION: u16 = 1
const GSXM_ABI_VERSION: u32 = 5
struct GsxmHeader
struct CellbinHeader
enum CursorError : u8
struct ByteReader
struct ByteWriter
```

### `std.wire` functions (51)

```kuda no_check
func GsxmHeaderValid(hdr: GsxmHeader) -> bool
func CellbinHeaderValid(hdr: CellbinHeader) -> bool
func WirePageAlign4k(size: u64) -> u64
func Crc32Ieee(data: []u8) -> u32
func UvarintLen(v: u64) -> usize
func UvarintEncode(v: u64, mut dst: []mut u8) -> usize
func UvarintDecode(src: []u8) -> u64
func NewByteReader(data: []u8) -> ByteReader
func NewByteWriter(mut data: []mut u8) -> ByteWriter
func ReadU8(r: &mut ByteReader) -> u8
func WriteU8(w: &mut ByteWriter, value: u8) -> bool
func ReadI8(r: &mut ByteReader) -> i8
func WriteI8(w: &mut ByteWriter, value: i8) -> bool
func ReadU16LE(r: &mut ByteReader) -> u16
func WriteU16LE(w: &mut ByteWriter, value: u16) -> bool
func ReadI16LE(r: &mut ByteReader) -> i16
func WriteI16LE(w: &mut ByteWriter, value: i16) -> bool
func ReadU16BE(r: &mut ByteReader) -> u16
func WriteU16BE(w: &mut ByteWriter, value: u16) -> bool
func ReadI16BE(r: &mut ByteReader) -> i16
func WriteI16BE(w: &mut ByteWriter, value: i16) -> bool
func ReadU32LE(r: &mut ByteReader) -> u32
func WriteU32LE(w: &mut ByteWriter, value: u32) -> bool
func ReadI32LE(r: &mut ByteReader) -> i32
func WriteI32LE(w: &mut ByteWriter, value: i32) -> bool
func ReadF32LE(r: &mut ByteReader) -> f32
func WriteF32LE(w: &mut ByteWriter, value: f32) -> bool
func ReadU32BE(r: &mut ByteReader) -> u32
func WriteU32BE(w: &mut ByteWriter, value: u32) -> bool
func ReadI32BE(r: &mut ByteReader) -> i32
func WriteI32BE(w: &mut ByteWriter, value: i32) -> bool
func ReadF32BE(r: &mut ByteReader) -> f32
func WriteF32BE(w: &mut ByteWriter, value: f32) -> bool
func ReadU64LE(r: &mut ByteReader) -> u64
func WriteU64LE(w: &mut ByteWriter, value: u64) -> bool
func ReadI64LE(r: &mut ByteReader) -> i64
func WriteI64LE(w: &mut ByteWriter, value: i64) -> bool
func ReadF64LE(r: &mut ByteReader) -> f64
func WriteF64LE(w: &mut ByteWriter, value: f64) -> bool
func ReadU64BE(r: &mut ByteReader) -> u64
func WriteU64BE(w: &mut ByteWriter, value: u64) -> bool
func ReadI64BE(r: &mut ByteReader) -> i64
func WriteI64BE(w: &mut ByteWriter, value: i64) -> bool
func ReadF64BE(r: &mut ByteReader) -> f64
func WriteF64BE(w: &mut ByteWriter, value: f64) -> bool
func ReadUvarint(r: &mut ByteReader) -> u64
func WriteUvarint(w: &mut ByteWriter, value: u64) -> bool
func ReadZigZag(r: &mut ByteReader) -> i64
func WriteZigZag(w: &mut ByteWriter, value: i64) -> bool
func ReadBytes(r: &mut ByteReader) -> []u8
func WriteBytes(w: &mut ByteWriter, data: []u8) -> bool
```
