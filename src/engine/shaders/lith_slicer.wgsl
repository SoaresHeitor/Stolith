// STOLITH v6.2 - Over-Relaxed Sphere-Tracing Pass-1 SDF Raymarcher + Per-Monument Tight AABB
// 0 = DEMIARCH NATIVE : Sovereign Palace Grand Nave, Reflecting Basin & Dual Floating WGC Monoliths
// 1 = ERUDIA OS       : Schwarzschild Gravitational Lens, Accretion Disk & Geodesic Wireframe Core
// 2 = AGON v2.0       : Panopticon Sentinel Eye Shutter & 7-Daemon Polar Citadel
// 3 = KITHORD v14.0   : Contoured Waveguide Guitar, Helmholtz Cavity, 6 Strings & Chromagram Halo

struct LithUniforms {
    resolution: vec2<f32>,
    time: f32,
    sliceY: f32,
    yaw: f32,
    pitch: f32,
    renderMode: u32,    // 0 = 1-Bit Bayer, 1 = Sobel Contour, 2 = Offscreen Luma for sobel_ascii.wgsl
    sliceCount: f32,
    geometryId: u32,    // 0 = Demiarch, 1 = Erudia, 2 = AGON, 3 = Kithord
    zoom: f32,
    offsetX: f32,
    offsetY: f32,
    stageMode: u32,     // 0 = Chamber, 1 = Exhibition (horizon grid + 1-bit orbital dust)
    cosYaw: f32,
    sinYaw: f32,
    cosPitch: f32,
    sinPitch: f32,
    _pad0: f32,
    _pad1: f32,
    _pad2: f32,
};

@group(0) @binding(0) var<uniform> u: LithUniforms;

const COL_VOID     = vec3<f32>(0.0196, 0.0196, 0.0196); // #050505
const COL_SIGNAL   = vec3<f32>(1.0000, 1.0000, 1.0000); // #FFFFFF
const COL_CRITICAL = vec3<f32>(1.0000, 0.0000, 0.0000); // #FF0000

// Register-free 4x4 Bayer threshold (eliminates per-thread 64B private array spill)
fn bayer4(p: vec2<u32>) -> f32 {
    let x = p.x & 3u;
    let y = p.y & 3u;
    let b0 = ((x ^ y) & 1u) << 3u;
    let b1 = (y & 1u) << 2u;
    let b2 = (((x ^ y) >> 1u) & 1u) << 1u;
    let b3 = (y >> 1u) & 1u;
    return f32(b0 | b1 | b2 | b3) * 0.0625;
}

@vertex
fn vs_main(@builtin(vertex_index) idx: u32) -> @builtin(position) vec4<f32> {
    var pos = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -1.0),
        vec2<f32>( 3.0, -1.0),
        vec2<f32>(-1.0,  3.0)
    );
    return vec4<f32>(pos[idx], 0.0, 1.0);
}

fn hash21(p: vec2<f32>) -> f32 {
    var q = fract(p * vec2<f32>(123.34, 456.21));
    q += dot(q, q + 45.32);
    return fract(q.x * q.y);
}

// Branchless ray-AABB slab intersection tightly fitted per monument + dynamic sliceY upper bound
fn intersectAABB(ro: vec3<f32>, rd: vec3<f32>, bMin: vec3<f32>, bMax: vec3<f32>) -> vec2<f32> {
    let inv = vec3<f32>(1.0) / select(rd, vec3<f32>(1e-5), abs(rd) < vec3<f32>(1e-5));
    let t0 = (bMin - ro) * inv;
    let t1 = (bMax - ro) * inv;
    let tSmall = min(t0, t1);
    let tBig = max(t0, t1);
    let tNear = max(max(tSmall.x, tSmall.y), max(tSmall.z, 0.0));
    let tFar = min(min(tBig.x, tBig.y), tBig.z);
    if (tNear > tFar || tFar <= 0.0) { return vec2<f32>(-1.0, -1.0); }
    return vec2<f32>(tNear, tFar);
}

fn sdBox(p: vec3<f32>, b: vec3<f32>) -> f32 {
    let q = abs(p) - b;
    return length(max(q, vec3<f32>(0.0))) + min(max(q.x, max(q.y, q.z)), 0.0);
}

