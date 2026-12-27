# Extended Application Modules (`x.*`)

[[toc]]

Alongside `std.*`, Kuda embeds 7 application and incubator modules under `x/*.kd` covering web protocols, 3D WebGPU framing, media codecs, deterministic netplay, text layout, slides, and TurboQuant quantization.

| Module | Import | Source lines | Exported symbols | Purpose |
| --- | --- | ---: | ---: | --- |
| `x/media.kd` | `import x.media` | 198 | 14 | Bit reader, Golomb-Rice decoding, IMA-ADPCM audio codec, 4x4 SAD, YUV-to-RGB conversion, and audio ring indices. |
| `x/netplay.kd` | `import x.netplay` | 69 | 15 | Deterministic rollback netcode frames, StepRng, FNV-64a hashing, and world-step checksums. |
| `x/scene3d.kd` | `import x.scene3d` | 995 | 60 | Freestanding 3D scene state, `@wire` `SceneSyncHeader` and mesh sync packets, `KGPU v2` WebGPU frame encoding, and shader digests. |
| `x/slides.kd` | `import x.slides` | 276 | 22 | Presentation timeline, cue calculation, and transition timing helpers. |
| `x/textlayout.kd` | `import x.textlayout` | 3319 | 103 | Typography metrics, line breaking, glyph shaping, and paragraph layout structures. |
| `x/turboquant.kd` | `import x.turboquant` | 186 | 10 | FWHT transforms, 2/3/4-bit quantization packing/unpacking, QJL sign dot products, and ADC LUT scoring. |
| `x/web.kd` | `import x.web` | 1011 | 71 | Zero-alloc HTTP/1.1 parser/builder, WebSocket framing, SSE encoding, HMAC sessions/CSRF/flash, weak ETag, scoped CSS, and 24-byte GSXM shared `$`-signals. |

:::note
Every exported symbol begins with an uppercase letter (pure Go capitalization visibility). All embedded modules ship offline inside the `kuda` compiler binary with zero external dependencies.
:::

## Quick Example

```kuda
pkg web_demo

import x.web

func BuildOk(mut out: []mut u8) -> usize {
    return web.Response(out, 200, web.Mime(b"index.html"), b"<h1>Hello from Kuda</h1>")
}

func SafeLink(href: []u8) -> bool {
    return web.SafeHref(href)
}
```

## `x.media` (`x/media.kd`)

Bit reader, Golomb-Rice decoding, IMA-ADPCM audio codec, 4x4 SAD, YUV-to-RGB conversion, and audio ring indices.

### `x.media` types and constants

```kuda no_check
struct BitReaderState
struct ImaAdpcmState
struct AudioRingIdx
```

### `x.media` functions (11)

```kuda no_check
func BitReaderNew(byte_len: usize) -> BitReaderState
func ReadBit(data: []u8, mut st: BitReaderState) -> i32
func ReadBits(data: []u8, start_bit: usize, n: usize) -> u32
func ReadUe(data: []u8, start_bit: usize) -> u32
func ReadRice(data: []u8, start_bit: usize, k: usize) -> u32
func AdpcmEncodeSample(sample: i32, st: ImaAdpcmState) -> u8
func AdpcmDecodeSample(nib: u8, st: ImaAdpcmState) -> i32
func Sad4x4(a: []u8, stride_a: usize, b: []u8, stride_b: usize) -> u32
func YuvToRgbPixel(y: u8, u: u8, v: u8) -> u32
func AudioRingAvail(r: AudioRingIdx) -> u64
func AudioRingNextSlot(pos: u64, mask: u64) -> usize
```

## `x.netplay` (`x/netplay.kd`)

Deterministic rollback netcode frames, StepRng, FNV-64a hashing, and world-step checksums.

### `x.netplay` types and constants

```kuda no_check
const NETPLAY_MAGIC: u16 = 0x4b44
const NETPLAY_VERSION: u8 = 1
const PKT_INPUT_FRAME: u8 = 1
const PKT_INPUT_ACK: u8 = 2
const PKT_CHECKSUM_SYNC: u8 = 3
const PKT_ROLLBACK_REQ: u8 = 4
const FNV64_OFFSET: u64 = 14695981039346656037
const FNV64_PRIME: u64 = 1099511628211
struct InputFrame
struct StepRng
struct RollbackSlot
```

### `x.netplay` functions (4)

