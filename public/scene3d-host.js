// Loaded only on /scene3d. Drives pure-Kuda client.wasm (0 imports) -> KGPU v2.
// Fixes createGPUPlayer({ canvas, onGPUError }) options contract and awaits
// replay cleanly. Falls back smoothly to a lit 3-point Canvas2D 3D renderer over
// the exact same WASM geometry and instance buffers when WebGPU is unavailable.
import { createGPUPlayer, decodeKGPU } from "/gpu.js?v=5";

let canvas = document.getElementById("scene-canvas");
const hudRenderer = document.getElementById("hud-renderer");
const hudFps = document.getElementById("hud-fps");
const hudBytes = document.getElementById("hud-bytes");
const hudInst = document.getElementById("hud-instances");
const hudImports = document.getElementById("hud-imports");
const hudWasmUs = document.getElementById("hud-wasm-us");
const hudTris = document.getElementById("hud-tris");

const presetEl = document.getElementById("ctrl-preset");
const presetPills = Array.from(document.querySelectorAll("[data-scene-preset]"));
const instEl = document.getElementById("ctrl-instances");
const speedEl = document.getElementById("ctrl-speed");
const scaleEl = document.getElementById("ctrl-scale");
const finishEl = document.getElementById("ctrl-finish");
const pulseBtn = document.getElementById("ctrl-pulse");
const wireToggle = document.getElementById("ctrl-wireframe");
const autoOrbitToggle = document.getElementById("ctrl-autoorbit");
const resetBtn = document.getElementById("ctrl-reset");
const pauseBtn = document.getElementById("ctrl-pause");

const DEFAULT_YAW = 0.42;
const DEFAULT_PITCH = 0.28;
const DEFAULT_ZOOM = 6.2;

let preset = presetEl ? parseInt(presetEl.value, 10) || 0 : 0;
let yaw = DEFAULT_YAW;
let pitch = DEFAULT_PITCH;
let zoom = DEFAULT_ZOOM;
let simTime = 0;
let pulse = 0;
let paused = false;
let autoOrbit = true;
let wireframe = false;
let dragging = false;
let lastX = 0;
let lastY = 0;
let lastTs = performance.now();
let fpsFrames = 0;
let fpsAccum = 0;
let wasmUsAccum = 0;
let replaying = false;

// Parallax starfield backdrop for Canvas2D renderer.
const stars = Array.from({ length: 96 }, (_, i) => {
  const s1 = Math.sin(i * 127.1 + 31.7) * 43758.5453;
  const s2 = Math.sin(i * 269.5 + 17.3) * 43758.5453;
  const s3 = Math.sin(i * 419.2 + 7.9) * 43758.5453;
  return {
    x: s1 - Math.floor(s1),
    y: s2 - Math.floor(s2),
    r: 0.55 + (s3 - Math.floor(s3)) * 1.45,
    a: 0.18 + (s3 - Math.floor(s3)) * 0.52,
    depth: 0.35 + (s1 - Math.floor(s1)) * 0.65,
  };
});

function syncPresetPills() {
  for (const btn of presetPills) {
    const val = parseInt(btn.getAttribute("data-scene-preset"), 10) || 0;
    const active = val === preset;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  }
  if (presetEl && String(presetEl.value) !== String(preset)) {
    presetEl.value = String(preset);
  }
}

function readState() {
  if (presetEl) preset = parseInt(presetEl.value, 10) || 0;
  const rawInst = instEl ? parseInt(instEl.value, 10) : (preset === 2 ? 144 : 96);
  const instances = Math.max(32, Math.min(144, Number.isFinite(rawInst) ? rawInst : 96));
  const speed = speedEl ? parseFloat(speedEl.value) || 1.0 : 1.0;
  const scale = scaleEl ? parseFloat(scaleEl.value) || 1.0 : 1.0;
  const finish = finishEl ? parseInt(finishEl.value, 10) || 0 : 0;
  if (wireToggle) wireframe = !!wireToggle.checked;
  if (autoOrbitToggle) autoOrbit = !!autoOrbitToggle.checked;
  return { preset, instances, speed, scale, finish, wireframe, autoOrbit };
}