fn sdCylinderY(p: vec3<f32>, r: f32, h: f32) -> f32 {
    let d = abs(vec2<f32>(length(p.xz), p.y)) - vec2<f32>(r, h);
    return min(max(d.x, d.y), 0.0) + length(max(d, vec2<f32>(0.0)));
}

fn sdCylinderZ(p: vec3<f32>, r: f32, h: f32) -> f32 {
    let d = abs(vec2<f32>(length(p.xy), p.z)) - vec2<f32>(r, h);
    return min(max(d.x, d.y), 0.0) + length(max(d, vec2<f32>(0.0)));
}

fn sdTorus(p: vec3<f32>, t: vec2<f32>) -> f32 {
    let q = vec2<f32>(length(p.xz) - t.x, p.y);
    return length(q) - t.y;
}

fn sdOctahedron(p: vec3<f32>, s: f32) -> f32 {
    let ap = abs(p);
    return (ap.x + ap.y + ap.z - s) * 0.57735027;
}

// MONUMENT 0 // DEMIARCH NATIVE v33.0 - Sovereign Palace Grand Nave & Dual Floating WGC Monoliths
fn sdfDemiarchPalace(p: vec3<f32>, detail: bool) -> f32 {
    let slab = sdBox(p - vec3<f32>(0.0, -0.84, 0.0), vec3<f32>(1.08, 0.09, 0.88));
    let basinCut = sdBox(p - vec3<f32>(0.0, -0.78, 0.0), vec3<f32>(0.24, 0.08, 0.72));
    let floorBase = max(slab, -basinCut);
    var ripple = 0.0;
    if (detail) {
        ripple = 0.012 * step(0.5, fract(p.z * 8.0));
    }
    let waterPlane = sdBox(p - vec3<f32>(0.0, -0.82 - ripple, 0.0), vec3<f32>(0.22, 0.02, 0.68));

    let cz = clamp(round(p.z * 1.923077), -1.0, 1.0) * 0.52;
    let colP = vec3<f32>(abs(p.x) - 0.86, p.y, p.z - cz);
    var flute = 0.0;
    if (detail) {
        flute = 0.012 * step(0.5, fract(atan2(colP.z, colP.x) * 1.90986));
    }
    let columns = sdCylinderY(colP - vec3<f32>(0.0, -0.04, 0.0), 0.072 - flute, 0.72);
    let colBase = sdBox(colP - vec3<f32>(0.0, -0.72, 0.0), vec3<f32>(0.11, 0.05, 0.11));
    let colCap = sdBox(colP - vec3<f32>(0.0, 0.66, 0.0), vec3<f32>(0.12, 0.05, 0.12));

    let beam = sdBox(vec3<f32>(abs(p.x) - 0.86, p.y - 0.76, p.z), vec3<f32>(0.11, 0.07, 0.74));
    let rearPortal = sdBox(p - vec3<f32>(0.0, 0.04, -0.68), vec3<f32>(0.76, 0.82, 0.08));
    let rearVoid = sdBox(p - vec3<f32>(0.0, -0.08, -0.68), vec3<f32>(0.36, 0.56, 0.24));
    let portal = max(rearPortal, -rearVoid);

    let mpx = abs(p.x) - 0.44;
    let mpz = p.z - 0.14;
    let mp = vec3<f32>(0.95533649 * mpx - 0.29552021 * mpz, p.y - 0.02, 0.29552021 * mpx + 0.95533649 * mpz);
    let monoOuter = sdBox(mp, vec3<f32>(0.30, 0.21, 0.032));
    let monoScreen = sdBox(mp - vec3<f32>(0.0, -0.01, 0.026), vec3<f32>(0.25, 0.15, 0.022));
    let monoBar = sdBox(mp - vec3<f32>(0.0, 0.16, 0.032), vec3<f32>(0.25, 0.02, 0.01));
    let monoliths = min(max(monoOuter, -monoScreen), monoBar);

    let anchor = sdOctahedron(p - vec3<f32>(0.0, 0.62, -0.10), 0.17);
    let palace = min(min(floorBase, waterPlane), min(min(columns, min(colBase, colCap)), min(beam, portal)));
    return min(palace, min(monoliths, anchor));
}

