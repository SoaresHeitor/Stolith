/**
 * STOLITH v6.2 Tier 2: Universal Pure-TS Canvas2D 3D Projected Monument Renderer.
 * Guarantees interactive, rotating 3D rendering for ALL 4 monuments on EVERY device
 * with shared critically damped spring kinematics and 30-FPS passive orbit throttle.
 * Strictly obeys 1-Bit Palette Law: #050505 (Void), #FFFFFF (Signal), #FF0000 (Cut Laser).
 */
import type { MonumentGeometryId } from './webglFallback';
import {
  createSpring,
  ORBIT_RAD_PER_SEC,
  PASSIVE_ORBIT_INTERVAL_MS,
  SPRING_EPSILON,
  stepSpring,
  type SpringChannel,
} from './springMath';

export interface Canvas3DController {
  setState: (next: {
    yaw?: number;
    pitch?: number;
    sliceY?: number;
    renderMode?: 0 | 1 | 2;
    geometryId?: MonumentGeometryId;
    autoOrbit?: boolean;
    zoom?: number;
    offsetX?: number;
    offsetY?: number;
    stageMode?: 0 | 1;
  }) => void;
  setPaused: (paused: boolean) => void;
  setScrolling: (scrolling: boolean) => void;
  resize: (width: number, height: number, dpr: number) => void;
  destroy: () => void;
}

type V3 = [number, number, number];
type Edge = [number, number, 0 | 1]; // 1 = critical accent optional
interface Mesh3D {
  v: V3[];
  e: Edge[];
}

function addBox(m: Mesh3D, cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, acc: 0 | 1 = 0): void {
  const b = m.v.length;
  for (const sy of [-1, 1]) for (const sz of [-1, 1]) for (const sx of [-1, 1]) m.v.push([cx + sx * hx, cy + sy * hy, cz + sz * hz]);
  const pairs: [number, number][] = [[0,1],[1,3],[3,2],[2,0],[4,5],[5,7],[7,6],[6,4],[0,4],[1,5],[2,6],[3,7]];
  for (const [a, c] of pairs) m.e.push([b + a, b + c, acc]);
}

function addRing(m: Mesh3D, cx: number, cy: number, cz: number, r: number, segs: number, plane: 0 | 1 | 2, tiltX = 0, acc: 0 | 1 = 0): void {
  const b = m.v.length;
  const ct = Math.cos(tiltX), st = Math.sin(tiltX);
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    let x = Math.cos(a) * r, y = 0, z = Math.sin(a) * r;
    if (plane === 1) { y = z; z = 0; }
    else if (plane === 2) { y = x; x = 0; }
    if (tiltX) { const ny = y * ct - z * st; z = y * st + z * ct; y = ny; }
    m.v.push([cx + x, cy + y, cz + z]);
    m.e.push([b + i, b + ((i + 1) % segs), acc]);
  }
}

function addOct(m: Mesh3D, cx: number, cy: number, cz: number, s: number, acc: 0 | 1 = 0): void {
  const b = m.v.length;
  m.v.push([cx, cy + s, cz], [cx, cy - s, cz], [cx + s, cy, cz], [cx - s, cy, cz], [cx, cy, cz + s], [cx, cy, cz - s]);
  for (const top of [0, 1]) for (const mid of [2, 3, 4, 5]) m.e.push([b + top, b + mid, acc]);
  m.e.push([b + 2, b + 4, acc], [b + 4, b + 3, acc], [b + 3, b + 5, acc], [b + 5, b + 2, acc]);
}

