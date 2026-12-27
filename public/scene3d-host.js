// Loaded only on /scene3d. Drives pure-Kuda client.wasm (0 imports) -> KGPU v2.
// Falls back smoothly to a lit Canvas2D 3D renderer over the exact same WASM
// geometry and instance buffers when navigator.gpu is unavailable.
import { createGPUPlayer, decodeKGPU } from "/gpu.js";

const canvas = document.getElementById("scene-canvas");
const hudRenderer = document.getElementById("hud-renderer");
const hudFps = document.getElementById("hud-fps");
const hudBytes = document.getElementById("hud-bytes");
const hudInst = document.getElementById("hud-instances");
const hudImports = document.getElementById("hud-imports");

const presetEl = document.getElementById("ctrl-preset");
const speedEl = document.getElementById("ctrl-speed");
const scaleEl = document.getElementById("ctrl-scale");
const finishEl = document.getElementById("ctrl-finish");
const pauseBtn = document.getElementById("ctrl-pause");

let yaw = 0.42;
let pitch = 0.28;
let zoom = 6.0;
let simTime = 0;
let paused = false;
let dragging = false;
let lastX = 0;
let lastY = 0;
let lastTs = performance.now();
let fpsFrames = 0;
let fpsAccum = 0;

function readState() {
  return {
    preset: presetEl ? parseInt(presetEl.value, 10) || 0 : 0,
    speed: speedEl ? parseFloat(speedEl.value) || 1.0 : 1.0,
    scale: scaleEl ? parseFloat(scaleEl.value) || 1.0 : 1.0,
    finish: finishEl ? parseInt(finishEl.value, 10) || 0 : 0,
  };
}

function packSlice(ptr, len) {
  return (BigInt(len >>> 0) << 32n) | BigInt(ptr >>> 0);
}

function copyMesh(ex, obj, vBytes, iBytes, rBytes) {
  const mem = ex.memory;
  // Allocate scratch slices from the exported Kuda arena pointer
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

function shadeColor(base, n, finish) {
  const lx = 0.56, ly = 0.64, lz = 0.52;
  const diff = Math.max(0, n[0] * lx + n[1] * ly + n[2] * lz);
  const hx = 0.30, hy = 0.35, hz = 0.89;
  const ndh = Math.max(0, n[0] * hx + n[1] * hy + n[2] * hz);
  const shininess = finish === 1 ? 10 : finish === 2 ? 48 : 26;
  const specAmt = finish === 1 ? 0.22 : finish === 2 ? 0.95 : 0.68;
  const spec = Math.pow(ndh, shininess) * specAmt;
  const rim = Math.pow(1 - Math.abs(n[2]), 2.6) * (finish === 1 ? 0.16 : 0.34);
  const ambient = 0.18;
  const r = Math.min(255, Math.round((base[0] * (ambient + diff * 0.92) + spec + rim * 0.95) * 255));
  const g = Math.min(255, Math.round((base[1] * (ambient + diff * 0.90) + spec * 0.9 + rim * 0.66) * 255));
  const b = Math.min(255, Math.round((base[2] * (ambient + diff * 0.88) + spec * 0.72 + rim * 0.24) * 255));
  return `rgb(${r},${g},${b})`;
}

function drawCanvas2D(ctx, w, h, ex, finish) {
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.65);
  bg.addColorStop(0, "#111a2e");
  bg.addColorStop(0.55, "#050914");
  bg.addColorStop(1, "#010309");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const fov = Math.min(w, h) * 1.15;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);

  const tris = [];
  const specs = [
    [1, 1920, 120, 80, [0.96, 0.62, 0.08], true],
    [2, 8192, 768, 80, [0.58, 0.68, 0.84], false],
    [3, 768, 48, 5120, [0.96, 0.68, 0.18], true],
  ];

  for (const [obj, vb, ib, rb, fallbackColor, cull] of specs) {
    const mesh = copyMesh(ex, obj, vb, ib, rb);
    const v = mesh.verts;
    const idx = mesh.idx;
    const rows = mesh.rows;
    const instCount = Math.floor(rows.length / 20);
    for (let inst = 0; inst < instCount; inst++) {
      const m = rows.subarray(inst * 20, inst * 20 + 16);
      const col = [rows[inst * 20 + 16] || fallbackColor[0], rows[inst * 20 + 17] || fallbackColor[1], rows[inst * 20 + 18] || fallbackColor[2]];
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
          edge: obj === 1 ? "rgba(251, 191, 36, 0.28)" : null,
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
    ctx.fillStyle = tr.fill;
    ctx.fill();
    if (tr.edge) {
      ctx.strokeStyle = tr.edge;
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }
}

function attachEvents() {
  canvas.addEventListener("pointerdown", (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    yaw += dx * 0.008;
    pitch = Math.max(-1.25, Math.min(1.25, pitch + dy * 0.008));
  });
  canvas.addEventListener("pointerup", () => { dragging = false; });
  canvas.addEventListener("pointercancel", () => { dragging = false; });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    zoom = Math.max(2.8, Math.min(9.5, zoom + e.deltaY * 0.003));
  }, { passive: false });
  if (pauseBtn) {
    pauseBtn.addEventListener("click", () => {
      paused = !paused;
      pauseBtn.textContent = paused ? "Resume" : "Pause";
    });
  }
}

