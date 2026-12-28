# Testing, BDD Suites, and Profiling

Kuda includes a built-in test runner, BDD-style suites, table-driven tests, property tests, compiled coverage, ThreadSanitizer race runs, repeatable microbenchmarks, and `pprof`-compatible profiling. No third-party test framework is required.

[[toc]]

## Writing Tests

Declare standalone tests with `test "name" { ... }`. Assertion statements (`assert`, `expect`, `reject`, `matches`) live inside test bodies and are disallowed inside ordinary runtime functions by the grammar.

```kuda
pkg audio_test

func fold(seed: usize) -> usize {
    var value = seed
    for i in 0..4096 {
        value = (value ^ (value >> 7)) + (i as usize)
    }
    return value
}

test "nonzero fold" {
    assert(fold(128) != 0)
}
```

Run tests with:

```sh
kuda test audio_test.kd
kuda test ./...
kuda test --sim .
kuda test --filter nonzero audio_test.kd
```

Use `--sim` to run tests inside the deterministic simulation environment (`FaultyMemFs` + `VirtualClock`).

## BDD Suites, Tables, and Properties

The grammar supports structured test tiers (`unit`, `integration`, `e2e`), lifecycle hooks (`before`/`after` with `each`/`all`), BDD scenarios (`given`, `when`, `then`), table-driven tests, and property-based tests:

```kuda
pkg math_suite

func add(a: i64, b: i64) -> i64 {
    return a + b
}

unit "arithmetic basics" {
    given "positive operands" {
        expect(add(2, 3) == 5)
    }
    when "adding zero" {
        expect(add(7, 0) == 7)
    }
    then "commutativity holds" {
        expect(add(4, 9) == add(9, 4))
    }
}

table "addition cases" [
    { a: 1, b: 2, want: 3 },
    { a: 0, b: 5, want: 5 },
    { a: -3, b: 3, want: 0 },
] |row| {
    assert(add(row.a, row.b) == row.want)
}

property "add commutes" (a: i32, b: i32) {
    assert(add(a as i64, b as i64) == add(b as i64, a as i64))
}
```

| Keyword | Purpose |
| --- | --- |
| `test "desc" { ... }` | Standalone test block |
| `unit` / `integration` / `e2e` | Tiered suite container |
| `before` / `after` (`each` / `all`) | Suite setup and teardown hooks |
| `given` / `when` / `then` | Structured BDD scenario blocks |
| `table "desc" [ ... ] \|row\| { ... }` | Parameterized row-by-row test |
| `property "desc" (params) { ... }` | Shrunk property-based test |
| `assert`, `expect`, `reject`, `matches` | Test assertions |

:::note
Suites, tables, properties, `expect`, `reject`, `@skip`, and `@slow` run on the default runner. Compiled `--cover` mode executes `test` blocks using `assert(...)` and fails before execution if `--filter` also selects a suite, table, or property.
:::

## Coverage and Race Detection

```sh
kuda test --cover audio_test.kd
kuda test --coverprofile coverage.json audio_test.kd
kuda test --race ./...
```

- **`--cover` / `--coverprofile`**: compiles `test` blocks with `assert(...)` and records hit counts per emitted function entry and statement. The denominator is the reachable code emitted for each selected test.
- **`--race`**: compiles and runs tests with the host C compiler's ThreadSanitizer (preferring Clang on Linux when available). Run `--race`, `--cover`, and timing benchmarks in separate passes so instrumentation never skews timings.

## Benchmarks and `@performance`

Write automatic benchmarks (one operation per invocation) or explicit batch benchmarks taking `(b: &mut Bench)`:

```kuda
pkg bench_demo

func fold(seed: usize) -> usize {
    var value = seed
    for i in 0..4096 {
        value = (value ^ (value >> 7)) + (i as usize)
    }
    return value
}

@performance(p99 = 2ms, allocs = 0)
bench "render block" (b: &mut Bench) {
    arena scratch(4KiB) {
        let frame = arena.alloc_bytes(scratch, 128)
        b.ResetTimer()
        for i in 0..b.N {
            b.Consume(fold(frame.len + i))
        }
        b.StopTimer()
    }
}

bench "single call" {
    assert(fold(128) != 0)
}
```

