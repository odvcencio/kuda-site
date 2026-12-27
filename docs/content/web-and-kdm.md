# Web Applications and `.kdm` Markup

Kuda replaces JSX/TSX, Virtual DOM trees, bundlers, and `node_modules` with **`.kdm` (Kuda Markup)**, the `x.web` protocol primitives, and **Shimu** (ζ Andromedae · *Tiānshǐmù* 天豕目, "eye of the heavenly pig"), Kuda's pure-Kuda web framework. Static pages ship **zero bytes of JavaScript**. Interactive `@island` components compile to tiny freestanding `wasm32` modules driven by a minimal Plan 9 `/dom` and `/nav` bridge (`boot.js`, `data-shimu-*` attributes, `X-Shimu-Nav` headers) and 24-byte `GSXM` binary DOM patches.

Add Shimu as a local path dependency in `kuda.toml`:

```toml
[dependencies]
shimu = { path = "../shimu" }
```

[[toc]]

## The Three-Tier Client JavaScript Budget

Pages only pay for what they actually use:

| Tier | Page Kind | Client JS / WASM | Runtime Path |
| --- | --- | --- | --- |
| Tier 0 | Pure static SSR pages | **`0 B` JS / `0 B` WASM / `0` `<script>`** | Pre-escaped static chunks fused directly at compile time |
| Tier 1 | Interactive `@island` / soft-nav pages | **`3.7 KB` gz `boot.js`** + `< 2 KiB` `wasm32` islands | Plan 9 `/dom` & `/nav` `Fid` bridge + 24-byte `GSXM` binary patches |
| Tier 2 | 3D WebGPU / WebGL2 pages | Lazy **`4.6 KB` gz `gpu.js`** | Loaded on demand for `<CanvasBoard>` / `scene3d` surfaces |

Static-chunk fusion eliminates VDOM tree allocation and static-node hydration entirely, keeping static fragment SSR allocation-free.

## `.kdm` Component Syntax

A `.kdm` file declares server-first `component` definitions and capability-gated `@island` components with scoped `<style>` blocks and structural directives:

```kdm
package demo;

import "ui/tokens.kdm";

component Layout(title: str) {
  <style>
    .shell { max-width: 960px; margin: 0 auto; padding: 1.5rem; }
    .nav { display: flex; gap: 1rem; }
  </style>
  <main class="shell">
    <header class="nav">
      <h1>{title}</h1>
      <nav aria-label="Primary">
        <Link href="/about" prefetch="hover" transition>About</Link>
        <Link href="/docs" prefetch="viewport">Docs</Link>
      </nav>
      <div class="actions"><Slot name="actions" /></div>
    </header>
    <section class="content"><Slot /></section>
  </main>
}

@island component Counter(initial: i64) uses /dom/counter:rw {
  signal count: i64 = initial;
  derived doubled: i64 = count * 2;

  func increment() { count = count + 1; }
  func decrement() { count = count - 1; }

  <style>
    .counter { display: inline-flex; gap: 0.75rem; align-items: center; }
  </style>
  <div class="counter">
    <output>{count}</output>
    <span>Double: {doubled}</span>
    <button type="button" @click={decrement}>-</button>
    <button type="button" @click={increment}>+</button>
  </div>
}
```

### Built-In Elements and Directives

| Construct | Purpose |
| --- | --- |
| `component Name(props...)` | Server-first component compiled to pre-escaped static byte chunks and dynamic slots |
| `@island component Name(props...) uses /dom/...:rw` | Interactive component lowered to freestanding `wasm32` |
| `<Slot />` / `<Slot name="actions" />` | Default and named content projection |
| `<Link href="/..." prefetch="hover\|viewport\|none" transition>` | Same-origin enhanced navigation with `prefers-reduced-motion` support |
| `<CanvasBoard scene="..." />` | Declarative mount slot for `scene3d` WebGPU/WebGL2 surfaces |
| `@if` / `@else if` / `@else` | Structural conditional rendering |
| `@for (item in items) key={item.id}` | Keyed loop stamping `data-kd-key` (missing `key` is an error in `@island`, warning in static components) |
| `@match (expr) { Variant(x) => { ... }, _ => { ... } }` | Variant branching over tagged values |
| `@click={fn}`, `@input={fn}`, `@submit={fn}` | Typed event bindings (raw `on*` string attributes are forbidden) |
| `<style>...</style>` | Sanitized and hash-scoped to `[data-kd-s="<8hex>"]` inside `@layer components` |

## Calling `.kd` Modules from `.kdm`

`.kdm` components can import sibling `.kd` modules directly and iterate over returned structs or slices:

