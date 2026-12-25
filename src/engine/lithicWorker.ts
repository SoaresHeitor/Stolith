/// <reference types="@webgpu/types" />
import lithSlicerWgsl from './shaders/lith_slicer.wgsl?raw';
import sobelAsciiWgsl from './shaders/sobel_ascii.wgsl?raw';
import {
  createSpring,
  ORBIT_RAD_PER_SEC,
  PASSIVE_ORBIT_INTERVAL_MS,
  SPRING_EPSILON,
  stepSpring,
  type SpringChannel,
} from './springMath';

export type MonumentGeometryId = 0 | 1 | 2 | 3;

export type WorkerInboundMsg =
  | {
      type: 'INIT';
      canvas: OffscreenCanvas;
      width: number;
      height: number;
      dpr: number;
      sliceCount: number;
      geometryId?: MonumentGeometryId;
      renderMode?: 0 | 1 | 2;
      autoOrbit?: boolean;
      zoom?: number;
      offsetX?: number;
      offsetY?: number;
      stageMode?: 0 | 1;
    }
  | { type: 'RESIZE'; width: number; height: number; dpr: number }
  | { type: 'SET_PAUSED'; paused: boolean }
  | {
      type: 'SET_STATE';
      targetYaw?: number;
      targetPitch?: number;
      targetSliceY?: number;
      renderMode?: 0 | 1 | 2;
      geometryId?: MonumentGeometryId;
      sliceCount?: number;
      autoOrbit?: boolean;
      zoom?: number;
      offsetX?: number;
      offsetY?: number;
      stageMode?: 0 | 1;
    };

export type WorkerOutboundMsg =
  | { type: 'READY'; tier: 0 | 1 }
  | { type: 'TELEMETRY'; fps: number; idle: boolean; scale?: number }
  | { type: 'DEGRADE_TO_SVG'; reason: string };

const WATCHDOG_FRAME_MS = 26.0;
const WATCHDOG_BREACH_LIMIT = 14;
const SCALE_STEPS = [1.0, 0.72, 0.5, 0.36] as const;
const ASCII_CELL_PX = 8.0;
const ASCII_EDGE_THRESHOLD = 0.24;
const ASCII_PASS1_DIVISOR = 4; // 16x fewer Pass-1 fragments in ASCII mode
const ARRIVAL_DURATION_MS = 1600;

let device: GPUDevice | null = null;
let context: GPUCanvasContext | null = null;
let canvasFormat: GPUTextureFormat = 'bgra8unorm';

let pass1Pipeline: GPURenderPipeline | null = null;
let pass1OffscreenPipeline: GPURenderPipeline | null = null;
let pass1UniformBuffer: GPUBuffer | null = null;
let pass1BindGroup: GPUBindGroup | null = null;

let pass2Pipeline: GPURenderPipeline | null = null;
let pass2UniformBuffer: GPUBuffer | null = null;
let pass2Sampler: GPUSampler | null = null;
let offscreenTex: GPUTexture | null = null;
let pass2BindGroup: GPUBindGroup | null = null;

let width = 640;
let height = 480;
let scaleIdx = 0;
let renderMode: 0 | 1 | 2 = 0;
let geometryId: MonumentGeometryId = 0;
let sliceCount = 4;
let autoOrbit = false;
let stageMode: 0 | 1 = 0;
let arrivalStartTs = 0;
let paused = false;
let degrading = false;

const yaw: SpringChannel = createSpring(0.28);
yaw.target = 0.68;
const pitch: SpringChannel = createSpring(0.16);
pitch.target = 0.28;
const sliceY: SpringChannel = createSpring(0.08);
sliceY.target = 1.0;
const zoom: SpringChannel = createSpring(3.9);
zoom.target = 3.65;
const offsetX: SpringChannel = createSpring(0.0);
const offsetY: SpringChannel = createSpring(0.0);

let rafId: number | null = null;
let lastDrawTs = 0;
let slowFrames = 0;
let fastFrames = 0;
let lastTelemetryTs = 0;

function currentScale(): number {
  return SCALE_STEPS[scaleIdx] ?? 0.5;
}

function isSpringPending(s: SpringChannel): boolean {
  return Math.abs(s.val - s.target) >= SPRING_EPSILON || Math.abs(s.vel) >= SPRING_EPSILON;
}

