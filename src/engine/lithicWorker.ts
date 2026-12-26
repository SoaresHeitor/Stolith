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
  | { type: 'SET_SCROLLING'; scrolling: boolean }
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

const WATCHDOG_FRAME_MS = 22.0;
const WATCHDOG_PASSIVE_MS = PASSIVE_ORBIT_INTERVAL_MS + 14.0;
const WATCHDOG_BREACH_LIMIT = 8;
const SCALE_STEPS = [0.78, 0.60, 0.46, 0.34] as const;
const MAX_RAYMARCH_PIXELS = 420_000; // ~864x486 cap: 5x-9x less GPU fill-rate on 1080p/4K with razor-sharp 1-bit pixels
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

// Preallocated uniform scratch buffers (zero per-frame GC allocations)
const pass1Buf = new ArrayBuffer(80);
const pass1F32 = new Float32Array(pass1Buf);
const pass1U32 = new Uint32Array(pass1Buf);
const pass2F32 = new Float32Array(4);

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
let scrolling = false;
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
let sleepTimer: number | null = null;
let lastDrawTs = 0;
let slowFrames = 0;
let fastFrames = 0;
let lastTelemetryTs = 0;

function currentScale(): number {
  const stepScale = SCALE_STEPS[scaleIdx] ?? 0.46;
  const area = Math.max(1, width * height);
  const pixelCapScale = Math.sqrt(MAX_RAYMARCH_PIXELS / area);
  return Math.min(stepScale, pixelCapScale);
}

function isSpringPending(s: SpringChannel): boolean {
  return Math.abs(s.val - s.target) >= SPRING_EPSILON || Math.abs(s.vel) >= SPRING_EPSILON;
}