```kuda
pkg voices

struct Strip {
    level: i64
    label: str
}

func Strips(x: i64) -> [2]Strip {
    let rows: [2]Strip = [
        Strip.{level: x, label: "<lead>"},
        Strip.{level: x + 1, label: "pad"},
    ]
    return rows
}

func Sum(rows: []Strip) -> i64 {
    var total: i64 = 0
    for row in rows {
        total = total + row.level
    }
    return total
}
```

```kdm
package app;
import "./voices.kd";

component Preview() {
  <section>
    @for (row in voices.Strips(8)) key={row.level} {
      <p>{row.label}</p><b>{row.level}</b>
    }
    <i>{voices.Sum(voices.Strips(8))}</i>
  </section>
}
```

Text interpolation escapes `<lead>` automatically. Read-only slices and fixed arrays cross the SSR boundary safely; mutable slices and raw pointers are rejected.

## Reactive Signals and 24-Byte `GSXM` Patches

Inside `@island` components:

- `signal` declares reactive state backed by compact linear-memory slots.
- `derived` computes pure dependent expressions in topological order (cycles fail with `KD6007`).
- Event handlers mutate signals and emit exact **24-byte `GSXM` binary DOM patches** through Plan 9 `p9.write` handles to `/dom/<island>`.
- `boot.js` reads the binary patch buffer and updates only the targeted text nodes, attributes, or keyed rows without diffing a Virtual DOM.

Build and verify `.kdm` components with:

```sh
kuda web-build --verify -o site preview.kdm
kuda build --emit-kd page.kdm -o page.kd
kuda build --target=js --browser-runtime -o dist/boot.js
```

## Security, CSS, and Accessibility Gates

Every `.kdm` file is checked at compile time by `KD6000`–`KD6010`:

| Code | Rule |
| --- | --- |
| `KD6000` | `.kdm` syntax error or duplicate component name |
| `KD6001` | Raw HTML inline `on*` event attribute forbidden |
| `KD6002` | Dangerous raw tag forbidden (`<script>`, `<object>`, `<embed>`, `<applet>`, `<base>`, `<iframe srcdoc>`, `<meta refresh>`) |
| `KD6003` | Unsafe URL scheme (`javascript:`, `vbscript:`, `data:text/html`, obfuscated variants) |
| `KD6004` | Missing accessibility metadata (`<img alt>`, labeled `<button>`) or missing `@for` `key` |
| `KD6005` | Unsafe or malformed CSS (`@import`, `expression(`, `behavior:`, unbalanced braces) |
| `KD6006` | Missing `/dom` or `/nav` capability or invalid `@island` binding |
| `KD6007` | Cyclic `derived` reactive dependency graph |
| `KD6008` | Component formal verification failure (`@invariant`, `@ensures(old(...))`, `@eventually`, `@fair`) |
| `KD6009` | Invalid imported `.kd` module or call |
| `KD6010` | Unknown, missing, or mistyped child component prop |

### Built-In Web Hardening (`std/web`)

- **Nonce CSP Level 3 & Trusted Types**: `DefaultCSPPolicy` emits `script-src 'nonce-...' 'strict-dynamic' 'wasm-unsafe-eval'`, `require-trusted-types-for 'script'`, `object-src 'none'`, `base-uri 'none'`, and `frame-ancestors 'none'`.
- **Integrity & Isolation**: automatic `sha384-...` Subresource Integrity (SRI) on scripts and WASM assets, plus COOP `same-origin`, COEP `require-corp`, HSTS, and Permissions-Policy middleware.
- **CSRF & HMAC Sessions**: typed `FormSchema` validation with CSRF tokens, UTF-8 length bounds, exact `FieldDec128`, enum allowlists, and `aria-invalid` / `aria-describedby` wiring.
- **Contrast & A11y Auditing**: `AuditContrast` enforces WCAG 2.1 AA (`>= 4.5:1` normal text, `>= 3.0:1` large text) and `AuditA11y` checks 7 structural accessibility rules.
- **Streaming & Realtime Protocols**: supports progressive SSR (`RenderStream`), Server-Sent Events (SSE with CRLF injection protection), WebSockets (upgrade `101` + binary frames for KSCN/GSXM updates), and `ETag` / `If-None-Match` `304` caching.

:::tip
For pure-Kuda web servers using `x.web`, build static assets with `kuda build --emit-kd` to lower `.kdm` components into caller-buffered, zero-allocation (`allocates: null`) SSR functions.
:::

## Scoped Styles and Reduced Motion

CSS inside `<style>` blocks is parsed, sanitized, and rewritten into `@layer components` with deterministic `[data-kd-s="<8hex>"]` scoping. Layer order follows `@layer reset, tokens, base, components, utilities`, with light/dark theme tokens via `prefers-color-scheme` and `[data-theme="dark"]`, and spring presets (`MotionCrisp`, `MotionSmooth`, `MotionSnappy`, `MotionGentle`) wrapped in `@media (prefers-reduced-motion:reduce)`.
