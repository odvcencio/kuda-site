# Concurrency and Resource Budgets

Kuda provides structured, data-race-free concurrency with bounded resource budgets across native `bin`, portable Go, and server runtimes. Parallel work executes inside lexical `par { ... }` fork-join blocks, communicates over typed `chan<T>` channels or lock-free atomics, and coordinates timeouts through `alt` selection.

[[toc]]

## Runtimes and Platform Matrix

The native `bin` backend ships with two selectable execution runtimes alongside the zero-C portable builder and the direct native backend:

| Mode | Flag / Target | Scheduler & I/O | Default Fiber Stack |
| --- | --- | --- | --- |
| M:N work-stealing fibers | `--runtime=fibers` (default `bin`) | Cooperative + Linux `epoll` netpoll | `4 KiB` compute, `8 KiB` path helpers, `32 KiB` durable FS/net |
| OS pthread workers | `--runtime=pthread` | Native OS threads (`pthread` / `CreateThread`) | OS thread stack |
| Zero-C portable Go | `--cc=portable` | Goroutines across 9 OS/arch targets | Go managed stack |
| Direct native | `--target=native` | Single-threaded executable emission | Native stack |

Compute fibers default to **4 KiB** of stack. A module that passes paths to ordinary file or mapping helpers reserves **8 KiB** per fiber to fit the 4 KiB path buffer. Durable filesystem and network modules default to **32 KiB** per fiber. The emitter rejects explicit stack sizes smaller than the required path buffers plus the base 4 KiB.

:::note
The direct native backend (`--target=native`) currently targets single-threaded code. Use the default `bin` target (`--target=bin`) or portable Go backend (`--cc=portable`) for `par`, `chan<T>`, and `alt`.
:::

### Cross-Platform Native Support

Kuda targets 6 native platforms across 4 C compilers (`ftlc`, `zig cc`, `clang`, `gcc`):

- `linux/amd64` (prefers `ftlc`, produces `1,280 B` `hello_cell` and `6,400 B` `kdgrep`)
- `linux/arm64` (`zig cc`, static musl ELF64)
- `darwin/arm64` and `darwin/amd64` (`zig cc`, Mach-O 64)
- `windows/amd64` and `windows/arm64` (`zig cc`, PE32+ with `NX_COMPAT` and `DYNAMIC_BASE`)

Platform primitives guard x86-64 inline assembly strictly to Linux x86-64. Non-x86 and non-Linux builds use `getrandom(2)` on Linux arm64, `arc4random_buf` on macOS, and `SystemFunction036`, `QueryPerformanceCounter`, `SRWLOCK`, `CONDITION_VARIABLE`, and `CreateThread` on Windows.

```sh
kuda build --target=bin --runtime=fibers app.kd -o dist/app
kuda build --target=bin --runtime=pthread app.kd -o dist/app-pthread
kuda build --platform=linux/arm64,darwin/arm64,windows/amd64 --cc=zig app.kd -o dist/app
kuda build --cc=portable --platform=darwin/arm64,plan9/amd64,wasip1/wasm app.kd -o dist/app
```

## Structured Concurrency with `par`

A `par { ... }` block launches concurrent branches that must all finish before control leaves the block. There are no detached background threads that outlive local stack buffers.

```kuda
pkg workers

func parallel_sum(xs: []i64) -> i64 {
    let mid = xs.len / 2
    var left: i64 = 0
    var right: i64 = 0
    par {
        {
            for i in 0..mid {
                left = left + xs[i]
            }
        }
        {
            for i in mid..xs.len {
                right = right + xs[i]
            }
        }
    }
    return left + right
}
```

### Compile-Time Race Freedom (`KD3007`)

Both `frontend` and `check` run `par` data-race analysis on every branch against outer captured locals and globals. Disjoint locals, read-read sharing, typed channels, and consistent atomic accesses are allowed. Conflicting writes, read-write pairs, and mixed atomic/non-atomic accesses fail compilation with `KD3007`:

```kuda no_check
pkg race_bad

func bad_counter() -> i64 {
    var total: i64 = 0
    par {
        { total = total + 1 }
        { total = total + 2 }
    }
    return total
}
```

:::warning
`KD3007` identifies the conflicting variable name and branch indices. Either split writes into disjoint locals, send results across a `chan<T>`, or use `atomic.add_i64` uniformly from every branch.
:::

## Typed Channels and `alt` Selection

Channels are linear, typed message queues created with `chan<T>(capacity)`. Capacity `0` creates an unbuffered rendezvous channel; a positive capacity creates a bounded FIFO queue.

- Send with `ch <- value`.
- Receive with `let v = <-ch`.
- Select across multiple channels, a `default` branch, or a `timeout(duration)` arm with `alt`.

```kuda
pkg pipe

func race_reply(a: chan<i64>, b: chan<i64>) -> i64 {
    var out: i64 = -1
    alt {
        x := <-a => { out = x }
        y := <-b => { out = y }
        timeout(15ms) => { out = 0 }
    }
    return out
}
```