async function boot() {
  if (!canvas) return;
  attachEvents();

  const resp = await fetch("/client.wasm");
  if (!resp.ok) throw new Error(`client.wasm fetch failed: ${resp.status}`);
  const bytes = await resp.arrayBuffer();
  const mod = await WebAssembly.compile(bytes);
  const imports = WebAssembly.Module.imports(mod);
  const inst = await WebAssembly.instantiate(mod, {});
  const ex = inst.exports;

  if (hudImports) hudImports.textContent = String(imports.length);
  if (hudInst) hudInst.textContent = String(ex.scene_instance_count());

  const initSt = readState();
  let frameBytes = ex.scene_init(0, yaw, pitch, zoom, initSt.speed, initSt.scale, initSt.finish, initSt.preset);
  if (hudBytes) hudBytes.textContent = `${frameBytes} B`;

  let gpuPlayer = null;
  let useGPU = false;
  if (navigator.gpu) {
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (adapter) {
        const device = await adapter.requestDevice();
        const gpuCtx = canvas.getContext("webgpu");
        if (gpuCtx) {
          const fmt = navigator.gpu.getPreferredCanvasFormat();
          gpuCtx.configure({ device, format: fmt, alphaMode: "opaque" });
          gpuPlayer = createGPUPlayer(device, gpuCtx, fmt);
          const initFrame = copyFrame(ex, frameBytes);
          const decoded = decodeKGPU(initFrame);
          if (decoded && gpuPlayer) {
            gpuPlayer.replay(initFrame);
            useGPU = true;
          }
        }
      }
    } catch (_) {
      useGPU = false;
    }
  }

  const c2d = useGPU ? null : canvas.getContext("2d");
  if (hudRenderer) hudRenderer.textContent = useGPU ? "WebGPU (KGPU v2)" : "Canvas2D fallback";

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width * dpr));
    const h = Math.max(240, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function tick(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (!paused) simTime += dt;

    resize();
    const st = readState();
    frameBytes = ex.scene_step(simTime, yaw, pitch, zoom, st.speed, st.scale, st.finish, st.preset);
    if (useGPU && gpuPlayer) {
      const raw = copyFrame(ex, frameBytes);
      gpuPlayer.replay(raw);
    } else if (c2d) {
      drawCanvas2D(c2d, canvas.width, canvas.height, ex, st.finish);
    }

    fpsFrames++;
    fpsAccum += dt;
    if (fpsAccum >= 0.4) {
      if (hudFps) hudFps.textContent = String(Math.round(fpsFrames / fpsAccum));
      if (hudBytes) hudBytes.textContent = `${frameBytes} B`;
      fpsFrames = 0;
      fpsAccum = 0;
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

boot().catch((err) => {
  if (hudRenderer) hudRenderer.textContent = "Unavailable";
  console.error(err);
});