function buildMonument(id: MonumentGeometryId): Mesh3D {
  const m: Mesh3D = { v: [], e: [] };
  if (id === 0) {
    // Demiarch Palace Grand Nave & Dual WGC Monoliths
    addBox(m, 0, -0.84, 0, 1.08, 0.09, 0.88);
    addBox(m, 0, -0.80, 0, 0.24, 0.04, 0.72);
    for (const sx of [-0.86, 0.86]) {
      for (const sz of [-0.52, 0, 0.52]) addBox(m, sx, -0.04, sz, 0.08, 0.72, 0.08);
      addBox(m, sx, 0.76, 0, 0.11, 0.07, 0.74);
    }
    addBox(m, 0, 0.04, -0.68, 0.76, 0.82, 0.08);
    addBox(m, -0.44, 0.02, 0.14, 0.28, 0.21, 0.03, 1);
    addBox(m, 0.44, 0.02, 0.14, 0.28, 0.21, 0.03, 1);
    addOct(m, 0, 0.62, -0.1, 0.18);
  } else if (id === 1) {
    // Erudia Schwarzschild Core & Geodesic Cage
    addRing(m, 0, 0, 0, 0.98, 24, 0, 0.28);
    addRing(m, 0, 0, 0, 0.52, 20, 1);
    addRing(m, 0, 0, 0, 0.76, 20, 0);
    addRing(m, 0, 0, 0, 0.76, 20, 0, 1.05);
    addRing(m, 0, 0, 0, 0.76, 20, 0, -1.05);
    addRing(m, 0, 0, 0, 0.76, 20, 1, 0.78);
    addRing(m, 0, 0, 0, 0.34, 16, 0);
    addOct(m, 0, 0, 0, 0.90);
    m.v.push([0, -1.02, 0], [0, 1.02, 0]);
    m.e.push([m.v.length - 2, m.v.length - 1, 0]);
  } else if (id === 2) {
    // AGON Panopticon Sentinel Eye & 7-Daemon Citadel
    addRing(m, 0, -0.84, 0, 0.98, 18, 0);
    addRing(m, 0, 0.54, 0, 0.92, 18, 0);
    addRing(m, 0, -0.54, 0, 0.92, 18, 0);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      addBox(m, Math.cos(a) * 0.82, 0, Math.sin(a) * 0.82, 0.09, 0.78, 0.09);
    }
    addBox(m, 0, 0, 0, 0.48, 0.34, 0.22);
    addRing(m, 0, 0, 0.18, 0.20, 14, 1, 0, 1);
    addOct(m, 0, 0, 0, 0.13, 1);
  } else {
    // Kithord Waveguide Guitar, Helmholtz Cavity, 6 Strings & Halo
    addRing(m, 0, -0.56, 0, 0.50, 18, 1);
    addRing(m, 0, -0.18, 0, 0.34, 14, 1);
    addRing(m, 0, -0.44, 0.08, 0.20, 14, 1);
    addBox(m, 0, 0.16, 0, 0.16, 0.78, 0.07);
    addBox(m, 0, 0.96, -0.02, 0.22, 0.15, 0.05);
    addRing(m, 0, 0.90, 0, 0.36, 18, 1);
    addBox(m, 0, -0.78, 0.12, 0.25, 0.04, 0.03);
    for (let s = -2.5; s <= 2.5; s += 1) {
      const x = s * 0.052;
      m.v.push([x, -0.78, 0.12], [x, 0.92, 0.10]);
      m.e.push([m.v.length - 2, m.v.length - 1, 0]);
    }
  }
  return m;
}

const CACHE: Partial<Record<MonumentGeometryId, Mesh3D>> = {};
function getMesh(id: MonumentGeometryId): Mesh3D {
  return (CACHE[id] ??= buildMonument(id));
}