In native `bin` builds, `timeout(dur)` lowers to `pthread_cond_timedwait` on POSIX and `SleepConditionVariableSRW` on Windows. In portable Go, it lowers to `<-time.After(time.Duration(dur))`.

## Lock-Free Atomics and Cancellation

When branches must share counters or cooperative cancellation flags, Kuda provides zero-allocation hardware primitives:

| Primitive | Capability | Native (`bin`) Lowering | Portable Go Lowering |
| --- | --- | --- | --- |
| `atomic.load_i64`, `atomic.store_i64` | Pure | `__atomic_*` builtins | `sync/atomic` |
| `atomic.add_i64`, `atomic.sub_i64` | Pure | `__atomic_fetch_add` / `sub` (returns old value) | `sync/atomic` (returns old value) |
| `atomic.cas_i64`, `atomic.xchg_i64` | Pure | `__atomic_compare_exchange_n` / `exchange_n` | `sync/atomic` |
| `atomic.fence` | Pure | `__atomic_thread_fence` | `sync/atomic` |
| `cancel.token`, `cancel.trigger`, `cancel.is_cancelled` | Pure | Cache-line-padded (`_Alignas(64)`) 64-slot table | Lock-free `atomic.Bool` slab |
| `os.cpu_count() -> usize` | Pure | `sysconf(_SC_NPROCESSORS_ONLN)` / `GetSystemInfo` | `runtime.NumCPU()` |
| `mem.rss_bytes() -> Bytes` | Pure | `/proc/self/statm` / `getrusage` / `GetProcessMemoryInfo` | `runtime.ReadMemStats().Sys` |
| `disk.set_write_budget(limit)`, `disk.bytes_written()` | Pure | Atomic counter returning `err=28` (`ENOSPC`) | CAS-reserved atomic counter (`err=28`) |

```kuda
pkg atomics_demo

func count_parallel(tok: u64) -> i64 {
    var acc: i64 = 0
    par {
        {
            if !cancel.is_cancelled(tok) {
                let _ = atomic.add_i64(&mut acc, 100)
            }
        }
        {
            if !cancel.is_cancelled(tok) {
                let _ = atomic.add_i64(&mut acc, 200)
            }
        }
    }
    return atomic.load_i64(&acc)
}
```

## Namespace Isolation with `rfork`

Plan 9 `rfork` clones a lexical namespace scope so child tasks or tests can mount, bind, or restrict paths without leaking changes into the parent process. Inside `verify` blocks, `rfork` pairs with `verify.FaultyMemFs` and `verify.VirtualClock` to turn concurrent and crash-recovery logic into a deterministic finite-state model.

```kuda
pkg scoped

func isolated_read(path: str) -> !usize uses /fs:ro {
    var size: usize = 0
    rfork(0) {
        let data = fs.read_file(path)?
        size = data.len
    }
    return size
}
```

## Resource Budgets (`@budget` and `KD3006`)

Functions declare static and runtime resource ceilings using `@budget(...)`:

```kuda
pkg budgeted

@budget(arena = 64KiB, threads = 4, disk_write = 1MiB)
func batch_job(workers: usize) -> i64 {
    arena scratch(16KiB) {
        let buf = arena.alloc_bytes(scratch, 256)
        return (buf.len + workers) as i64
    }
}
```

| Budget Key | Enforced Check | Failure Mode |
| --- | --- | --- |
| `arena` | Peak nested lexical `arena` capacity | `KD3006` static error |
| `stack` | Call-chain stack bytes (ceiling `32,768 B`, `32,624 B` usable) | `KD8003` / `KD3006` |
| `alloc` | Reachable heap allocation under `alloc = 0` | `KD8007` / `KD3006` |
| `threads` | Peak concurrent `par` branch count | `KD3006` static error |
| `disk_write` | Active smallest ceiling across nested calls and cleanups | Runtime `err=28` (`ENOSPC`) |

:::tip
The `bin`, portable, and direct native backends enforce the smallest active `@budget(disk_write = ...)` ceiling through nested calls and deferred cleanups. A zero-byte ceiling rejects nonempty writes. Calling `disk.set_write_budget(0B)` clears only the separate process-wide limit.
:::

## Static Deadlock Verification

Running `kuda verify` executes `VerifyConcurrency(mod)` and `VerifyResourceBudgets(mod)`:

- **Deadlock freedom**: lowers `ParBlock`, `ChanMake`, `SendStmt`, `RecvExpr`, and `AltBlock` (including `default` and `timeout(...)`) into branch CFGs and runs exhaustive BFS state exploration (`ExploreModel`). It proves deadlock freedom for bounded FIFO and unbuffered rendezvous channels, emits minimal trace witnesses for AB/BA circular waits, and confirms peak `MaxOccupancy <= Capacity`.
- **Call-graph budgets**: computes cycle-safe `PeakArenaBytes` (nested arenas and callees add; sequential blocks take the max; parallel branches add), `MaxThreads`, `disk_write` caps, and checks for leaked `mmap` views or file descriptors.