function packSlice(ptr, len) {
  return (BigInt(len >>> 0) << 32n) | BigInt(ptr >>> 0);
}

function copyMesh(ex, obj, vBytes, iBytes, rBytes) {
  const mem = ex.memory;
  const sp = Number(ex.__kd_arena_sp.value);
  const need = vBytes + iBytes + rBytes + 64;
  if (sp + need > mem.buffer.byteLength) {
    const pages = Math.ceil((sp + need - mem.buffer.byteLength) / 65536);
    mem.grow(pages);
  }
  const vPtr = sp;
  const iPtr = vPtr + vBytes;
  const rPtr = iPtr + iBytes;
  const vn = ex.scene_copy_verts(obj, packSlice(vPtr, vBytes));
  const idxN = ex.scene_copy_idx(obj, packSlice(iPtr, iBytes));
  const rn = ex.scene_copy_instances(obj, packSlice(rPtr, rBytes));
  return {
    verts: new Float32Array(mem.buffer.slice(vPtr, vPtr + vn)),
    idx: new Uint16Array(mem.buffer.slice(iPtr, iPtr + idxN)),
    rows: new Float32Array(mem.buffer.slice(rPtr, rPtr + rn)),
  };
}

function copyFrame(ex, len) {
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) out[i] = ex.scene_frame_byte(i);
  return out;
}

