# kuda-site

> **Moved:** The canonical source for [kuda.m31labs.dev](https://kuda.m31labs.dev) now lives in [`odvcencio/kuda/site/`](https://github.com/odvcencio/kuda/tree/main/site) alongside the language and compiler.

Official **Kuda v0.14.0** landing page, documentation, Scene3D WebGPU demo, and live compiler playground at [kuda.m31labs.dev](https://kuda.m31labs.dev).
Built in pure Kuda on top of `"std/http"` and **Shimu v0.4.0** (`github.com/odvcencio/shimu@v0.4.0`, [shimu.m31labs.dev](https://shimu.m31labs.dev)).

## Architecture

- `/` Landing page: `0 B` JavaScript. Server-rendered HTML with startup syntax-highlighted Kuda snippets via `shimu/web/highlight` (`gotreesitter` + `kuda.bin`).
- `/docs` and `/docs/:slug` Documentation: `0 B` JavaScript. Twenty-two chapters compiled into `.rodata` HTML via `@mdpp_file`.
- `/scene3d` WebGPU demo: four interactive 3D scenes powered by zero-import `dist/client.wasm` and `public/gpu.js` (with Canvas2D fallback).
- `/playground` Live Playground: progressive HTML form backed by `POST /__actions/playground` running the real `kuda v0.14.0` compiler via `proc.run` (`uses /proc:exec`, zero shell, 2500 ms timeout, 8 KiB source cap, keyed per-IP rate limit), plus CSRF-gated live highlighting (`POST /__actions/highlight`).
- `server/` idiomatic `std/http` server (`http.ReadRequest`, `http.NewResponse`, `http.Bind`, automatic `HEAD` handling, `static.ServePrefix`, `static.Serve`, env-driven session secret & `Secure` cookie flag).
- `assets/brand/` official Kuda brand SVGs and `assets/grammar/kuda.bin`.

## Build and run

```sh
kuda fmt .
kuda check --no-cache .
kuda build -o dist/kuda-site .
./dist/kuda-site
```

Listens on `0.0.0.0:8080` by default and exposes `GET /healthz` and `GET /readyz`.
Set `KUDA_SESSION_SECRET` (32+ bytes) and `KUDA_COOKIE_SECURE=1` behind TLS.
