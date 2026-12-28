# Real-Time 3D Scenes (`x.scene3d` and `KGPU v2`)

Kuda's `x.scene3d` module compiles one retained-scene protocol to both **native servers (`bin`)** and **freestanding zero-import `wasm32` browser modules**. Servers serialize compact little-endian `KSCN` `@wire` packets guarded by CRC32C checksums; the browser module validates and decodes them into `KGPU v2` GPU command streams replayed by the lazy `gpu.js` WebGPU player.

[[toc]]

## Architecture Overview

```text
Native Server (x.scene3d) --[ KSCN v1/v2 @wire + CRC32C ]--> Browser WASM32 (0 imports)
                                                              |
                                                        [ KGPU v2 frame ]
                                                              v
                                                     gpu.js (WebGPU / WebGL2)
```

- **Zero host imports**: the browser WASM module imports nothing from JavaScript. All state, decoding, validation, and command encoding live in pure Kuda.
- **Disjoint caller-owned buffers**: the loader reserves separate regions for `4 KiB` of state, up to `1 MiB` of input packet bytes, and `2 MiB` of output frame bytes.
- **Entry point**: `@export("scene_frame")` with signature `(mut state: []mut u8, packet: []u8, mut frame: []mut u8) -> u32`, returning the encoded byte count (or `0` to reject a malformed or stale packet).

```sh
kuda web-build --scene3d examples/scene3d_wasm -o dist/scene
kuda build -o dist/server examples/scene3d_wasm
./dist/server > dist/scene/snapshot.bin
```

:::note
The standalone `scene3d` Go package (`github.com/odvcencio/kuda/scene3d`) has zero `std/web` imports and also renders natively via Vulkan 1.3 (SPIR-V) on Linux and Metal (MSL) on Apple Silicon with `CGO_ENABLED=0`.
:::

## Wire Framing and `CRC32C` (`KSCN` v1 & v2)

All `KSCN` records are little-endian `@wire` structs with exact verified sizes and 4-byte alignment. Float values are IEEE-754 binary32 words, and matrices are column-major.

| Struct | Size / Align | Contents |
| --- | --- | --- |
| `SceneSyncHeader` | `48 B / 4 B` | Magic (`KSCN` = `0x4e43534b`), version, 64-bit `frame_id`, `epoch`, `objects`, section counts, `total_bytes`, CRC32C (bytes `44..47` zeroed) |
| `CameraSync` | `132 B / 4 B` | View matrix (`64 B`), projection matrix (`64 B`), flags (`bit 0` flips Y) |
| `TransformSync` | `68 B / 4 B` | Object ID (`u32`) and column-major model matrix (`64 B`) |
| `MaterialSync` | `32 B / 4 B` | Object ID, linear RGBA, roughness, metallic, flags (`bit 0` selects non-indexed draw) |
| `InstanceDelta` | `16 B / 4 B` + rows | Object ID, `first`, `count`, `color` flag, then `64 B` transforms or `80 B` transforms + RGBA |
| `MeshSurface` | `16 B / 4 B` | Atlas dimensions (`bit 31` of `atlas_width` selects external asset ID instead of inline RGBA8 pixels) |
| `MeshSync` | `16 B / 4 B` | Mesh object ID, vertex/index counts, and vertex format descriptor |

### Epoch and Frame Ordering

- Every positive `epoch` begins with a complete snapshot covering cameras, transforms, materials, instances, and (for v2) mesh geometry and surface pixels.
- Subsequent frames in the same epoch carry incremental deltas with strictly advancing `frame_id`.
- Corrupted CRC32C checksums, truncated slices, out-of-range instance counts, or mismatched epochs return `0` without mutating live GPU state.

:::tip
Helper functions `word`, `put`, and `crc32c` in `x/scene3d.kd` enforce explicit slice bounds guards (`b.len < 4 || p > b.len - 4` and `n > b.len`), allowing `kuda verify` to prove all bounds obligations statically with zero counterexamples.
:::

## Encoding a `KSCN` Snapshot on the Server

Use `SceneBeginWire` (v1) or `SceneBeginMeshWire` (v2), append sections in order, and seal with `SceneSealWire` to compute `total_bytes` and the CRC32C checksum:

| Function | Role |
| --- | --- |
| `SceneBeginWire(b, id, epoch, objects, cameras, transforms, materials, instances)` | Writes v1 header; returns next offset or `0` on invalid counts |
| `SceneBeginMeshWire(b, id, epoch, objects, cameras, transforms, materials, instances)` | Writes v2 mesh header |
| `ScenePutCamera(b, p, view, projection, flags)` | Appends `CameraSync` (`132 B`) |
| `ScenePutTransform(b, p, obj, columns)` | Appends `TransformSync` (`68 B`) |
| `ScenePutMaterial(b, p, obj, r, g, blue, alpha, roughness, metallic, flags)` | Appends `MaterialSync` (`32 B`) |
| `ScenePutInstances(b, p, obj, first, count, color, rows)` | Appends `InstanceDelta` + transform/color rows |
| `ScenePutMeshDrawCount(b, p, obj, count)` | Sets mesh draw instance count for v2 snapshots |
| `ScenePutMeshSurface(b, p, width, height, w, h, rgba)` | Embeds inline RGBA8 atlas pixels |
| `ScenePutMeshSurfaceAsset(b, p, width, height, w, h, id)` | References an external RGBA8 texture asset by ID (`bit 31` flag) |
| `ScenePutMesh(b, p, obj, vertices, format, indices)` | Appends vertex and `u16` index buffers |
| `SceneSealWire(b, n)` | Writes final packet length and CRC32C over bytes `0..n` with checksum field zeroed |