function xform(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

function xformNorm(m, nx, ny, nz) {
  const rx = m[0] * nx + m[4] * ny + m[8] * nz;
  const ry = m[1] * nx + m[5] * ny + m[9] * nz;
  const rz = m[2] * nx + m[6] * ny + m[10] * nz;
  const l = Math.hypot(rx, ry, rz) || 1;
  return [rx / l, ry / l, rz / l];
}

function rotCam(p, cy, sy, cp, sp, tz) {
  const x1 = cy * p[0] + sy * p[2];
  const z1 = -sy * p[0] + cy * p[2];
  const y2 = cp * p[1] - sp * z1;
  const z2 = sp * p[1] + cp * z1;
  return [x1, y2, z2 - tz];
}

// 3-point cinematic lighting: warm amber key + cool Andromeda cyan fill + Fresnel rim.
function shadeColor(base, n, finish) {
  // Key light (warm amber-white, upper-right-front)
  const kx = 0.56, ky = 0.64, kz = 0.52;
  const kDiff = Math.max(0, n[0] * kx + n[1] * ky + n[2] * kz);
  // Fill light (cool Andromeda cyan-indigo, lower-left)
  const fx = -0.68, fy = -0.22, fz = 0.70;
  const fDiff = Math.max(0, n[0] * fx + n[1] * fy + n[2] * fz) * 0.42;
  // Blinn-Phong specular from key
  const hx = 0.30, hy = 0.35, hz = 0.89;
  const ndh = Math.max(0, n[0] * hx + n[1] * hy + n[2] * hz);
  const shininess = finish === 1 ? 16 : finish === 2 ? 56 : finish === 3 ? 38 : 30;
  const specAmt = finish === 1 ? 0.42 : finish === 2 ? 1.05 : finish === 3 ? 0.85 : 0.78;
  const spec = Math.pow(ndh, shininess) * specAmt;
  // Fresnel rim glow
  const fresnel = Math.pow(1 - Math.abs(n[2]), 2.4);
  let rimR = 0.96, rimG = 0.66, rimB = 0.22, rimStr = 0.38;
  if (finish === 1) { rimR = 0.72; rimG = 0.84; rimB = 0.98; rimStr = 0.28; }
  else if (finish === 2) { rimR = 0.14; rimG = 0.95; rimB = 1.0; rimStr = 0.62; }
  else if (finish === 3) { rimR = 0.78; rimG = 0.42; rimB = 1.0; rimStr = 0.52; }
  const rim = fresnel * rimStr;

  const ambient = finish === 2 ? 0.12 : 0.17;
  const r = Math.min(255, Math.round((base[0] * (ambient + kDiff * 0.98 + fDiff * 0.46) + spec * 1.02 + rim * rimR) * 255));
  const g = Math.min(255, Math.round((base[1] * (ambient + kDiff * 0.92 + fDiff * 0.78) + spec * 0.94 + rim * rimG) * 255));
  const b = Math.min(255, Math.round((base[2] * (ambient + kDiff * 0.82 + fDiff * 1.08) + spec * 0.82 + rim * rimB) * 255));
  return `rgb(${r},${g},${b})`;
}

function drawCanvas2D(ctx, w, h, ex, finish, wire) {
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.44, 18, w * 0.5, h * 0.5, Math.max(w, h) * 0.7);
  if (finish === 2) {
    bg.addColorStop(0, "#150e2b");
    bg.addColorStop(0.55, "#060814");
    bg.addColorStop(1, "#010208");
  } else if (finish === 3) {
    bg.addColorStop(0, "#122136");
    bg.addColorStop(0.55, "#080d1d");
    bg.addColorStop(1, "#02040a");
  } else {
    bg.addColorStop(0, "#131c33");
    bg.addColorStop(0.55, "#060a16");
    bg.addColorStop(1, "#010309");
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle parallax starfield backdrop.
  for (let i = 0; i < stars.length; i++) {
    const st = stars[i];
    const sx = ((st.x + yaw * 0.04 * st.depth) % 1 + 1) % 1 * w;
    const sy = ((st.y - pitch * 0.04 * st.depth) % 1 + 1) % 1 * h;
    const tw = st.a * (0.7 + 0.3 * Math.sin(simTime * 1.8 + i));
    ctx.fillStyle = `rgba(214,228,255,${tw.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const fov = Math.min(w, h) * 1.12;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);

  const tris = [];
  const specs = [
    [1, ex.scene_active_verts_len ? ex.scene_active_verts_len(1) : 1920, ex.scene_active_idx_len ? ex.scene_active_idx_len(1) : 120, 80, [0.97, 0.64, 0.06], true],
    [2, ex.scene_active_verts_len ? ex.scene_active_verts_len(2) : 12288, ex.scene_active_idx_len ? ex.scene_active_idx_len(2) : 1152, 80, [0.62, 0.72, 0.86], false],
    [3, ex.scene_active_verts_len ? ex.scene_active_verts_len(3) : 1152, ex.scene_active_idx_len ? ex.scene_active_idx_len(3) : 72, 144 * 80, [0.97, 0.68, 0.16], true],
  ];

  for (const [obj, vb, ib, rb, fallbackColor, cull] of specs) {
    const mesh = copyMesh(ex, obj, vb, ib, rb);
    const v = mesh.verts;
    const idx = mesh.idx;
    const rows = mesh.rows;
    const instCount = Math.floor(rows.length / 20);
    for (let inst = 0; inst < instCount; inst++) {
      const m = rows.subarray(inst * 20, inst * 20 + 16);
      const col = [
        rows[inst * 20 + 16] || fallbackColor[0],
        rows[inst * 20 + 17] || fallbackColor[1],
        rows[inst * 20 + 18] || fallbackColor[2],
      ];
      for (let t = 0; t < idx.length; t += 3) {
        const i0 = idx[t] * 8, i1 = idx[t + 1] * 8, i2 = idx[t + 2] * 8;
        const p0 = rotCam(xform(m, v[i0], v[i0 + 1], v[i0 + 2]), cy, sy, cp, sp, zoom);
        const p1 = rotCam(xform(m, v[i1], v[i1 + 1], v[i1 + 2]), cy, sy, cp, sp, zoom);
        const p2 = rotCam(xform(m, v[i2], v[i2 + 1], v[i2 + 2]), cy, sy, cp, sp, zoom);
        if (p0[2] >= -0.2 || p1[2] >= -0.2 || p2[2] >= -0.2) continue;
        const nWorld = xformNorm(m, v[i0 + 3], v[i0 + 4], v[i0 + 5]);
        const n = rotCam(nWorld, cy, sy, cp, sp, 0);
        if (cull && n[2] < -0.15) continue;
        const depth = (p0[2] + p1[2] + p2[2]) / 3;
        const sx0 = w * 0.5 + (p0[0] / -p0[2]) * fov;
        const sy0 = h * 0.46 - (p0[1] / -p0[2]) * fov;
        const sx1 = w * 0.5 + (p1[0] / -p1[2]) * fov;
        const sy1 = h * 0.46 - (p1[1] / -p1[2]) * fov;
        const sx2 = w * 0.5 + (p2[0] / -p2[2]) * fov;
        const sy2 = h * 0.46 - (p2[1] / -p2[2]) * fov;
        const nl = n[2] < 0 ? [-n[0], -n[1], -n[2]] : n;
        tris.push({
          depth,
          sx0, sy0, sx1, sy1, sx2, sy2,
          fill: shadeColor(col, nl, finish),
          edge: wire
            ? (finish === 2 ? "rgba(56, 232, 255, 0.72)" : "rgba(251, 191, 36, 0.72)")
            : (obj === 1 ? "rgba(251, 191, 36, 0.22)" : null),
        });
      }
    }
  }

  tris.sort((a, b) => a.depth - b.depth);
  for (let i = 0; i < tris.length; i++) {
    const tr = tris[i];
    ctx.beginPath();
    ctx.moveTo(tr.sx0, tr.sy0);
    ctx.lineTo(tr.sx1, tr.sy1);
    ctx.lineTo(tr.sx2, tr.sy2);
    ctx.closePath();
    if (!wire) {
      ctx.fillStyle = tr.fill;
      ctx.fill();
    }
    if (tr.edge) {
      ctx.strokeStyle = tr.edge;
      ctx.lineWidth = wire ? 1.0 : 0.75;
      ctx.stroke();
    }
  }
}

function attachCanvasListeners(target) {
  target.addEventListener("pointerdown", (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    target.setPointerCapture(e.pointerId);
  });
  target.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    yaw += dx * 0.008;
    pitch = Math.max(-1.25, Math.min(1.25, pitch + dy * 0.008));
  });
  target.addEventListener("pointerup", () => { dragging = false; });
  target.addEventListener("pointercancel", () => { dragging = false; });
  target.addEventListener("wheel", (e) => {
    e.preventDefault();
    zoom = Math.max(2.6, Math.min(10.5, zoom + e.deltaY * 0.003));
  }, { passive: false });
}

function attachEvents() {
  attachCanvasListeners(canvas);

  for (const btn of presetPills) {
    btn.addEventListener("click", () => {
      preset = parseInt(btn.getAttribute("data-scene-preset"), 10) || 0;
      if (presetEl) presetEl.value = String(preset);
      if (instEl && preset === 2) instEl.value = "144";
      syncPresetPills();
    });
  }
  if (presetEl) {
    presetEl.addEventListener("change", () => {
      preset = parseInt(presetEl.value, 10) || 0;
      syncPresetPills();
    });
  }
  if (pulseBtn) {
    pulseBtn.addEventListener("click", () => { pulse = 1.0; });
  }
  if (wireToggle) {
    wireToggle.addEventListener("change", () => { wireframe = !!wireToggle.checked; });
  }
  if (autoOrbitToggle) {
    autoOrbitToggle.addEventListener("change", () => { autoOrbit = !!autoOrbitToggle.checked; });
  }
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      yaw = DEFAULT_YAW;
      pitch = DEFAULT_PITCH;
      zoom = DEFAULT_ZOOM;
    });
  }
  if (pauseBtn) {
    pauseBtn.addEventListener("click", () => {
      paused = !paused;
      pauseBtn.textContent = paused ? "Resume" : "Pause";
    });
  }
  syncPresetPills();
}

const LIT_WGSL = `
struct U {
  view: mat4x4f,
  proj: mat4x4f,
  flags: u32,
  model: mat4x4f,
  color: vec4f,
  rough: f32,
  metal: f32,
  mode: u32,
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var tex: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;

struct V {
  @builtin(position) p: vec4f,
  @location(0) c: vec4f,
  @location(1) uv: vec2f,
  @location(2) nrm: vec3f,
  @location(3) roughMetalMode: vec3f,
};
struct P {
  @location(0) p: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
};
struct M {
  @location(3) a: vec4f,
  @location(4) b: vec4f,
  @location(5) c: vec4f,
  @location(6) d: vec4f,
};

fn buildVert(v: P, m: M, tint: vec4f) -> V {
  let instMat = mat4x4f(m.a, m.b, m.c, m.d);
  let mv = u.view * u.model * instMat;
  var q = u.proj * mv * vec4f(v.p, 1.0);
  if (u.flags == 1u) { q.y = -q.y; }
  let nMat = mat3x3f(mv[0].xyz, mv[1].xyz, mv[2].xyz);
  let vn = normalize(nMat * v.normal);
  let col = select(tint * u.color, tint, tint.r + tint.g + tint.b > 0.01 && u.color.r == 1.0 && u.color.g == 1.0 && u.color.b == 1.0);
  return V(q, col, v.uv, vn, vec3f(u.rough, u.metal, f32(u.mode)));
}

@vertex fn vs64(v: P, m: M) -> V { return buildVert(v, m, vec4f(1.0)); }
@vertex fn vs80(v: P, m: M, @location(7) color: vec4f) -> V { return buildVert(v, m, color); }

@fragment fn fs(v: V, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  let sample = textureSample(tex, samp, v.uv);
  let base = v.c.rgb * sample.rgb;
  let n = normalize(select(-v.nrm, v.nrm, ff));
  let rough = clamp(v.roughMetalMode.x, 0.08, 0.95);
  let metal = clamp(v.roughMetalMode.y, 0.0, 1.0);
  let wire = v.roughMetalMode.z > 0.5;

  // 3-point cinematic lighting: warm amber key + cool Andromeda cyan fill + Fresnel rim.
  let kDir = normalize(vec3f(0.56, 0.64, 0.52));
  let kDiff = max(dot(n, kDir), 0.0);
  let fDir = normalize(vec3f(-0.68, -0.22, 0.70));
  let fDiff = max(dot(n, fDir), 0.0) * 0.48;
  let hDir = normalize(kDir + vec3f(0.0, 0.0, 1.0));
  let ndh = max(dot(n, hDir), 0.0);
  let shininess = mix(64.0, 14.0, rough);
  let spec = pow(ndh, shininess) * mix(0.35, 1.15, metal);
  let fresnel = pow(1.0 - abs(n.z), 2.3);
  let rimCol = mix(vec3f(0.96, 0.66, 0.22), vec3f(0.22, 0.92, 1.0), smoothstep(0.18, 0.14, rough));
  let ambient = 0.22;

  var rgb = base * (ambient + kDiff * vec3f(1.02, 0.95, 0.84) + fDiff * vec3f(0.46, 0.78, 1.08))
    + spec * mix(vec3f(1.0), base + vec3f(0.35), metal * 0.6)
    + fresnel * rimCol * mix(0.30, 0.68, metal);

  if (wire) {
    let edge = max(step(v.uv.x, 0.06), max(step(0.94, v.uv.x), max(step(v.uv.y, 0.06), step(0.94, v.uv.y))));
    rgb = mix(rgb * 0.18, rimCol * 1.15, edge);
  }
  return vec4f(clamp(rgb, vec3f(0.0), vec3f(1.0)), v.c.a * sample.a);
}
`;

function makeGpuPipelines(device) {
  let cachedModule = null;
  const make = (id) => (_dev, _shader, format) => {
    if (!cachedModule) {
      cachedModule = device.createShaderModule({ code: LIT_WGSL });
    }
    const stride = id & 255;
    const profile = id >>> 8;
    const layout = device.createPipelineLayout({
      bindGroupLayouts: [
        device.createBindGroupLayout({
          entries: [
            { binding: 0, visibility: 3, buffer: { type: "uniform", hasDynamicOffset: true, minBindingSize: 240 } },
            { binding: 1, visibility: 2, texture: {} },
            { binding: 2, visibility: 2, sampler: {} },
          ],
        }),
      ],
    });
    const buffers = [
      {
        arrayStride: 32,
        stepMode: "vertex",
        attributes: [
          { shaderLocation: 0, offset: 0, format: "float32x3" },
          { shaderLocation: 1, offset: 12, format: "float32x3" },
          { shaderLocation: 2, offset: 24, format: "float32x2" },
        ],
      },
      {
        arrayStride: stride,
        stepMode: "instance",
        attributes: Array.from({ length: stride / 16 }, (_, i) => ({
          shaderLocation: i + 3,
          offset: i * 16,
          format: "float32x4",
        })),
      },
    ];
    const target = { format };
    if (profile === 2) {
      target.blend = {
        color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha" },
        alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha" },
      };
    }
    return {
      layout,
      vertex: { module: cachedModule, entryPoint: "vs" + stride, buffers },
      fragment: { module: cachedModule, entryPoint: "fs", targets: [target] },
      depthStencil: { format: "depth24plus", depthCompare: "less", depthWriteEnabled: profile === 1 },
    };
  };
  return {
    320: make(320),
    336: make(336),
    576: make(576),
    592: make(592),
  };
}

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error("WebGPU init timeout")), ms)),
  ]);
}

function replaceCanvasFor2D() {
  const fresh = canvas.cloneNode(false);
  canvas.replaceWith(fresh);
  canvas = fresh;
  attachCanvasListeners(canvas);
  return canvas.getContext("2d");
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const w = Math.min(1920, Math.max(320, Math.round(rect.width * dpr)));
  const h = Math.min(1200, Math.max(240, Math.round(rect.height * dpr)));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return [w, h];
}

async function boot() {
  if (!canvas) return;
  attachEvents();

  const resp = await fetch("/client.wasm?v=5");
  if (!resp.ok) throw new Error(`client.wasm fetch failed: ${resp.status}`);
  const bytes = await resp.arrayBuffer();
  const mod = await WebAssembly.compile(bytes);
  const imports = WebAssembly.Module.imports(mod);
  const inst = await WebAssembly.instantiate(mod, {});
  const ex = inst.exports;
  if (ex.memory && ex.memory.buffer.byteLength < 1048576) {
    ex.memory.grow(Math.ceil((1048576 - ex.memory.buffer.byteLength) / 65536));
  }

  if (hudImports) hudImports.textContent = String(imports.length);

  // Measure & sync surface BEFORE scene_init so depth24plus matches canvas exactly.
  const [initW, initH] = resizeCanvas();
  if (ex.scene_set_surface) ex.scene_set_surface(initW, initH);

  const initSt = readState();
  if (ex.scene_set_params) {
    ex.scene_set_params(initSt.instances, pulse, initSt.wireframe ? 1 : 0);
  }
  let frameBytes = ex.scene_init(0, yaw, pitch, zoom, initSt.speed, initSt.scale, initSt.finish, initSt.preset);
  if (hudBytes) hudBytes.textContent = `${frameBytes} B`;
  if (hudInst) hudInst.textContent = String(ex.scene_instance_count());
  if (hudTris && ex.scene_tri_count) hudTris.textContent = String(ex.scene_tri_count());

  let gpuPlayer = null;
  let useGPU = false;
  let c2d = null;
  let gpuLost = false;

  function fallbackToCanvas2D(err) {
    if (gpuLost) return;
    gpuLost = true;
    useGPU = false;
    try { gpuPlayer?.close?.(); } catch (_) {}
    gpuPlayer = null;
    if (err) console.warn("Scene3D falling back to Canvas2D:", err);
    c2d = replaceCanvasFor2D();
    resizeCanvas();
    if (hudRenderer) hudRenderer.textContent = "Canvas2D fallback";
  }

  if (navigator.gpu) {
    let attemptedWebGPU = false;
    try {
      const adapter = await withTimeout(navigator.gpu.requestAdapter(), 3000);
      if (adapter) {
        const device = await withTimeout(adapter.requestDevice(), 3000);
        attemptedWebGPU = true;
        const gpuCtx = canvas.getContext("webgpu");
        if (gpuCtx) {
          const fmt = navigator.gpu.getPreferredCanvasFormat();
          gpuCtx.configure({ device, format: fmt, alphaMode: "opaque" });
          gpuPlayer = createGPUPlayer({
            gpuDevice: device,
            gpuContext: gpuCtx,
            gpuFormat: fmt,
            gpuPipelines: makeGpuPipelines(device),
            onGPUError: (err) => fallbackToCanvas2D(err),
          });
          const initFrame = copyFrame(ex, frameBytes);
          const decoded = decodeKGPU(initFrame);
          if (decoded && gpuPlayer && !gpuLost) {
            const res = await gpuPlayer.replay(initFrame);
            if (!gpuLost && res >= 0) {
              useGPU = true;
            }
          }
        }
      }
    } catch (err) {
      if (attemptedWebGPU) {
        fallbackToCanvas2D(err);
      } else {
        useGPU = false;
      }
    }
  }

  if (!useGPU && !c2d) {
    c2d = gpuLost ? replaceCanvasFor2D() : canvas.getContext("2d");
    if (!c2d) c2d = replaceCanvasFor2D();
  }
  if (hudRenderer) hudRenderer.textContent = useGPU ? "WebGPU (KGPU v2)" : "Canvas2D fallback";

  function tick(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (!paused) {
      simTime += dt;
      if (autoOrbit && !dragging) {
        yaw += dt * 0.14;
      }
    }
    if (pulse > 0) {
      pulse = Math.max(0, pulse - dt * 1.15);
    }

    const [cw, ch] = resizeCanvas();
    if (ex.scene_set_surface) ex.scene_set_surface(cw, ch);
    const st = readState();
    if (ex.scene_set_params) {
      ex.scene_set_params(st.instances, pulse, st.wireframe ? 1 : 0);
    }
    const t0 = performance.now();
    frameBytes = ex.scene_step(simTime, yaw, pitch, zoom, st.speed, st.scale, st.finish, st.preset);
    wasmUsAccum += (performance.now() - t0) * 1000;

    if (useGPU && gpuPlayer && !replaying) {
      const raw = copyFrame(ex, frameBytes);
      replaying = true;
      Promise.resolve(gpuPlayer.replay(raw))
        .then((res) => {
          if (typeof res === "number" && res < 0) {
            fallbackToCanvas2D(new Error(`KGPU replay returned ${res}`));
          }
        })
        .catch((err) => fallbackToCanvas2D(err))
        .finally(() => { replaying = false; });
    } else if (c2d) {
      drawCanvas2D(c2d, canvas.width, canvas.height, ex, st.finish, st.wireframe);
    }

    fpsFrames++;
    fpsAccum += dt;
    if (fpsAccum >= 0.4) {
      if (hudFps) hudFps.textContent = String(Math.round(fpsFrames / fpsAccum));
      if (hudBytes) hudBytes.textContent = `${frameBytes} B`;
      if (hudInst) hudInst.textContent = String(ex.scene_instance_count());
      if (hudTris && ex.scene_tri_count) hudTris.textContent = String(ex.scene_tri_count());
      if (hudWasmUs) {
        const avgUs = wasmUsAccum / fpsFrames;
        hudWasmUs.textContent = avgUs >= 1000 ? `${(avgUs / 1000).toFixed(2)} ms` : `${Math.round(avgUs)} us`;
      }
      fpsFrames = 0;
      fpsAccum = 0;
      wasmUsAccum = 0;
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

boot().catch((err) => {
  if (hudRenderer) hudRenderer.textContent = "Unavailable";
  console.error(err);
});