function applyCanvasSize(): { physW: number; physH: number } {
  const scale = currentScale();
  // Cap raymarch backing store at CSS 1x scaled down by adaptive governor (saves 4x-16x pixels)
  const physW = Math.max(120, Math.floor(width * scale));
  const physH = Math.max(90, Math.floor(height * scale));
  if (context) {
    const c = context.canvas as OffscreenCanvas;
    if (c.width !== physW || c.height !== physH) {
      c.width = physW;
      c.height = physH;
    }
  }
  return { physW, physH };
}

function recreateOffscreenTargets(physW: number, physH: number): void {
  if (!device || !pass2Pipeline || !pass2Sampler || !pass2UniformBuffer) return;
  const p1W = Math.max(32, Math.ceil(physW / ASCII_PASS1_DIVISOR));
  const p1H = Math.max(24, Math.ceil(physH / ASCII_PASS1_DIVISOR));
  offscreenTex?.destroy();
  offscreenTex = device.createTexture({
    size: { width: p1W, height: p1H },
    format: 'rgba8unorm',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
  });

  pass2BindGroup = device.createBindGroup({
    layout: pass2Pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: offscreenTex.createView() },
      { binding: 1, resource: pass2Sampler },
      { binding: 2, resource: { buffer: pass2UniformBuffer } },
    ],
  });
}

function scheduleRender(): void {
  if (!paused && !degrading && rafId === null) {
    if (lastDrawTs === 0) lastDrawTs = performance.now();
    rafId = self.requestAnimationFrame(renderFrame);
  }
}

function degrade(reason: string): void {
  if (degrading) return;
  degrading = true;
  self.postMessage({ type: 'DEGRADE_TO_SVG', reason } satisfies WorkerOutboundMsg);
  offscreenTex?.destroy();
  device?.destroy();
  device = null;
}

