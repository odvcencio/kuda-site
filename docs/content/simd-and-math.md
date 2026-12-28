# Portable SIMD and Numerical Math

Kuda provides first-class portable vectors (`Vec<T, N>`), boolean lane masks (`Mask<N>`), explicit CPU feature selection (`--simd`), ordered horizontal reductions, saturating integer arithmetic, and a libm-free math library (`std.math` and `std.sci`). Every operation executes with matching semantics across `bin`, WASM32, GoPkg, Portable Go, JS, and the Typed MIR interpreter.

[[toc]]

## Portable Vectors (`Vec<T, N>`) and Masks (`Mask<N>`)

`Vec<T, N>` holds `N` lanes of a scalar numeric type `T` with a total width of at most **64 bytes**. `Mask<N>` holds `N` boolean lane predicates for branchless selection and predicated operations.

```kuda
pkg vecdemo

func saxpy4(a: f32, x: []f32, y: []f32, mut out: []mut f32) {
    let va: Vec<f32, 4> = simd.splat(a)
    var i: usize = 0
    while i + 4 <= x.len && i + 4 <= y.len && i + 4 <= out.len {
        let vx: Vec<f32, 4> = simd.load(x, i)
        let vy: Vec<f32, 4> = simd.load(y, i)
        simd.store(out, i, va * vx + vy)
        i = i + 4
    }
    while i < x.len && i < y.len && i < out.len {
        out[i] = a * x[i] + y[i]
        i = i + 1
    }
}
```

### Legacy Vector Primitives

Alongside generic `Vec<T, N>`, Kuda keeps fixed 128-bit and matrix value types aligned to 16 bytes for shader and geometry interop:

| Type | Lanes | Size / Align | Typical Use |
| --- | --- | --- | --- |
| `vec4f` | `4 x f32` | `16 B / 16 B` | 3D points, normals, RGBA colors |
| `vec4i` | `4 x i32` | `16 B / 16 B` | Integer indices, bitmasks |
| `vec16u8` | `16 x u8` | `16 B / 16 B` | Byte scanning, pixel rows |
| `mat4f` | `4 x vec4f` | `64 B / 16 B` | Column-major transforms |

### Shape and Type Rules

`Vec<T, N>` and `Mask<N>` distinguish arity cleanly from `stdlib/collections.kd`'s dynamic `Vec<T>`. Invalid shapes are rejected at compile time:

| Diagnostic | Rule |
| --- | --- |
| `KD2410` | Unsupported vector or mask shape (total width > 64 B, non-power-of-two lanes, `bool` or unit elements such as `Duration`) |
| `KD2411` | Incompatible operand types, mismatched mask lane count, or `simd.store` into an immutable slice |
| `KD2412` | Non-constant or out-of-range `simd.shuffle` index |
| `KD2413` | Unsupported saturating op (e.g. `simd.sat_add` on float) or reduction on a scalar |
| `KD2414` | Requested `--simd` CPU feature unavailable for the selected target |

```kuda no_check
pkg bad_simd

func too_wide(v: Vec<f64, 16>) -> f64 {
    return simd.reduce_add(v)
}

func wrong_lanes(a: Vec<f32, 4>, b: Vec<f32, 8>) -> Vec<f32, 4> {
    return a + b
}

func float_sat(a: Vec<f32, 4>, b: Vec<f32, 4>) -> Vec<f32, 4> {
    return simd.sat_add(a, b)
}
```

## Target Dispatch (`--simd`)

Select the vector instruction set explicitly when building:

```sh
kuda build --target=bin --simd=auto kernel.kd -o dist/kernel
kuda build --target=bin --simd=avx2 kernel.kd -o dist/kernel-avx2
kuda build --target=bin --simd=neon kernel.kd -o dist/kernel-neon
kuda build --target=wasm32 --simd=simd128 kernel.kd -o dist/kernel.wasm
kuda build --target=bin --simd=scalar kernel.kd -o dist/kernel-scalar
```

| `--simd` Mode | Valid Targets | Behavior |
| --- | --- | --- |
| `auto` | All | Selects best native vector width or portable scalar lowering |
| `scalar` | All | Deterministic lane-by-lane scalar loops (reference baseline) |
| `avx2` | `bin` (x86-64) | 256-bit AVX2 lowering; rejected on `wasm32` (`KD2414`) |
| `neon` | `bin` (arm64) | 128-bit NEON lowering |
| `simd128` | `wasm32` | WebAssembly `simd128` instructions; rejected on `bin` (`KD2414`) |

:::note
Requesting an incompatible feature (for example `avx2` on `wasm32` or `simd128` on `bin`) fails explicitly with `KD2414` rather than silently downgrading.
:::

## Lane Operations, Masks, and Reductions

Common vector helpers under the `simd` namespace cover memory access, lane manipulation, branchless masking, saturating integer math, and ordered horizontal reductions:

| Operation | Signature / Behavior |
| --- | --- |
| `simd.splat(x)` | Broadcasts scalar `x` across all `N` lanes |
| `simd.load(slice, idx)` | Loads `N` contiguous lanes starting at `idx` |
| `simd.store(mut slice, idx, v)` | Stores `N` lanes into a mutable slice starting at `idx` |
| `simd.select(mask, a, b)` | Returns lane `a[i]` where `mask[i]` is true, else `b[i]` |
| `simd.any(mask)` / `simd.all(mask)` | Reduces `Mask<N>` to a single `bool` |
| `simd.shuffle(a, b, [idx...])` | Permutes lanes using compile-time constant indices in `0 .. 2*N` |
| `simd.sat_add(a, b)` / `simd.sat_sub(a, b)` | Integer addition/subtraction clamping to min/max instead of wrapping |
| `simd.reduce_add(v)` | Ordered left-to-right horizontal sum across lanes `0 .. N-1` |
| `simd.reduce_min(v)` / `simd.reduce_max(v)` | Horizontal minimum / maximum across lanes |

```kuda
pkg masked

func clamp_sum_u8(a: Vec<u8, 16>, b: Vec<u8, 16>, keep: Mask<16>) -> u8 {
    let sat = simd.sat_add(a, b)
    let zero: Vec<u8, 16> = simd.splat(0u8)
    let picked = simd.select(keep, sat, zero)
    return simd.reduce_add(picked)
}

func reverse4(v: Vec<f32, 4>) -> Vec<f32, 4> {
    return simd.shuffle(v, v, [3u8, 2u8, 1u8, 0u8])
}
```

:::tip
Ordered floating-point reductions (`simd.reduce_add`) accumulate lanes strictly from index `0` to `N-1` so results match scalar loops bit for bit across targets.
:::

## `@deterministic` vs `@fastmath`

Kuda defaults to IEEE-754 deterministic semantics. Two function attributes explicitly state floating-point policy:

- **`@deterministic`**: enforces strict IEEE-754 operations, canonical NaN handling, no FMA contraction, and no algebraic reassociation. Output bits match identically across `bin`, WASM32, GoPkg, Portable Go, JS, and MIRI.
- **`@fastmath`**: permits backend FMA fusion and reassociation where bit-exact cross-target determinism is not required.

Combining `@deterministic` and `@fastmath` on the same function is a compile-time error (`KD2041`).

```kuda
pkg numerics

@deterministic
func energy(x: f64, y: f64) -> f64 {
    return (x * x) + (y * y)
}
```

```kuda no_check
pkg numerics_bad

@deterministic
@fastmath
func conflict(x: f64) -> f64 {
    return x + 1.0
}
```

## Libm-Free `std.math`

`stdlib/math.kd` ships **93 pure, libm-free math functions** written directly in Kuda. Because they carry no C `libm` dependency, freestanding ELF binaries and zero-import `wasm32` modules stay tiny and reproducible across every platform.

Categories include:

- **Basic and rounding**: `abs`, `min`, `max`, `clamp`, `floor`, `ceil`, `trunc`, `round`, `copysign`, `sign`, `mod`, `fract`, `lerp`
- **Roots and powers**: `sqrt`, `cbrt`, `hypot`, `exp`, `exp2`, `expm1`, `log`, `log2`, `log10`, `log1p`, `pow`
- **Trigonometry**: `sin`, `cos`, `tan`, `sincos`, `asin`, `acos`, `atan`, `atan2`, `sinh`, `cosh`, `tanh`, `asinh`, `acosh`, `atanh`
- **Special and classification**: `erf`, `erfc`, `gamma`, `lgamma`, `is_nan`, `is_inf`, `is_finite`, `fma`

On targets where native hardware instructions match strict IEEE behavior (such as `sqrt`), backends emit them directly; on targets without libm, pure Kuda polynomial and range-reduction implementations run identically.

## Scientific Computing (`std.sci`)

For tensor, signal-processing, and numerical linear-algebra workloads, `std/sci` and `stdlib/sci.kd` provide zero-GC building blocks over caller-provided slices and arenas:

| Module Area | Capabilities |
| --- | --- |
| Multi-dimensional views | `ViewND` with 0- or 1-based row-major and column-major indexing |
| Dense linear algebra | `SGEMM`, `DGEMM`, dot products, norms, Cholesky factorization |
| Signal processing & DSP | Radix-2 FFT / inverse FFT, windowing, convolution, statistics |
| Quantized ML kernels | `Q8_0` quantized dot products and inference helpers (paired with `std/turboquant`) |
| Automatic differentiation | Forward-mode `Dual` numbers and arena-backed reverse-mode helpers |

```kuda
pkg dsp_sample

func dot_f32(a: []f32, b: []f32) -> f32 {
    var acc: Vec<f32, 4> = simd.splat(0.0f32)
    var i: usize = 0
    while i + 4 <= a.len && i + 4 <= b.len {
        let va: Vec<f32, 4> = simd.load(a, i)
        let vb: Vec<f32, 4> = simd.load(b, i)
        acc = acc + (va * vb)
        i = i + 4
    }
    var total: f32 = simd.reduce_add(acc)
    while i < a.len && i < b.len {
        total = total + a[i] * b[i]
        i = i + 1
    }
    return total
}
```
