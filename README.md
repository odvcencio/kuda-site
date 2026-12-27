# kuda-site

Official Kuda v0.11.0 landing page, documentation, and live compiler playground.
Built entirely in Kuda on top of `kor` (`kuda-on-rails`) with zero Go runtime,
zero Node or npm build chain, and zero hand-written JavaScript.

## Architecture

- `/` Landing page: `0 B` JavaScript. Server-rendered HTML with syntax-highlighted Kuda v0.11.0 code via `kor.web.highlight`.
- `/docs` and `/docs/:slug` Documentation: `0 B` JavaScript. Eight chapters streamed via chunked HTTP using 4 KiB stack buffers.
- `/playground` Live Playground: progressive HTML form backed by `POST /__actions/playground` running the real `kuda` compiler via `proc.run` (`uses /proc:exec`, zero shell, 2500 ms timeout, 8 KiB source cap).
- `assets/brand/` Official Kuda brand SVGs from `odvcencio/kuda/assets/brand/`.

## Build and run

```sh
kuda build --target=c23 -o dist/kuda-site .
./dist/kuda-site
```

The server listens on `0.0.0.0:8080` by default and exposes `GET /healthz`.
It probes `/app/bin/kuda` first (container image) and falls back to `/home/draco/work/.runtime/kuda-kor-bin`.