function renderFrame(now: number): void {
  rafId = null;
  if (
    paused ||
    degrading ||
    !device ||
    !context ||
    !pass1Pipeline ||
    !pass1OffscreenPipeline ||
    !pass1UniformBuffer ||
    !pass1BindGroup ||
    !pass2Pipeline ||
    !pass2UniformBuffer
  ) {
    return;
  }

  const inArrival = arrivalStartTs > 0 && now - arrivalStartTs < ARRIVAL_DURATION_MS;
  const passiveOrbitOnly =
    autoOrbit &&
    !inArrival &&
    !isSpringPending(yaw) &&
    !isSpringPending(pitch) &&
    !isSpringPending(sliceY) &&
    !isSpringPending(zoom) &&
    !isSpringPending(offsetX) &&
    !isSpringPending(offsetY);

  // Passive 30 FPS orbit frame-pacing (~70% GPU savings); active drags/morphs run uncapped at 120-144 FPS
  if (passiveOrbitOnly && now - lastDrawTs < PASSIVE_ORBIT_INTERVAL_MS) {
    rafId = self.requestAnimationFrame(renderFrame);
    return;
  }

  const dtMs = Math.max(1, now - lastDrawTs);
  lastDrawTs = now;
  const dt = Math.min(dtMs / 1000, passiveOrbitOnly ? 0.1 : 0.05);

  // Adaptive resolution governor + unbounded watchdog (skip during intentional 30 FPS passive orbit)
  if (!passiveOrbitOnly) {
    if (dtMs > WATCHDOG_FRAME_MS) {
      fastFrames = 0;
      slowFrames += dtMs >= 120 ? 3 : 1;
      if (slowFrames >= WATCHDOG_BREACH_LIMIT) {
        slowFrames = 0;
        if (scaleIdx < SCALE_STEPS.length - 1) {
          scaleIdx += 1;
          const { physW, physH } = applyCanvasSize();
          recreateOffscreenTargets(physW, physH);
        } else {
          degrade('FRAME_TIME_BREACH');
          return;
        }
      }
    } else {
      slowFrames = Math.max(0, slowFrames - 1);
      fastFrames += 1;
      if (fastFrames > 90 && scaleIdx > 0) {
        fastFrames = 0;
        scaleIdx -= 1;
        const { physW, physH } = applyCanvasSize();
        recreateOffscreenTargets(physW, physH);
      }
    }
  }

  let movingYaw = false;
  if (passiveOrbitOnly) {
    yaw.val += ORBIT_RAD_PER_SEC * dt;
    yaw.target = yaw.val;
    yaw.vel = 0;
  } else {
    if (autoOrbit && !inArrival) {
      yaw.target += ORBIT_RAD_PER_SEC * dt;
    }
    movingYaw = stepSpring(yaw, dt, inArrival ? 36 : 140);
  }

  const movingPitch = stepSpring(pitch, dt, inArrival ? 36 : 140);
  const movingSlice = stepSpring(sliceY, dt, inArrival ? 28 : 180);
  const movingZoom = stepSpring(zoom, dt, 64);
  const movingOffX = stepSpring(offsetX, dt, 58);
  const movingOffY = stepSpring(offsetY, dt, 58);

  const { physW, physH } = applyCanvasSize();
  const isAscii = renderMode === 2 && offscreenTex !== null && pass2BindGroup !== null;
  const p1W = isAscii ? Math.max(32, Math.ceil(physW / ASCII_PASS1_DIVISOR)) : physW;
  const p1H = isAscii ? Math.max(24, Math.ceil(physH / ASCII_PASS1_DIVISOR)) : physH;

  const u1 = new ArrayBuffer(64);
  const f32 = new Float32Array(u1);
  const u32 = new Uint32Array(u1);
  f32[0] = p1W;
  f32[1] = p1H;
  f32[2] = now / 1000;
  f32[3] = sliceY.val;
  f32[4] = yaw.val;
  f32[5] = pitch.val;
  u32[6] = renderMode;
  f32[7] = sliceCount;
  u32[8] = geometryId;
  f32[9] = zoom.val;
  f32[10] = offsetX.val;
  f32[11] = offsetY.val;
  u32[12] = stageMode;
  device.queue.writeBuffer(pass1UniformBuffer, 0, u1);

  const encoder = device.createCommandEncoder();
  const swapView = context.getCurrentTexture().createView();

  if (isAscii && offscreenTex && pass2BindGroup) {
    const p1 = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: offscreenTex.createView(),
          clearValue: { r: 0.0196, g: 0.0196, b: 0.0196, a: 1.0 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });
    p1.setPipeline(pass1OffscreenPipeline);
    p1.setBindGroup(0, pass1BindGroup);
    p1.draw(3);
    p1.end();

    const u2 = new Float32Array([physW, physH, Math.max(4, ASCII_CELL_PX * currentScale()), ASCII_EDGE_THRESHOLD]);
    device.queue.writeBuffer(pass2UniformBuffer, 0, u2);

    const p2 = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: swapView,
          clearValue: { r: 0.0196, g: 0.0196, b: 0.0196, a: 1.0 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });
    p2.setPipeline(pass2Pipeline);
    p2.setBindGroup(0, pass2BindGroup);
    p2.draw(3);
    p2.end();
  } else {
    const p1 = encoder.beginRenderPass({
      colorAttachments: [
        {
          view: swapView,
          clearValue: { r: 0.0196, g: 0.0196, b: 0.0196, a: 1.0 },
          loadOp: 'clear',
          storeOp: 'store',
        },
      ],
    });
    p1.setPipeline(pass1Pipeline);
    p1.setBindGroup(0, pass1BindGroup);
    p1.draw(3);
    p1.end();
  }

  device.queue.submit([encoder.finish()]);

  const stillMoving =
    autoOrbit || inArrival || movingYaw || movingPitch || movingSlice || movingZoom || movingOffX || movingOffY;
  if (!stillMoving) {
    self.postMessage({ type: 'TELEMETRY', fps: 0, idle: true, scale: currentScale() } satisfies WorkerOutboundMsg);
  } else {
    if (now - lastTelemetryTs > 180) {
      lastTelemetryTs = now;
      const fps = Math.min(240, Math.max(1, Math.round(1000 / dtMs)));
      self.postMessage({ type: 'TELEMETRY', fps, idle: false, scale: currentScale() } satisfies WorkerOutboundMsg);
    }
    rafId = self.requestAnimationFrame(renderFrame);
  }
}