// MONUMENT 1 // ERUDIA OS - Schwarzschild Gravitational Lens & Geodesic Wireframe Core
fn sdfErudiaSchwarzschild(p: vec3<f32>, detail: bool) -> f32 {
    let horizon = length(p) - 0.34;
    let photonRing = sdTorus(vec3<f32>(p.x, p.z, p.y), vec2<f32>(0.52, 0.020));
    let dDiskP = vec3<f32>(p.x, 0.961055 * p.y - 0.276356 * p.z, 0.276356 * p.y + 0.961055 * p.z);
    var wave = 0.0;
    if (detail) {
        wave = 0.014 * step(0.62, fract(length(dDiskP.xz) * 7.5));
    }
    let accretion = max(
        sdCylinderY(dDiskP, 0.98 + wave, 0.018),
        -sdCylinderY(dDiskP, 0.50, 0.12)
    );

    let r1 = sdTorus(p, vec2<f32>(0.76, 0.022));
    let r2 = sdTorus(vec3<f32>(p.x, 0.5 * p.y - 0.866025 * p.z, 0.866025 * p.y + 0.5 * p.z), vec2<f32>(0.76, 0.022));
    let r3 = sdTorus(vec3<f32>(p.x, 0.5 * p.y + 0.866025 * p.z, -0.866025 * p.y + 0.5 * p.z), vec2<f32>(0.76, 0.022));
    let r4 = sdTorus(vec3<f32>(0.707107 * (p.x - p.y), 0.707107 * (p.x + p.y), p.z), vec2<f32>(0.76, 0.022));
    let r5 = sdTorus(vec3<f32>(0.707107 * (p.x + p.y), 0.707107 * (-p.x + p.y), p.z), vec2<f32>(0.76, 0.022));
    let cage = min(min(r1, r2), min(r3, min(r4, r5)));

    let octShell = abs(sdOctahedron(p, 0.92)) - 0.022;
    let octCut = min(sdBox(p, vec3<f32>(1.1, 0.42, 0.42)), min(sdBox(p, vec3<f32>(0.42, 1.1, 0.42)), sdBox(p, vec3<f32>(0.42, 0.42, 1.1))));
    let struts = max(octShell, -octCut);
    let spine = sdCylinderY(p, 0.018, 1.02);

    return min(min(horizon, photonRing), min(accretion, min(cage, min(struts, spine))));
}

// MONUMENT 2 // AGON v2.0 - Panopticon Sentinel Eye & 7-Daemon Polar Citadel
fn sdfAgonSentinel(p: vec3<f32>, detail: bool) -> f32 {
    let sector = 0.8975979;
    let ang = atan2(p.z, p.x);
    let folded = ang - sector * round(ang * 1.114085);
    let rad = length(p.xz);
    let fp = vec3<f32>(cos(folded) * rad, p.y, sin(folded) * rad);
    let pillarRaw = sdBox(fp - vec3<f32>(0.82, 0.0, 0.0), vec3<f32>(0.10, 0.78, 0.095));
    let slit = sdBox(fp - vec3<f32>(0.88, 0.04, 0.0), vec3<f32>(0.07, 0.46, 0.026));
    let cap = sdBox(fp - vec3<f32>(0.82, 0.80, 0.0), vec3<f32>(0.13, 0.04, 0.12));
    let daemons = min(max(pillarRaw, -slit), cap);

    var teeth = 0.0;
    if (detail) {
        teeth = 0.026 * step(0.5, fract(ang * 3.34225));
    }
    let collarY = abs(p.y) - 0.54;
    let collars = max(
        sdCylinderY(vec3<f32>(p.x, collarY, p.z), 0.94 + teeth, 0.07),
        -sdCylinderY(vec3<f32>(p.x, collarY, p.z), 0.68, 0.14)
    );
    let plinth = sdCylinderY(p - vec3<f32>(0.0, -0.84, 0.0), 0.98, 0.07);

    let eyeHousing = max(sdBox(p, vec3<f32>(0.48, 0.36, 0.24)), -sdBox(p, vec3<f32>(0.40, 0.20, 0.30)));
    let upperBlade = sdBox(p - vec3<f32>(0.0, 0.19, 0.18), vec3<f32>(0.42, 0.07, 0.06));
    let lowerBlade = sdBox(p - vec3<f32>(0.0, -0.19, 0.18), vec3<f32>(0.42, 0.07, 0.06));
    let irisRing = sdTorus(vec3<f32>(p.x, p.z, p.y), vec2<f32>(0.18, 0.032));
    let pupilCore = sdOctahedron(p, 0.13);

    return min(min(daemons, collars), min(plinth, min(eyeHousing, min(min(upperBlade, lowerBlade), min(irisRing, pupilCore)))));
}