function applyCanvasSize(): { physW: number; physH: number } {
  const scale = currentScale();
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

function cancelScheduled(): void {
  if (rafId !== null) {
    self.cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (sleepTimer !== null) {
    self.clearTimeout(sleepTimer);
    sleepTimer = null;
  }
}

function scheduleRender(delayMs = 0): void {
  if (paused || degrading) return;
  if (delayMs > 6) {
    if (sleepTimer === null && rafId === null) {
      sleepTimer = self.setTimeout(() => {
        sleepTimer = null;
        if (!paused && !degrading && rafId === null) {
          rafId = self.requestAnimationFrame(renderFrame);
        }
      }, delayMs);
    }
    return;
  }
  if (sleepTimer !== null) {
    self.clearTimeout(sleepTimer);
    sleepTimer = null;
  }
  if (rafId === null) {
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
  const springsPending =
    isSpringPending(yaw) ||
    isSpringPending(pitch) ||
    isSpringPending(sliceY) ||
    isSpringPending(zoom) ||
    isSpringPending(offsetX) ||
    isSpringPending(offsetY);
  const passiveOrbitOnly = autoOrbit && !inArrival && !springsPending;
  const throttled = passiveOrbitOnly || scrolling;

  // Sleep between 30-FPS passive/scroll frames (eliminates 80%+ idle 144Hz/240Hz VSync wakeups)
  if (throttled) {
    const elapsed = now - lastDrawTs;
    if (elapsed < PASSIVE_ORBIT_INTERVAL_MS - 1.5) {
      scheduleRender(Math.max(0, PASSIVE_ORBIT_INTERVAL_MS - elapsed - 4));
      return;
    }
  }

  const dtMs = Math.max(1, now - lastDrawTs);
  lastDrawTs = now;
  const dt = Math.min(dtMs / 1000, throttled ? 0.1 : 0.05);

  // Adaptive resolution governor (monitors BOTH active AND passive/scroll deadlines)
  const budgetMs = throttled ? WATCHDOG_PASSIVE_MS : WATCHDOG_FRAME_MS;
  if (dtMs > budgetMs) {
    fastFrames = 0;
    slowFrames += dtMs >= 90 ? 3 : 1;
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
    if (!throttled && dtMs < 11) {
      fastFrames += 1;
      if (fastFrames > 240 && scaleIdx > 0) {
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
      // Shift both val and target together so passive orbit never creates permanent spring tracking lag
      const orbitStep = ORBIT_RAD_PER_SEC * dt;
      yaw.val += orbitStep;
      yaw.target += orbitStep;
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

  pass1F32[0] = p1W;
  pass1F32[1] = p1H;
  pass1F32[2] = now * 0.001;
  pass1F32[3] = sliceY.val;
  pass1F32[4] = yaw.val;
  pass1F32[5] = pitch.val;
  pass1U32[6] = renderMode;
  pass1F32[7] = sliceCount;
  pass1U32[8] = geometryId;
  pass1F32[9] = zoom.val;
  pass1F32[10] = offsetX.val;
  pass1F32[11] = offsetY.val;
  pass1U32[12] = stageMode;
  pass1F32[13] = Math.cos(yaw.val);
  pass1F32[14] = Math.sin(yaw.val);
  pass1F32[15] = Math.cos(pitch.val);
  pass1F32[16] = Math.sin(pitch.val);
  device.queue.writeBuffer(pass1UniformBuffer, 0, pass1Buf);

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

    pass2F32[0] = physW;
    pass2F32[1] = physH;
    pass2F32[2] = Math.max(4, ASCII_CELL_PX * currentScale());
    pass2F32[3] = ASCII_EDGE_THRESHOLD;
    device.queue.writeBuffer(pass2UniformBuffer, 0, pass2F32);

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
    if (now - lastTelemetryTs > 260) {
      lastTelemetryTs = now;
      const fps = Math.min(240, Math.max(1, Math.round(1000 / dtMs)));
      self.postMessage({ type: 'TELEMETRY', fps, idle: false, scale: currentScale() } satisfies WorkerOutboundMsg);
    }
    const nextPassive =
      autoOrbit &&
      !inArrival &&
      !movingYaw &&
      !movingPitch &&
      !movingSlice &&
      !movingZoom &&
      !movingOffX &&
      !movingOffY;
    scheduleRender(nextPassive || scrolling ? PASSIVE_ORBIT_INTERVAL_MS - 6 : 0);
  }
}

async function initWebGPU(canvas: OffscreenCanvas): Promise<void> {
  if (!('gpu' in navigator)) {
    degrade('NO_WEBGPU_API');
    return;
  }

  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  const info = (adapter as (GPUAdapter & { info?: { isFallbackAdapter?: boolean; architecture?: string } }) | null)?.info;
  const isSw = Boolean(info?.isFallbackAdapter || info?.architecture?.toLowerCase().includes('swiftshader'));
  if (!adapter || isSw) {
    degrade('NO_HARDWARE_GPU_ADAPTER');
    return;
  }

  device = await adapter.requestDevice();
  device.lost.then((lostInfo) => {
    if (!degrading) degrade(`DEVICE_LOST:${lostInfo.reason}`);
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

  // Explicit shared bind group layout so pass1BindGroup is 100% valid across BOTH pass1Pipeline and pass1OffscreenPipeline (fixes Firefox & Chromium ASCII mode)
  const pass1BindGroupLayout = device.createBindGroupLayout({
    entries: [
      {
        binding: 0,
        visibility: GPUShaderStage.FRAGMENT,
        buffer: { type: 'uniform' },
      },
    ],
  });
  const pass1PipelineLayout = device.createPipelineLayout({
    bindGroupLayouts: [pass1BindGroupLayout],
  });

  pass1Pipeline = device.createRenderPipeline({
    layout: pass1PipelineLayout,
    vertex: { module: lithModule, entryPoint: 'vs_main' },
    fragment: { module: lithModule, entryPoint: 'fs_main', targets: [{ format: canvasFormat }] },
    primitive: { topology: 'triangle-list' },
  });

  pass1OffscreenPipeline = device.createRenderPipeline({
    layout: pass1PipelineLayout,
    vertex: { module: lithModule, entryPoint: 'vs_main' },
    fragment: { module: lithModule, entryPoint: 'fs_main', targets: [{ format: 'rgba8unorm' }] },
    primitive: { topology: 'triangle-list' },
  });

  pass1UniformBuffer = device.createBuffer({
    size: 80,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });

  pass1BindGroup = device.createBindGroup({
    layout: pass1BindGroupLayout,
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
    scaleIdx = msg.width < 600 ? 1 : 0;
    sliceCount = msg.sliceCount;
    if (msg.geometryId !== undefined) geometryId = msg.geometryId;
    if (msg.renderMode !== undefined) renderMode = msg.renderMode;
    if (msg.autoOrbit !== undefined) autoOrbit = msg.autoOrbit;
    if (msg.stageMode !== undefined) stageMode = msg.stageMode;
    if (stageMode === 1) {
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
    const initScale = currentScale();
    msg.canvas.width = Math.max(120, Math.floor(width * initScale));
    msg.canvas.height = Math.max(90, Math.floor(height * initScale));
    void initWebGPU(msg.canvas);
  } else if (msg.type === 'RESIZE' && context) {
    width = msg.width;
    height = msg.height;
    const { physW, physH } = applyCanvasSize();
    recreateOffscreenTargets(physW, physH);
    scheduleRender();
  } else if (msg.type === 'SET_PAUSED') {
    paused = msg.paused;
    if (paused) {
      cancelScheduled();
      self.postMessage({ type: 'TELEMETRY', fps: 0, idle: true, scale: currentScale() } satisfies WorkerOutboundMsg);
    } else {
      lastDrawTs = performance.now();
      scheduleRender(0);
    }
  } else if (msg.type === 'SET_SCROLLING') {
    scrolling = msg.scrolling;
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