Rules for explicit `&mut Bench` handles:

- Execute one serial `0..b.N` loop to completion (no skipped, interrupted, or repeated loops).
- Keep `b.ResetTimer()` and `b.StopTimer()` outside the timed loop.
- Pass computed results to `b.Consume(...)` so dead-code elimination cannot drop the kernel.

### Running and Comparing Benchmarks

```sh
kuda test --bench render --list audio_test.kd
kuda test --bench render --count 7 --bench-time 250ms --json audio_test.kd > before.json
kuda test --bench render --count 7 --bench-time 250ms --compare before.json --max-regression 5 audio_test.kd
kuda test --bench render --bench-time 20000x --deadline 2666666ns audio_test.kd
```

| Flag | Behavior |
| --- | --- |
| `--bench REGEX` | Selects named `bench` blocks, `@bench` functions, and `bench_*` functions |
| `--list` | Prints matched benchmarks without executing |
| `--count N` | Number of measured serial rounds (default `5`; `--compare` requires at least `3`) |
| `--bench-time D\|Nx` | Target duration per round or exact iteration count up to `1,000,000` |
| `--compare FILE` | Compares schema, host, target, compiler, and case ID against baseline JSON |
| `--max-regression PCT` | Fails only when median slowdown exceeds threshold and every current round is slower than every baseline round |
| `--deadline DUR` | Measures individual operations after throughput rounds; fails on a single miss |
| `--target bin\|gopkg\|wasm32` | Runs automatic benchmarks across targets (explicit timers require `bin`) |

:::tip
A 128-frame audio buffer at 48 kHz gives roughly `2.667 ms` per block. Always leave headroom for the rest of the audio graph, and note that sampled percentiles cannot substitute for a hard deadline proof.
:::

## Profiling (`kuda run --profile` and `kuda pprof`)

Record a single profile per invocation using standard compressed `pprof` output with full Kuda source locations:

```sh
kuda run --cpuprofile app.pprof main.kd
kuda run --profile realtime=callbacks.pprof main.kd
kuda test --bench render --memprofile memory.pprof audio_test.kd
kuda pprof --top cpu.pprof
kuda pprof --list fold cpu.pprof
kuda pprof --top --diff before.pprof after.pprof
kuda pprof --web cpu.pprof
```

| `--profile KIND=FILE` | What the Native Worker Records |
| --- | --- |
| `cpu` | CPU timer samples of Kuda call stacks |
| `allocs` | Allocation count and cumulative bytes (`--memprofile` selects this) |
| `arena` | Arena allocation count, cumulative bytes, and peak offset |
| `heap` | Direct heap allocations still live at exit on Linux |
| `stack` | Instrumented stack depth at Kuda call sites (diagnostic estimate) |
| `fiber`, `steal`, `block` | Fiber dispatches, successful work steals, and park/reschedule times |
| `cap`, `gpu` | Bytes and elapsed nanoseconds in Plan 9 reads/writes (`/gpu` for `gpu`) |
| `realtime` | Individual operation durations or `@performance` callback samples |

The observer captures up to **32,768 events** with up to **32 frames** each. Always inspect the reported dropped count. Regular release builds emit zero observation hooks.

## Editor and MCP Integration

- **VS Code**: enable workspace trust and `kuda.workspace.trusted` to unlock **Bench** and **Profile CPU** code lenses over the current file snapshot. Inline CPU hints expire as soon as the source changes.
- **MCP**: start `kuda mcp --workspace . --allow-benchmarks` only for trusted workspaces. The `kuda_benchmark` tool accepts a workspace-relative `.kd` path, exact benchmark name, and optional profile kind, returning JSON timings and hotspots with no shell command or arbitrary output path.