```kuda no_check
func StepRngNext(state: u64) -> u64
func Fnv64aStep(hash: u64, b: u8) -> u64
func InputFrameValid(f: InputFrame) -> bool
func RollbackStepWorld(state_hash: u64, frame: u32, ax: i16, ay: i16, buttons: u16) -> u64
```

## `x.scene3d` (`x/scene3d.kd`)

Freestanding 3D scene state, `@wire` `SceneSyncHeader` and mesh sync packets, `KGPU v2` WebGPU frame encoding, and shader digests.

### `x.scene3d` types and constants

```kuda no_check
enum RenderPass : u8
struct DrawCmdHeader
struct Aabb
struct SceneSyncHeader
struct CameraSync
struct TransformSync
struct MaterialSync
struct InstanceDelta
const SceneMaxPacketBytes: usize = 1048576
const MeshOpaque: u32 = 0
const MeshAlpha: u32 = 1
const MeshIndexUint16: u32 = 0
const MeshIndexUint32: u32 = 1
struct MeshSurface
struct MeshSync
```

### `x.scene3d` functions (45)

```kuda no_check
func RenderPassWritesDepth(pass: RenderPass) -> bool
func TransformPoint(m: mat4f, p: vec4f) -> vec4f
func AabbOverlaps(a: Aabb, b: Aabb) -> bool
func SceneMaxInstanceRows(color: u32) -> u32
func SceneBeginWire(mut b: []mut u8, id: u64, epoch: u32, objects: u32, cameras: u32, transforms: u32, materials: u32, instances: u32) -> usize
func ScenePutCamera(mut b: []mut u8, p: usize, view: []u8, projection: []u8, flags: u32) -> usize
func ScenePutTransform(mut b: []mut u8, p: usize, obj: u32, columns: []u8) -> usize
func ScenePutMaterial(mut b: []mut u8, p: usize, obj: u32, r: f32, g: f32, blue: f32, alpha: f32, roughness: f32, metallic: f32, flags: u32) -> usize
func ScenePutInstances(mut b: []mut u8, p: usize, obj: u32, first: u32, count: u32, color: u32, rows: []u8) -> usize
func SceneSealWire(mut b: []mut u8, n: usize) -> usize
func GpuBeginFrameV2(mut b: []mut u8, commands: usize, id: u64, epoch: u32, flags: u32, digest: []u8) -> bool
func GpuBulk(mut b: []mut u8, data: []u8) -> u32
func GpuResBuffer(mut b: []mut u8, handle: u32, size: u32, usage: u32)
func GpuResShader(mut b: []mut u8, handle: u32, artifact: u32, source: []u8)
func GpuResPipeline(mut b: []mut u8, handle: u32, shader: u32, descriptor: u32)
func GpuResBindGroup(mut b: []mut u8, handle: u32, pipeline: u32, group: u32, count: u32, entries: u32)
func GpuResTextureView(mut b: []mut u8, handle: u32, texture: u32, format: u32)
func GpuResTexture(mut b: []mut u8, handle: u32, width: u32, height: u32, format: u32, usage: u32)
func GpuResSampler(mut b: []mut u8, handle: u32, filter: u32, address: u32)
func GpuResSurfaceView(mut b: []mut u8, handle: u32)
func GpuOpWriteBuffer(mut b: []mut u8, handle: u32, offset: u32, data: []u8)
func GpuOpWriteTexture(mut b: []mut u8, handle: u32, width: u32, height: u32, pitch: u32, data: []u8)
func GpuOpBeginRenderPass(mut b: []mut u8, pass_id: u32, count: u32, colors: u32, depth: u32, samples: u32)
func GpuOpSetPipeline(mut b: []mut u8, handle: u32)
func GpuOpSetBindGroup(mut b: []mut u8, group: u32, handle: u32, count: u32, offsets: u32)
func GpuOpSetVertexBuffer(mut b: []mut u8, slot: u32, handle: u32, offset: u32, size: u32)
func GpuOpSetIndexBuffer(mut b: []mut u8, handle: u32, format: u32, offset: u32, size: u32)
func GpuOpDraw(mut b: []mut u8, vertices: u32, instances: u32, first: u32, first_instance: u32)
func GpuOpDrawIndexed(mut b: []mut u8, indices: u32, instances: u32, first: u32, base: i32, first_instance: u32)
func GpuOpEndPass(mut b: []mut u8)
func GpuOpSubmit(mut b: []mut u8) -> u32
func SceneInit(mut state: []mut u8) -> bool
func SceneNextFrame(state: []u8) -> u64
func SceneApplyWire(mut state: []mut u8, packet: []u8) -> bool
func SceneShader() -> []u8
func SceneDigest() -> []u8
func SceneEncodeFrameV2(mut state: []mut u8, packet: []u8, mut b: []mut u8) -> u32
func SceneBeginMeshWire(mut b: []mut u8, id: u64, epoch: u32, objects: u32, cameras: u32, transforms: u32, materials: u32, instances: u32) -> usize
func ScenePutMeshDrawCount(mut b: []mut u8, p: usize, obj: u32, count: u32) -> usize
func ScenePutMeshSurface(mut b: []mut u8, p: usize, width: u32, height: u32, w: u32, h: u32, rgba: []u8) -> usize
func ScenePutMeshSurfaceAsset(mut b: []mut u8, p: usize, width: u32, height: u32, w: u32, h: u32, id: u32) -> usize
func ScenePutMesh(mut b: []mut u8, p: usize, obj: u32, vertices: []u8, format: u32, indices: []u8) -> usize
func SceneMeshShader() -> []u8
func SceneMeshDigest() -> []u8
func SceneEncodeMeshFrameV2(mut state: []mut u8, packet: []u8, mut b: []mut u8) -> u32
```