```kuda
pkg scene_srv

import x.scene3d

func write_camera_header(mut buf: []mut u8, id: u64, epoch: u32, view: []u8, proj: []u8) -> usize {
    var p = scene3d.SceneBeginMeshWire(buf, id, epoch, 1, 1, 1, 1, 1)
    if p == 0 {
        return 0
    }
    p = scene3d.ScenePutCamera(buf, p, view, proj, 0)
    if p == 0 {
        return 0
    }
    return scene3d.SceneSealWire(buf, p)
}
```

### Inline vs External RGBA8 Texture Assets

- For small textures or self-contained snapshots, call `ScenePutMeshSurface` once on the first frame of each epoch.
- For larger textures delivered out-of-band, call `ScenePutMeshSurfaceAsset(b, p, canvasW, canvasH, texW, texH, assetID)`.
- In the wire format, `KGPU v2` opcode `0x35` encodes four `u32` words: texture handle, asset ID, width, and height. A snapshot may reference one asset.
- On the browser host, pass the pixels via `replayWithTextureAsset(frame, asset)`. In Go, call `player.ReplayWithTextureAsset(frame, gfx3d.RGBA8Asset{ID: id, Width: w, Height: h, RGBA: pixels})`. A missing or mismatched asset rejects the snapshot before retiring live GPU resources.

## Decoding to `KGPU v2` on the Client

On the client (`wasm32` or native simulation), call `SceneInit` once, then encode each arriving packet into a `KGPU` command buffer:

| Function | Role |
| --- | --- |
| `SceneInit(mut state)` | Initializes retained scene state inside the caller's `4 KiB` buffer |
| `SceneNextFrame(state) -> u64` | Returns the next monotonic `frame_id` for local animation loops |
| `SceneApplyWire(mut state, packet) -> bool` | Validates header, CRC32C, epoch, and bounds, updating retained state |
| `SceneEncodeFrameV2(mut state, packet, mut out) -> u32` | Decodes v1 packet into `KGPU v2` commands |
| `SceneEncodeMeshFrameV2(mut state, packet, mut out) -> u32` | Decodes v2 mesh packet (profile 1 opaque / profile 2 alpha) into `KGPU v2` commands |
| `SceneShader()` / `SceneMeshShader()` | Returns built-in WGSL shader bytes |
| `SceneDigest()` / `SceneMeshDigest()` | Returns deterministic pipeline/shader digest bytes |

### Mesh Profiles

`KGPU v2` supports two built-in mesh pipeline profiles:

- **Profile 1 (opaque)**: depth writes enabled (`depthWriteEnabled = true`), vertex stride `32 B`, instance stride `64 B` (or `80 B` with per-instance RGBA).
- **Profile 2 (alpha)**: depth writes disabled (`depthWriteEnabled = false`) for translucent passes.

## Interactive Browser Loop (`gpu.js`)

Mount a `<CanvasBoard scene="hero" />` in `.kdm` or a plain `<canvas>` element, load the generated ES module, and feed incoming SSE/WebSocket binary packets into `scene.frame(packet)`:

```js
import { createScene } from "./scene3d_wasm.js";

const canvas = document.querySelector("canvas");
const scene = await createScene({ canvas });

// Submit a binary KSCN snapshot or delta packet fetched over HTTP/WS/SSE.
const snapshot = new Uint8Array(await (await fetch("/snapshot.bin")).arrayBuffer());
await scene.frame(snapshot);

// Close cleanly on teardown.
window.addEventListener("pagehide", () => scene.close(), { once: true });
```

:::warning
Always await `scene.frame(packet)` before submitting the next packet. On GPU device loss, call `scene.close()`, recreate the scene on a working device, and send a fresh full snapshot (including its texture asset pixels if used).
:::

## Verifying `x.scene3d`

Run the compiler verifier on the WASM32 scene example to confirm wire layouts, bounds safety, realtime safety, budgets, and capability attenuation:

```sh
kuda verify --json examples/scene3d_wasm/main.kd
```

All `@wire` struct sizes (`DrawCmdHeader`, `SceneSyncHeader`, `CameraSync`, `TransformSync`, `MaterialSync`, `InstanceDelta`, `MeshSurface`, `MeshSync`) are statically proven exact with Lean-exportable `decide` theorems, and all `word`/`put`/`crc32c` slice accesses are statically proven in bounds with zero counterexamples.