// MONUMENT 3 // KITHORD v14.0 - Waveguide Guitar, Helmholtz Cavity, 6 Strings & Chromagram Halo
fn sdfKithordGuitar(p: vec3<f32>, detail: bool) -> f32 {
    var fretRidge = 0.0;
    if (detail) {
        fretRidge = 0.012 * step(0.84, fract((p.y + 0.18) * 6.5));
    }
    let neck = sdBox(p - vec3<f32>(0.0, 0.16, 0.0), vec3<f32>(0.17, 0.80, 0.085 + fretRidge));
    let head = sdBox(p - vec3<f32>(0.0, 0.96, -0.02), vec3<f32>(0.22, 0.16, 0.06));
    let pegY = clamp(round((p.y - 0.96) * 11.7647), -1.0, 1.0) * 0.085;
    let pegs = sdCylinderZ(vec3<f32>(abs(p.x) - 0.27, p.y - (0.96 + pegY), p.z + 0.02), 0.026, 0.05);

    let lowerBout = sdCylinderZ(p - vec3<f32>(0.0, -0.56, -0.02), 0.50, 0.14);
    let upperBout = sdCylinderZ(p - vec3<f32>(0.0, -0.18, -0.02), 0.36, 0.13);
    let bodyBase = max(min(lowerBout, upperBout), sdBox(p - vec3<f32>(0.0, -0.44, -0.02), vec3<f32>(0.62, 0.52, 0.15)));
    let cutaway = sdCylinderZ(vec3<f32>(abs(p.x) - 0.42, p.y + 0.04, p.z), 0.18, 0.28);
    let body = max(bodyBase, -cutaway);

    let hp = p - vec3<f32>(0.0, -0.44, 0.0);
    let carvedBody = max(body, -sdCylinderZ(hp - vec3<f32>(0.0, 0.0, 0.09), 0.22, 0.16));
    let baffle = sdTorus(vec3<f32>(hp.x, hp.z + 0.05, hp.y), vec2<f32>(0.16, 0.020));
    let bridge = sdBox(p - vec3<f32>(0.0, -0.78, 0.14), vec3<f32>(0.26, 0.04, 0.04));

    let sp = p - vec3<f32>(0.0, 0.06, 0.135);
    let strIdx = clamp(floor(sp.x * 19.23077) + 0.5, -2.5, 2.5);
    let strings = sdCylinderY(vec3<f32>(sp.x - strIdx * 0.052, sp.y, sp.z), 0.0085, 0.86);

    let chP = p - vec3<f32>(0.0, 0.90, 0.0);
    var chNotch = 0.0;
    if (detail) {
        chNotch = 0.015 * step(0.55, fract(atan2(chP.y, chP.x) * 1.90986));
    }
    let halo = sdTorus(vec3<f32>(chP.x, chP.z, chP.y), vec2<f32>(0.36, 0.024 + chNotch));

    return min(min(min(neck, head), pegs), min(carvedBody, min(min(baffle, bridge), min(strings, halo))));
}

fn mapMonument(p: vec3<f32>, detail: bool) -> vec2<f32> {
    var dBase: f32;
    if (u.geometryId == 1u) {
        dBase = sdfErudiaSchwarzschild(p, detail);
    } else if (u.geometryId == 2u) {
        dBase = sdfAgonSentinel(p, detail);
    } else if (u.geometryId == 3u) {
        dBase = sdfKithordGuitar(p, detail);
    } else {
        dBase = sdfDemiarchPalace(p, detail);
    }

    if (u.sliceY < 0.995) {
        let cutY = mix(-0.98, 1.15, clamp(u.sliceY, 0.0, 1.0));
        let dCut = p.y - cutY;
        if (dCut > dBase) {
            return vec2<f32>(dCut, 2.0);
        }
    }
    return vec2<f32>(dBase, 1.0);
}