async function initWebGPU(canvas: OffscreenCanvas): Promise<void> {
  if (!('gpu' in navigator)) {
    degrade('NO_WEBGPU_API');
    return;
  }

  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) {
    degrade('NO_GPU_ADAPTER');
    return;
  }

  device = await adapter.requestDevice();
  device.lost.then((info) => {
    if (!degrading) degrade(`DEVICE_LOST:${info.reason}`);
  });

  context = canvas.getContext('webgpu');
  if (!context) {
    degrade('NO_WEBGPU_CONTEXT');
    return;
  }

  canvasFormat = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format: canvasFormat, alphaMode: 'opaque' });

  const lithModule = device.createShaderModule({ code: lithSlicerWgsl });
  const asciiModule = device.createShaderModule({ code: sobelAsciiWgsl });

  pass1Pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: lithModule, entryPoint: 'vs_main' },
    fragment: { module: lithModule, entryPoint: 'fs_main', targets: [{ format: canvasFormat }] },
    primitive: { topology: 'triangle-list' },
  });

  pass1OffscreenPipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: lithModule, entryPoint: 'vs_main' },
    fragment: { module: lithModule, entryPoint: 'fs_main', targets: [{ format: 'rgba8unorm' }] },
    primitive: { topology: 'triangle-list' },
  });

  pass1UniformBuffer = device.createBuffer({
    size: 64,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });

  pass1BindGroup = device.createBindGroup({
    layout: pass1Pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: pass1UniformBuffer } }],
  });

  pass2Pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: asciiModule, entryPoint: 'vs_ascii' },
    fragment: { module: asciiModule, entryPoint: 'fs_ascii', targets: [{ format: canvasFormat }] },
    primitive: { topology: 'triangle-list' },
  });

  pass2UniformBuffer = device.createBuffer({
    size: 16,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });

  pass2Sampler = device.createSampler({
    magFilter: 'nearest',
    minFilter: 'nearest',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
  });

  const { physW, physH } = applyCanvasSize();
  recreateOffscreenTargets(physW, physH);

  arrivalStartTs = performance.now();
  self.postMessage({ type: 'READY', tier: 0 } satisfies WorkerOutboundMsg);
  scheduleRender();
}

self.onmessage = (ev: MessageEvent<WorkerInboundMsg>) => {
  const msg = ev.data;
  if (msg.type === 'INIT') {
    width = msg.width;
    height = msg.height;
    // Start conservatively at 0.75x on smaller/lower-DPR displays, 1.0x on large desktop
    scaleIdx = msg.width < 600 ? 1 : 0;
    sliceCount = msg.sliceCount;
    if (msg.geometryId !== undefined) geometryId = msg.geometryId;
    if (msg.renderMode !== undefined) renderMode = msg.renderMode;
    if (msg.autoOrbit !== undefined) autoOrbit = msg.autoOrbit;
    if (msg.stageMode !== undefined) stageMode = msg.stageMode;
    if (stageMode === 1) {
      // Exhibition arrival keeps hero monument fully visible on frame 0; sweep yaw & zoom instead
      sliceY.val = 1.0;
      sliceY.target = 1.0;
      sliceY.vel = 0;
      if (msg.zoom !== undefined) {
        zoom.val = msg.zoom + 0.35;
        zoom.target = msg.zoom;
        zoom.vel = 0;
      }
    } else if (msg.zoom !== undefined) {
      zoom.val = msg.zoom;
      zoom.target = msg.zoom;
    }
    if (msg.offsetX !== undefined) {
      offsetX.val = msg.offsetX;
      offsetX.target = msg.offsetX;
    }
    if (msg.offsetY !== undefined) {
      offsetY.val = msg.offsetY;
      offsetY.target = msg.offsetY;
    }
    msg.canvas.width = Math.max(120, Math.floor(width * currentScale()));
    msg.canvas.height = Math.max(90, Math.floor(height * currentScale()));
    void initWebGPU(msg.canvas);
  } else if (msg.type === 'RESIZE' && context) {
    width = msg.width;
    height = msg.height;
    const { physW, physH } = applyCanvasSize();
    recreateOffscreenTargets(physW, physH);
    scheduleRender();
  } else if (msg.type === 'SET_PAUSED') {
    paused = msg.paused;
    if (paused && rafId !== null) {
      self.cancelAnimationFrame(rafId);
      rafId = null;
      self.postMessage({ type: 'TELEMETRY', fps: 0, idle: true, scale: currentScale() } satisfies WorkerOutboundMsg);
    } else if (!paused) {
      scheduleRender();
    }
  } else if (msg.type === 'SET_STATE') {
    if (msg.targetYaw !== undefined) yaw.target = msg.targetYaw;
    if (msg.targetPitch !== undefined) pitch.target = msg.targetPitch;
    if (msg.targetSliceY !== undefined) sliceY.target = msg.targetSliceY;
    if (msg.renderMode !== undefined) renderMode = msg.renderMode;
    if (msg.geometryId !== undefined) geometryId = msg.geometryId;
    if (msg.sliceCount !== undefined) sliceCount = msg.sliceCount;
    if (msg.autoOrbit !== undefined) autoOrbit = msg.autoOrbit;
    if (msg.zoom !== undefined) zoom.target = msg.zoom;
    if (msg.offsetX !== undefined) offsetX.target = msg.offsetX;
    if (msg.offsetY !== undefined) offsetY.target = msg.offsetY;
    if (msg.stageMode !== undefined) stageMode = msg.stageMode;
    scheduleRender();
  }
};