## `x.slides` (`x/slides.kd`)

Presentation timeline, cue calculation, and transition timing helpers.

### `x.slides` functions (22)

```kuda no_check
func Clamp01(x: f64) -> f64
func FrameToMs(frame: i64, fps: i64) -> i64
func MsToFrame(ms: i64, fps: i64) -> i64
func BeatToMs(beat: f64, bpm: f64) -> i64
func MsToBeat(ms: i64, bpm: f64) -> f64
func CueProgress(elapsed_ms: i64, delay_ms: i64, duration_ms: i64) -> f64
func EaseLinear(t: f64) -> f64
func EaseInCubic(t: f64) -> f64
func EaseOutCubic(t: f64) -> f64
func EaseInOutCubic(t: f64) -> f64
func EaseCubicBezier(t: f64, x1: f64, y1: f64, x2: f64, y2: f64) -> f64
func EaseSteps(t: f64, steps: i64) -> f64
func SpringDamped(t: f64, stiffness: f64, damping: f64) -> f64
func BeatPulse(beat_phase: f64) -> f64
func TransitionWeight(kind: i64, progress: f64) -> f64
func KineticOpacity(preset: i64, p: f64) -> f64
func KineticOffsetY(preset: i64, p: f64) -> f64
func KineticScale(preset: i64, p: f64) -> f64
func KineticBlur(preset: i64, p: f64) -> f64
func MixPcm16Clamped(a: i32, b: i32) -> i32
func SynthAudioCueSample(cue_kind: i64, sample_idx: i64, sample_rate: i64) -> i32
func FillAudioCueBuf(cue_kind: i64, sample_rate: i64, mut out: []mut i16)
```

## `x.textlayout` (`x/textlayout.kd`)

Typography metrics, line breaking, glyph shaping, and paragraph layout structures.

### `x.textlayout` types and constants