fn calcNormal(p: vec3<f32>) -> vec3<f32> {
    let e = vec2<f32>(0.0026, -0.0026);
    return normalize(
        e.xyy * mapMonument(p + e.xyy, true).x +
        e.yyx * mapMonument(p + e.yyx, true).x +
        e.yxy * mapMonument(p + e.yxy, true).x +
        e.xxx * mapMonument(p + e.xxx, true).x
    );
}

fn calcAO(p: vec3<f32>, n: vec3<f32>) -> f32 {
    let d0 = mapMonument(p + n * 0.06, false).x;
    let d1 = mapMonument(p + n * 0.20, false).x;
    let occ = (0.06 - d0) + (0.20 - d1) * 0.62;
    return clamp(1.0 - 2.6 * occ, 0.0, 1.0);
}

fn calcShadow(ro: vec3<f32>, rd: vec3<f32>) -> f32 {
    var t = 0.055;
    for (var i = 0; i < 6; i = i + 1) {
        let h = mapMonument(ro + rd * t, false).x;
        if (h < 0.0035) { return 0.22; }
        t += clamp(h, 0.065, 0.42);
        if (t > 2.5) { break; }
    }
    return 1.0;
}

fn sampleAtmosphere(ro: vec3<f32>, rd: vec3<f32>, px: vec2<u32>) -> vec3<f32> {
    if (u.stageMode == 0u) {
        return COL_VOID;
    }

    if (rd.y < -0.025) {
        let tg = (-1.04 - ro.y) / rd.y;
        if (tg > 0.0 && tg < 24.0) {
            let gp = ro + rd * tg;
            let minDim = max(min(u.resolution.x, u.resolution.y), 1.0);
            let footprint = clamp((tg * 2.415) / (minDim * max(abs(rd.y), 0.04)), 0.004, 0.50);
            let halfWidth = max(0.012, footprint * 0.55);

            let dx = abs(fract(gp.x * 1.15 + 0.5) - 0.5);
            let dz = abs(fract(gp.z * 1.15 + 0.5) - 0.5);
            let lineX = 1.0 - smoothstep(0.0, halfWidth, dx);
            let lineZ = 1.0 - smoothstep(0.0, halfWidth, dz);

            let nyquistFade = 1.0 - smoothstep(0.16, 0.44, footprint);
            let distFade = clamp(1.0 - tg * 0.04545, 0.0, 1.0);
            let intensity = max(lineX, lineZ) * distFade * nyquistFade * 0.68;

            if (intensity > bayer4(px)) {
                return COL_SIGNAL;
            }
        }
    }

    let starCell = floor(vec2<f32>(rd.x * 190.0 + rd.z * 67.0, rd.y * 210.0 - rd.z * 53.0));
    if (hash21(starCell) > 0.9968) {
        return COL_SIGNAL;
    }
    return COL_VOID;
}

