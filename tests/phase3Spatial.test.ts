import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { renderIsometricMonolithSvg } from '../src/engine/isometricSvg';
import { computeNextFocusIndex, flattenSpatialTree } from '../src/engine/spatialAriaBridge';
import {
  createSpring,
  ORBIT_RAD_PER_SEC,
  PASSIVE_ORBIT_INTERVAL_MS,
  SPRING_EPSILON,
  stepSpring,
} from '../src/engine/springMath';

describe('STOLITH v6.0 Spatial Degradation Ladder & 4 Bespoke Monuments', () => {
  it('renders all 4 bespoke 1-bit architectural SVG elevations with #FF0000 laser cut', () => {
    const svgs = ([0, 1, 2, 3] as const).map((geometryId) =>
      renderIsometricMonolithSvg({
        title: `MONUMENT-${geometryId}`,
        geometryId,
        sliceY: 0.5,
        slices: [
          { index: 0, designation: 'BASE', normalizedHeight: 0.25 },
          { index: 1, designation: 'CORE', normalizedHeight: 0.5 },
        ],
      }),
    );

    // Every monument elevation must be distinct
    expect(new Set(svgs).size).toBe(4);
    for (const svg of svgs) {
      expect(svg).toContain('<svg');
      expect(svg).toContain('#050505');
      expect(svg).toContain('#FFFFFF');
      expect(svg).toContain('#FF0000');
      expect(svg).toContain('LASER Y=0.50');
      expect(svg).not.toContain('#FFB900');
    }
  });

  it('flattens spatial treegrid and navigates keyboard indices safely', () => {
    const rows = flattenSpatialTree([
      {
        id: 'demiarch-native',
        label: 'DemiarchNative',
        stratum: 'apex',
        href: '/node/demiarch-native',
        children: [
          {
            id: 's0',
            label: 'Compositor',
            subsystem: 'FFI',
            height: 0.22,
            href: '/node/demiarch-native#compositor',
          },
        ],
      },
    ]);
    expect(rows.length).toBe(2);
    expect(computeNextFocusIndex(0, 'ArrowDown', 2)).toBe(1);
    expect(computeNextFocusIndex(1, 'ArrowDown', 2)).toBe(1);
    expect(computeNextFocusIndex(0, 'ArrowUp', 2)).toBe(0);
    expect(computeNextFocusIndex(0, 'End', 2)).toBe(1);
    expect(computeNextFocusIndex(1, 'Home', 2)).toBe(0);
  });

  it('locks 4 bespoke SDF monuments, AO, cast shadows, and 2-pass WGSL pipeline', () => {
    const lithWgsl = fs.readFileSync(path.resolve('src/engine/shaders/lith_slicer.wgsl'), 'utf8');
    const asciiWgsl = fs.readFileSync(path.resolve('src/engine/shaders/sobel_ascii.wgsl'), 'utf8');
    const workerSrc = fs.readFileSync(path.resolve('src/engine/lithicWorker.ts'), 'utf8');
    const webglSrc = fs.readFileSync(path.resolve('src/engine/webglFallback.ts'), 'utf8');

    for (const fnName of [
      'sdfDemiarchPalace',
      'sdfErudiaSchwarzschild',
      'sdfAgonSentinel',
      'sdfKithordGuitar',
      'calcAO',
      'calcShadow',
    ]) {
      expect(lithWgsl).toContain(fnName);
      expect(webglSrc).toContain(fnName);
    }

    expect(lithWgsl).toContain('@vertex');
    expect(lithWgsl).toContain('@fragment');
    expect(lithWgsl).toContain('geometryId');
    expect(lithWgsl).toContain('COL_CRITICAL');

    expect(asciiWgsl).toContain('@vertex');
    expect(asciiWgsl).toContain('fn vs_ascii');
    expect(asciiWgsl).toContain('@fragment');
    expect(asciiWgsl).toContain('fn fs_ascii');

    expect(workerSrc).toContain('lith_slicer.wgsl');
    expect(workerSrc).toContain('sobel_ascii.wgsl');
    expect(workerSrc).toContain('createBindGroupLayout');
    expect(workerSrc).toContain('createPipelineLayout');
    expect(workerSrc).toContain('ARRIVAL_DURATION_MS = 1600');
    expect(workerSrc).toContain('PASSIVE_ORBIT_INTERVAL_MS');
    expect(workerSrc).toContain('./springMath');
    expect(workerSrc).toContain('autoOrbit');
    expect(workerSrc).toContain('TELEMETRY');
    expect(workerSrc).toContain('DEGRADE_TO_SVG');

    expect(webglSrc).toContain('./springMath');
    expect(webglSrc).toContain('PASSIVE_ORBIT_INTERVAL_MS');
    expect(lithWgsl).toContain('nyquistFade');
    expect(lithWgsl).not.toContain('fwidth');
  });

  it('springMath implements critically damped settling and 30-FPS passive orbit constants', () => {
    expect(PASSIVE_ORBIT_INTERVAL_MS).toBeCloseTo(33.3, 1);
    expect(ORBIT_RAD_PER_SEC).toBeCloseTo(0.24, 2);

    const ch = createSpring(0);
    ch.target = 1.0;
    let active = true;
    let maxVal = 0;
    for (let i = 0; i < 180; i++) {
      active = stepSpring(ch, 1 / 60, 140);
      if (ch.val > maxVal) maxVal = ch.val;
      if (!active) break;
    }
    expect(active).toBe(false);
    expect(ch.val).toBe(1.0);
    expect(ch.vel).toBe(0);
    expect(maxVal).toBeLessThanOrEqual(1.0 + SPRING_EPSILON);
  });
});