export function initCanvas3DFallback(
  canvas: HTMLCanvasElement,
  initialGeom: MonumentGeometryId = 0,
  initialStageMode: 0 | 1 = 0,
  onTelemetry?: (fps: number, idle: boolean) => void,
): Canvas3DController | null {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return null;

  let w = Math.max(120, Math.floor(canvas.clientWidth || canvas.width || 640));
  let h = Math.max(90, Math.floor(canvas.clientHeight || canvas.height || 360));
  const yaw: SpringChannel = createSpring(0.56);
  const pitch: SpringChannel = createSpring(0.24);
  const sliceY: SpringChannel = createSpring(1.0);
  const zoom: SpringChannel = createSpring(3.65);
  const offsetX: SpringChannel = createSpring(0);
  const offsetY: SpringChannel = createSpring(0);
  let renderMode: 0 | 1 | 2 = 0;
  let geometryId: MonumentGeometryId = initialGeom;
  let autoOrbit = false;
  let paused = false;
  let scrolling = false;
  let seeded = false;
  let stageMode: 0 | 1 = initialStageMode;
  let rafId: number | null = null;
  let sleepTimer: number | null = null;
  let lastDrawTs = 0;
  let lastTelTs = 0;
  let destroyed = false;
  // Preallocated flat projection buffers (zero per-frame vertex array GC churn)
  let projX = new Float32Array(256);
  let projY = new Float32Array(256);

  const cancelLoop = (): void => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (sleepTimer !== null) {
      window.clearTimeout(sleepTimer);
      sleepTimer = null;
    }
  };

  const scheduleNext = (delayMs = 0): void => {
    if (destroyed || paused) return;
    if (delayMs > 6) {
      if (sleepTimer === null && rafId === null) {
        sleepTimer = window.setTimeout(() => {
          sleepTimer = null;
          if (!destroyed && !paused && rafId === null) rafId = requestAnimationFrame(tick);
        }, delayMs);
      }
      return;
    }
    if (sleepTimer !== null) {
      window.clearTimeout(sleepTimer);
      sleepTimer = null;
    }
    if (rafId === null) rafId = requestAnimationFrame(tick);
  };

  const isPending = (s: SpringChannel): boolean =>
    Math.abs(s.val - s.target) >= SPRING_EPSILON || Math.abs(s.vel) >= SPRING_EPSILON;

  const anyPending = (): boolean =>
    isPending(yaw) ||
    isPending(pitch) ||
    isPending(sliceY) ||
    isPending(zoom) ||
    isPending(offsetX) ||
    isPending(offsetY);

  const project = (x: number, y: number, z: number, cy: number, sy: number, cp: number, sp: number, scale: number, ox: number, oy: number): [number, number, number] => {
    // Inverse camera rotation matching SDF raymarcher orientation
    const x1 = x * cy - z * sy;
    const z1 = x * sy + z * cy;
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp + zoom.val;
    const inv = scale / Math.max(0.5, z2);
    return [ox + x1 * inv, oy - y2 * inv, z2];
  };

  const draw = (): void => {
    if (destroyed) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.fillStyle = '#050505';
    ctx.fillRect(0, 0, w, h);

    const minDim = Math.max(1, Math.min(w, h));
    const scale = minDim * 1.95;
    const ox = w * 0.5 + offsetX.val * minDim;
    const oy = h * 0.5 + offsetY.val * minDim;
    const cy = Math.cos(-yaw.val), sy = Math.sin(-yaw.val);
    const cp = Math.cos(-pitch.val), sp = Math.sin(-pitch.val);

    // Optional 1-bit exhibition horizon grid
    if (stageMode === 1) {
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = -4; i <= 4; i++) {
        const a = project(i * 0.85, -1.04, -3.4, cy, sy, cp, sp, scale, ox, oy);
        const b = project(i * 0.85, -1.04, 2.2, cy, sy, cp, sp, scale, ox, oy);
        ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
        const c = project(-3.4, -1.04, i * 0.7, cy, sy, cp, sp, scale, ox, oy);
        const d = project(3.4, -1.04, i * 0.7, cy, sy, cp, sp, scale, ox, oy);
        ctx.moveTo(c[0], c[1]); ctx.lineTo(d[0], d[1]);
      }
      ctx.stroke();
    }

    const cutY = -0.98 + (1.15 - -0.98) * Math.max(0, Math.min(1, sliceY.val));
    const slicing = sliceY.val < 0.995;
    const mesh = getMesh(geometryId);
    const vCount = mesh.v.length;
    if (projX.length < vCount) {
      projX = new Float32Array(vCount);
      projY = new Float32Array(vCount);
    }
    for (let i = 0; i < vCount; i++) {
      const p = mesh.v[i]!;
      const x1 = p[0] * cy - p[2] * sy;
      const z1 = p[0] * sy + p[2] * cy;
      const y2 = p[1] * cp - z1 * sp;
      const z2 = p[1] * sp + z1 * cp + zoom.val;
      const inv = scale / Math.max(0.5, z2);
      projX[i] = ox + x1 * inv;
      projY[i] = oy - y2 * inv;
    }

    ctx.lineWidth = renderMode === 1 ? 1.4 : 1;
    ctx.setLineDash(renderMode === 2 ? [3, 3] : []);

    // Draw structural edges clipped against #FF0000 cross-section plane
    ctx.strokeStyle = '#FFFFFF';
    ctx.beginPath();
    const redPts: [number, number][] = [];
    for (const [ia, ib, acc] of mesh.e) {
      const va = mesh.v[ia]!, vb = mesh.v[ib]!;
      let pax = projX[ia]!, pay = projY[ia]!;
      let pbx = projX[ib]!, pby = projY[ib]!;
      if (slicing) {
        const aOut = va[1] > cutY, bOut = vb[1] > cutY;
        if (aOut && bOut) continue;
        if (aOut || bOut) {
          const t = (cutY - va[1]) / (vb[1] - va[1] || 1e-6);
          const ix = va[0] + (vb[0] - va[0]) * t;
          const iz = va[2] + (vb[2] - va[2]) * t;
          const pi = project(ix, cutY, iz, cy, sy, cp, sp, scale, ox, oy);
          redPts.push([pi[0], pi[1]]);
          if (aOut) { pax = pi[0]; pay = pi[1]; } else { pbx = pi[0]; pby = pi[1]; }
        }
      }
      if (acc === 0) {
        ctx.moveTo(pax, pay);
        ctx.lineTo(pbx, pby);
      }
    }
    ctx.stroke();

    // Draw accent / cut edges & laser ring in #FF0000
    ctx.setLineDash([]);
    ctx.strokeStyle = '#FF0000';
    ctx.beginPath();
    for (const [ia, ib, acc] of mesh.e) {
      if (acc !== 1) continue;
      const va = mesh.v[ia]!, vb = mesh.v[ib]!;
      if (slicing && va[1] > cutY && vb[1] > cutY) continue;
      ctx.moveTo(projX[ia]!, projY[ia]!);
      ctx.lineTo(projX[ib]!, projY[ib]!);
    }
    if (slicing) {
      const r = 1.05;
      for (let i = 0; i < 16; i++) {
        const a0 = (i / 16) * Math.PI * 2;
        const a1 = ((i + 1) / 16) * Math.PI * 2;
        const p0 = project(Math.cos(a0) * r, cutY, Math.sin(a0) * r, cy, sy, cp, sp, scale, ox, oy);
        const p1 = project(Math.cos(a1) * r, cutY, Math.sin(a1) * r, cy, sy, cp, sp, scale, ox, oy);
        ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]);
      }
    }
    ctx.stroke();

    if (redPts.length > 0) {
      ctx.fillStyle = '#FF0000';
      for (const [rx, ry] of redPts) ctx.fillRect(rx - 1.5, ry - 1.5, 3, 3);
    }

    // Mode 2 (ASCII-style) draws crisp 1-bit vertex glyphs
    if (renderMode === 2) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '8px ui-monospace, monospace';
      for (let i = 0; i < vCount; i += 2) {
        if (slicing && mesh.v[i]![1] > cutY) continue;
        ctx.fillText('+', projX[i]! - 2, projY[i]! + 2);
      }
    }
  };

  const tick = (now: number): void => {
    rafId = null;
    if (destroyed || paused) return;

    const passiveOrbitOnly = autoOrbit && !anyPending();
    const throttled = passiveOrbitOnly || scrolling;
    if (throttled) {
      const elapsed = now - lastDrawTs;
      if (elapsed < PASSIVE_ORBIT_INTERVAL_MS - 1.5) {
        scheduleNext(Math.max(0, PASSIVE_ORBIT_INTERVAL_MS - elapsed - 4));
        return;
      }
    }

    const dtMs = Math.max(1, now - lastDrawTs);
    lastDrawTs = now;
    const dt = Math.min(throttled ? 0.1 : 0.05, dtMs / 1000);

    let movingYaw = false;
    if (passiveOrbitOnly) {
      yaw.val += ORBIT_RAD_PER_SEC * dt;
      yaw.target = yaw.val;
      yaw.vel = 0;
    } else {
      if (autoOrbit) {
        const orbitStep = ORBIT_RAD_PER_SEC * dt;
        yaw.val += orbitStep;
        yaw.target += orbitStep;
      }
      movingYaw = stepSpring(yaw, dt, 140);
    }

    const moving =
      autoOrbit ||
      movingYaw ||
      stepSpring(pitch, dt, 140) ||
      stepSpring(sliceY, dt, 180) ||
      stepSpring(zoom, dt, 64) ||
      stepSpring(offsetX, dt, 58) ||
      stepSpring(offsetY, dt, 58);

    draw();

    if (!moving) {
      onTelemetry?.(0, true);
      return;
    }

    if (onTelemetry && now - lastTelTs > 260) {
      lastTelTs = now;
      onTelemetry(Math.min(120, Math.max(1, Math.round(1000 / dtMs))), false);
    }
    scheduleNext((autoOrbit && !anyPending()) || scrolling ? PASSIVE_ORBIT_INTERVAL_MS - 6 : 0);
  };

  const syncLoop = (): void => {
    if (destroyed) return;
    const shouldRun = (autoOrbit || anyPending()) && !paused;
    if (shouldRun) {
      if (lastDrawTs === 0) lastDrawTs = performance.now();
      scheduleNext(0);
    } else {
      cancelLoop();
      onTelemetry?.(0, true);
    }
  };

  draw();

  return {
    setState: (next) => {
      if (destroyed) return;
      const snap = !seeded;
      seeded = true;
      if (next.yaw !== undefined) {
        yaw.target = next.yaw;
        if (snap) { yaw.val = next.yaw; yaw.vel = 0; }
      }
      if (next.pitch !== undefined) {
        pitch.target = next.pitch;
        if (snap) { pitch.val = next.pitch; pitch.vel = 0; }
      }
      if (next.sliceY !== undefined) {
        sliceY.target = next.sliceY;
        if (snap) { sliceY.val = next.sliceY; sliceY.vel = 0; }
      }
      if (next.renderMode !== undefined) renderMode = next.renderMode;
      if (next.geometryId !== undefined) geometryId = next.geometryId;
      if (next.autoOrbit !== undefined) autoOrbit = next.autoOrbit;
      if (next.zoom !== undefined) {
        zoom.target = next.zoom;
        if (snap) { zoom.val = next.zoom; zoom.vel = 0; }
      }
      if (next.offsetX !== undefined) {
        offsetX.target = next.offsetX;
        if (snap) { offsetX.val = next.offsetX; offsetX.vel = 0; }
      }
      if (next.offsetY !== undefined) {
        offsetY.target = next.offsetY;
        if (snap) { offsetY.val = next.offsetY; offsetY.vel = 0; }
      }
      if (next.stageMode !== undefined) stageMode = next.stageMode;
      if (snap || !anyPending()) draw();
      syncLoop();
    },
    setPaused: (p) => {
      paused = p;
      if (paused) {
        cancelLoop();
        onTelemetry?.(0, true);
      } else {
        lastDrawTs = performance.now();
        syncLoop();
      }
    },
    setScrolling: (s) => {
      scrolling = s;
    },
    resize: (width, height) => {
      const cap = Math.min(1, Math.sqrt(520_000 / Math.max(1, width * height)));
      w = Math.max(120, Math.floor(width * cap));
      h = Math.max(90, Math.floor(height * cap));
      draw();
    },
    destroy: () => {
      destroyed = true;
      autoOrbit = false;
      cancelLoop();
    },
  };
}