```kuda no_check
const TL_OK: i32 = 0
const TL_ERR_TRUNCATED: i32 = 1
const TL_ERR_TTC: i32 = 2
const TL_ERR_TABLE_DIR: i32 = 3
const TL_ERR_TABLE_OOB: i32 = 4
const TL_ERR_MISSING_TABLE: i32 = 5
const TL_ERR_INVALID_METRICS: i32 = 6
const TL_ERR_NO_CMAP: i32 = 7
const TL_ERR_INVALID_UTF8: i32 = 8
const TL_ERR_INVALID_GLYPH: i32 = 9
const TL_ERR_BUFFER_FULL: i32 = 10
const TL_ERR_INVALID_ARG: i32 = 11
const TL_ERR_ATLAS_FULL: i32 = 12
const TL_ERR_INVALID_OUTLINE: i32 = 13
const TL_ERR_INVALID_RANGE: i32 = 14
const WS_NORMAL: i32 = 0
const WS_NOWRAP: i32 = 1
const WS_PRE: i32 = 2
const WS_PRE_WRAP: i32 = 3
const WS_PRE_LINE: i32 = 4
const OVERFLOW_CLIP: i32 = 0
const OVERFLOW_ELLIPSIS: i32 = 1
const DIR_LTR: i32 = 0
const DIR_RTL: i32 = 1
const DIR_TTB: i32 = 2
const TOK_WORD: i32 = 0
const TOK_SPACE: i32 = 1
const TOK_TAB: i32 = 2
const TOK_NEWLINE: i32 = 3
const TOK_SOFT_HYPHEN: i32 = 4
const TOK_BREAK: i32 = 5
const MAX_COMPOSITE_DEPTH: usize = 4
const MAX_COMPOSITE_COMPONENTS: i32 = 64
struct Utf8Rune
struct TableSpan
struct FontFace
struct FontParseResult
struct GlyphMetrics
struct OutlinePoint
struct OutlineContour
struct OutlineExtractResult
struct LigatureMatch
struct OutlineCursor
struct CompFrame
struct ClusterOffset
struct ShapedGlyph
struct ShapeResult
struct LayoutToken
struct PrepareOptions
struct LayoutOptions
struct LineRange
struct LayoutMetrics
struct PrepareResult
struct LayoutResult
struct TokenCursor
struct GlyphKey
struct AtlasRect
struct AtlasEntry
struct AtlasPackResult
struct AtlasLookupResult
struct GlyphAtlas
struct ShelfCursor
struct GlyphBitmapInfo
```

### `x.textlayout` functions (40)

```kuda no_check
func DecodeUtf8(text: []u8, pos: usize) -> Utf8Rune
func IsValidUtf8(text: []u8) -> bool
func CountUtf8Runes(text: []u8) -> usize
func ParseFont(data: []u8) -> FontParseResult
func LookupGlyph(face: &FontFace, data: []u8, cp: u32) -> u16
func GetGlyphMetrics(face: &FontFace, data: []u8, gid: u16) -> GlyphMetrics
func GlyphAdvanceEm(face: &FontFace, data: []u8, gid: u16) -> f64
func LookupKernUnits(face: &FontFace, data: []u8, left_gid: u16, right_gid: u16) -> i16
func LookupKernEm(face: &FontFace, data: []u8, left_gid: u16, right_gid: u16) -> f64
func LookupLigature(face: &FontFace, data: []u8, glyphs: []u16, start: usize) -> LigatureMatch
func GetGlyphDataRange(face: &FontFace, data: []u8, gid: u16) -> TableSpan
func ExtractGlyphOutline(face: &FontFace, data: []u8, gid: u16, scale: f64, flatten_steps: i32, mut pts_out: []mut OutlinePoint, mut contours_out: []mut OutlineContour) -> OutlineExtractResult
func LookupGlyphFallback(primary: &FontFace, primary_data: []u8, fallback: &FontFace, fallback_data: []u8, cp: u32) -> u32
func ShapeText(face: &FontFace, data: []u8, text: []u8, apply_ligatures: bool, apply_kerning: bool, mut out: []mut ShapedGlyph) -> ShapeResult
func ShapeTextFallback(primary: &FontFace, primary_data: []u8, fallback: &FontFace, fallback_data: []u8, text: []u8, apply_ligatures: bool, apply_kerning: bool, mut out: []mut ShapedGlyph) -> ShapeResult
func MeasureTextWidth(face: &FontFace, data: []u8, text: []u8, font_size: f64, apply_kerning: bool) -> f64
func MeasureTextWidthFallback(primary: &FontFace, primary_data: []u8, fallback: &FontFace, fallback_data: []u8, text: []u8, font_size: f64, apply_kerning: bool) -> f64
func IsWhiteSpaceRune(cp: u32) -> bool
func IsLineStartProhibited(cp: u32) -> bool
func IsLineEndProhibited(cp: u32) -> bool
func PrepareTokens(text: []u8, opts: PrepareOptions, mut out: []mut LayoutToken) -> PrepareResult
func MeasureTokensMonospace(text: []u8, advance: f64, white_space: i32, mut tokens: []mut LayoutToken, token_count: usize)
func MeasureTokensFont(face: &FontFace, data: []u8, text: []u8, font_size: f64, white_space: i32, apply_kerning: bool, mut tokens: []mut LayoutToken, token_count: usize)
func MeasureTokensFontFallback(primary: &FontFace, primary_data: []u8, fallback: &FontFace, fallback_data: []u8, text: []u8, font_size: f64, white_space: i32, apply_kerning: bool, mut tokens: []mut LayoutToken, token_count: usize)
func LayoutRanges(text: []u8, tokens: []LayoutToken, token_count: usize, opts: LayoutOptions, mut lines_out: []mut LineRange) -> LayoutResult
func FormatLineText(text: []u8, line: &LineRange, tokens: []LayoutToken, white_space: i32, mut out: []mut u8) -> usize
func AtlasInit(a: &mut GlyphAtlas, width: i32, height: i32, padding: i32, mut entries: []mut AtlasEntry)
func AtlasReset(a: &mut GlyphAtlas, mut entries: []mut AtlasEntry)
func AtlasLen(a: &GlyphAtlas) -> usize
func AtlasOverflowCount(a: &GlyphAtlas) -> u64
func AtlasLookup(a: &GlyphAtlas, entries: []AtlasEntry, key: GlyphKey) -> AtlasLookupResult
func AtlasPack(a: &mut GlyphAtlas, mut entries: []mut AtlasEntry, key: GlyphKey, bitmap_width: i32, bitmap_height: i32) -> AtlasPackResult
func AtlasEvict(a: &mut GlyphAtlas, mut entries: []mut AtlasEntry, key: GlyphKey) -> bool
func Median3(a: f64, b: f64, c: f64) -> f64
func DecodeMSDF(r: f64, g: f64, b: f64) -> f64
func Median3Bytes(r: u8, g: u8, b: u8) -> u8
func DecodeMSDFByte(r: u8, g: u8, b: u8) -> u8
func SignedDistance(encoded: f64, pixel_range: f64) -> f64
func RasterizeSDF(pts: []OutlinePoint, contours: []OutlineContour, width: i32, height: i32, pixel_range: f64, mut pixels_out: []mut u8) -> GlyphBitmapInfo
func RasterizeMSDF(pts: []OutlinePoint, contours: []OutlineContour, width: i32, height: i32, pixel_range: f64, mut pixels_out: []mut u8) -> GlyphBitmapInfo
```