@fragment
fn fs_main(@builtin(position) fragPos: vec4<f32>) -> @location(0) vec4<f32> {
    let minDim = max(min(u.resolution.x, u.resolution.y), 1.0);
    let rawUv = (fragPos.xy - 0.5 * u.resolution) / minDim;
    let uv = vec2<f32>(rawUv.x - u.offsetX, rawUv.y - u.offsetY);
    let px = vec2<u32>(fragPos.xy);

    let dist = clamp(u.zoom, 2.2, 6.0);
    var ro = vec3<f32>(0.0, 0.06, dist);
    var rd = normalize(vec3<f32>(uv.x, -uv.y, -1.95));

    let cp = u.cosPitch;
    let sp = u.sinPitch;
    let cy = u.cosYaw;
    let sy = u.sinYaw;
    ro = vec3<f32>(ro.x, cp * ro.y - sp * ro.z, sp * ro.y + cp * ro.z);
    rd = vec3<f32>(rd.x, cp * rd.y - sp * rd.z, sp * rd.y + cp * rd.z);
    ro = vec3<f32>(cy * ro.x - sy * ro.z, ro.y, sy * ro.x + cy * ro.z);
    rd = normalize(vec3<f32>(cy * rd.x - sy * rd.z, rd.y, sy * rd.x + cy * rd.z));

    // Tight per-monument AABB + dynamic sliceY clipping (rejects ~75-85% of empty rays in 6 ALU ops)
    var bMin = vec3<f32>(-1.12, -0.96, -0.92);
    var bMax = vec3<f32>( 1.12,  0.88,  0.92);
    if (u.geometryId == 1u) {
        bMin = vec3<f32>(-1.04, -1.06, -1.04);
        bMax = vec3<f32>( 1.04,  1.06,  1.04);
    } else if (u.geometryId == 2u) {
        bMin = vec3<f32>(-1.02, -0.94, -1.02);
        bMax = vec3<f32>( 1.02,  0.88,  1.02);
    } else if (u.geometryId == 3u) {
        bMin = vec3<f32>(-0.66, -1.10, -0.42);
        bMax = vec3<f32>( 0.66,  1.30,  0.42);
    }
    if (u.sliceY < 0.995) {
        let cutTop = mix(-0.98, 1.15, clamp(u.sliceY, 0.0, 1.0)) + 0.025;
        bMax.y = min(bMax.y, cutTop);
    }

    let bounds = intersectAABB(ro, rd, bMin, bMax);
    var hit = false;
    var mat = 0.0;
    var t = bounds.x;

    // Over-relaxed sphere tracing (Keinert et al. omega=1.38 with safe step-back)
    if (bounds.y > 0.0) {
        var omega = 1.38;
        var prevRadius = 0.0;
        var stepLength = 0.0;
        for (var i = 0; i < 28; i = i + 1) {
            let res = mapMonument(ro + rd * t, false);
            let r = res.x;
            let sorFail = omega > 1.0 && (r + prevRadius) < stepLength;
            if (sorFail) {
                stepLength -= omega * stepLength;
                omega = 1.0;
            } else {
                stepLength = r * omega;
            }
            prevRadius = r;
            if (!sorFail && r < 0.0030 + t * 0.0008) {
                hit = true;
                mat = res.y;
                break;
            }
            t += stepLength;
            if (t > bounds.y) { break; }
        }
    }

    if (!hit) {
        let bg = sampleAtmosphere(ro, rd, px);
        if (u.renderMode == 2u) {
            let l = dot(bg, vec3<f32>(0.299, 0.587, 0.114));
            return vec4<f32>(vec3<f32>(select(0.0, 0.14, l > 0.5)), 1.0);
        }
        return vec4<f32>(bg, 1.0);
    }

    let p = ro + rd * t;

    if (mat > 1.5) {
        let wallDist = abs(mapMonument(p - vec3<f32>(0.0, 0.015, 0.0), false).x);
        if (wallDist < 0.032) { return vec4<f32>(COL_CRITICAL, 1.0); }
        let grid = abs(fract(p.xz * 8.0) - 0.5);
        let isGrid = step(0.45, max(grid.x, grid.y));
        return vec4<f32>(select(COL_VOID, COL_SIGNAL, isGrid > 0.5), 1.0);
    }

    let n = calcNormal(p);
    let keyDir = vec3<f32>(0.5313, 0.7198, 0.4456);
    let ao = calcAO(p, n);
    let sh = calcShadow(p + n * 0.008, keyDir);
    let diff = clamp(dot(n, keyDir), 0.0, 1.0) * sh;
    let ndotv = clamp(1.0 - abs(dot(n, -rd)), 0.0, 1.0);
    let rim = ndotv * ndotv * ndotv;
    let luma = clamp((0.06 + diff * 0.84) * ao + rim * 0.34, 0.0, 1.0);

    if (u.renderMode == 2u) {
        return vec4<f32>(vec3<f32>(luma), 1.0);
    }

    if (u.renderMode == 1u) {
        let crevice = 1.0 - ao;
        return vec4<f32>(select(COL_VOID, COL_SIGNAL, ndotv > 0.60 || crevice > 0.56), 1.0);
    }

    return vec4<f32>(select(COL_VOID, COL_SIGNAL, luma > bayer4(px)), 1.0);
}