## `x.turboquant` (`x/turboquant.kd`)

FWHT transforms, 2/3/4-bit quantization packing/unpacking, QJL sign dot products, and ADC LUT scoring.

### `x.turboquant` functions (10)

```kuda no_check
func L2NormSqF32(v: []f32) -> f32
func FwhtInplaceF32(mut v: []mut f32)
func Pack2bit(indices: []u8, mut dst: []mut u8) -> usize
func Unpack2bit(packed: []u8, mut dst: []mut u8, dim: usize)
func Pack3bit(indices: []u8, mut dst: []mut u8) -> usize
func Unpack3bit(packed: []u8, mut dst: []mut u8, dim: usize)
func Pack4bit(indices: []u8, mut dst: []mut u8) -> usize
func Unpack4bit(packed: []u8, mut dst: []mut u8, dim: usize)
func QjlSignDotU64(a: []u64, b: []u64) -> i64
func AdcScoreLut4bit(packed: []u8, lut: []f32, dim: usize) -> f32
```

## `x.web` (`x/web.kd`)

Zero-alloc HTTP/1.1 parser/builder, WebSocket framing, SSE encoding, HMAC sessions/CSRF/flash, weak ETag, scoped CSS, and 24-byte GSXM shared `$`-signals.

### `x.web` types and constants

```kuda no_check
enum HttpMethod : u8
enum PatchKind : u8
struct Message
struct Field { name: usize, end: usize, value: usize, stop: usize, next: usize }
struct WsFrame { state: i32, op: u8, used: usize, length: usize }
struct SseCursor
struct PatchCursor
struct Signal { value: i32, version: u32 }
struct SharedSignal { value: i32, version: u32, subscribers: u32, dirty: u32 }
```

### `x.web` functions (62)

```kuda no_check
func PatchMutatesTopology(kind: PatchKind) -> bool
func HttpStatusOk(code: i32) -> bool
func HttpMethodIsSafe(m: HttpMethod) -> bool
func Ends(a: []u8, suffix: []u8) -> bool
func Find(a: []u8, pos: usize, b: u8) -> usize
func Digit(b: u8) -> usize
func Number(src: []u8, base: usize) -> usize
func Format(mut dst: []mut u8, pos: usize, v: usize, base: usize) -> usize
func Method(v: []u8) -> usize
func SafeValue(v: []u8) -> bool
func Next(src: []u8, at: usize) -> Field
func Header(src: []u8, at: usize, key: []u8) -> []u8
func Has(v: []u8, item: []u8) -> bool
func Unchunk(src: []u8, mut out: []mut u8) -> usize
func Chunk(mut out: []mut u8, pos: usize, data: []u8) -> usize
func ParseEOF(src: []u8, headResponse: bool) -> Message
func Parse(src: []u8, headResponse: bool) -> Message
func Query(target: []u8, name: []u8, mut out: []mut u8) -> usize
func Mime(path: []u8) -> []u8
func Request(mut out: []mut u8, verb: []u8, path: []u8, host: []u8, body: []u8) -> usize
func Status(mut out: []mut u8, code: usize) -> usize
func Security(mut out: []mut u8, at: usize) -> usize
func Cookie(mut out: []mut u8, at: usize, value: []u8) -> usize
func Cache(mut out: []mut u8, at: usize, tag: []u8, policy: []u8) -> usize
func Body(mut out: []mut u8, at: usize, mime: []u8, length: usize, chunked: bool, keep: bool) -> usize
func Response(mut out: []mut u8, code: usize, mime: []u8, data: []u8) -> usize
func WsAcceptKey(key: []u8, mut out: []mut u8) -> usize
func WsEncode(mut out: []mut u8, op: u8, data: []u8, mask: []u8) -> usize
func WsDecode(src: []u8, masked: bool, mut out: []mut u8) -> WsFrame
func SignSession(key: []u8, id: []u8, expires: i64, mut out: []mut u8) -> usize
func OpenSession(key: []u8, signed: []u8, now: i64, mut id: []mut u8) -> bool
func SignCsrf(key: []u8, id: []u8, expires: i64, mut out: []mut u8) -> usize
func VerifyCsrf(key: []u8, id: []u8, signed: []u8, now: i64) -> bool
func SseEncode(mut out: []mut u8, id: []u8, event: []u8, retry: i32, data: []u8) -> usize
func LastEventID(req: []u8, headers: usize) -> []u8
func SseNext(s: &mut SseCursor, src: []u8, mut out: []mut u8) -> i32
func GsxmBegin(mut dst: []mut u8, island: []u8, request: u32) -> usize
func GsxmAppend(mut dst: []mut u8, at: usize, kind: u8, path: []u8, tag: []u8, value: []u8, attr: []u8, children: []u32) -> usize
func GsxmText(mut dst: []mut u8, island: []u8, request: u32, path: []u8, value: []u8) -> usize
func GsxmOpen(src: []u8, c: &mut PatchCursor) -> bool
func GsxmField(src: []u8, p: usize) -> []u8
func GsxmNext(src: []u8, c: &mut PatchCursor) -> i32
func GsxmChild(src: []u8, c: &PatchCursor, i: usize) -> u32
func SetSignal(s: &mut Signal, value: i32) -> bool
func Derived(s: &Signal, scale: i32, offset: i32) -> i32
func FormField(body: []u8, name: []u8, mut out: []mut u8) -> usize
func ReturnTarget(path: []u8) -> []u8
func WantsJSON(req: []u8, headers: usize) -> bool
func WeakETag(body: []u8, mut out: []mut u8) -> usize
func IfNoneMatch(value: []u8, tag: []u8) -> bool
func CacheControl(personal: bool, immutable: bool) -> []u8
func NavHeaders(mut out: []mut u8, at: usize, partial: bool, target: []u8) -> usize
func SignFlash(key: []u8, msg: []u8, expires: i64, mut out: []mut u8) -> usize
func OpenFlash(key: []u8, signed: []u8, now: i64, mut out: []mut u8) -> usize
func CssValue(value: []u8) -> bool
func CssRule(mut out: []mut u8, at: usize, scope: []u8, class: []u8, property: []u8, value: []u8) -> usize
func CssToken(mut out: []mut u8, at: usize, scope: []u8, name: []u8, value: []u8) -> usize
func Publish(s: &mut SharedSignal, value: i32) -> u32
func SharedBegin(mut out: []mut u8, id: []u8, s: &SharedSignal) -> usize
func SharedText(mut out: []mut u8, at: usize, s: &mut SharedSignal, bit: u32, path: []u8, value: []u8) -> usize
func Escaped(mut out: []mut u8, at: usize, value: []u8) -> usize
func SafeHref(value: []u8) -> bool
```
