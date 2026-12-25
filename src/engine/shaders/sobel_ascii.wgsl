// STOLITH v6.0 - Complete Pass-2 Procedural 5x5 Bitmask ASCII + 3x3 Sobel Edge Post-Shader
// Zero font textures required. Strictly outputs #050505 (Void), #FFFFFF (Signal), #FF0000 (Cut Laser).
struct AsciiUniforms {
    resolution: vec2<f32>,
    cellSize: f32,
    edgeThreshold: f32,
};

@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var srcSampler: sampler;
@group(0) @binding(2) var<uniform> u: AsciiUniforms;

const COL_VOID     = vec3<f32>(0.0196, 0.0196, 0.0196); // #050505
const COL_SIGNAL   = vec3<f32>(1.0000, 1.0000, 1.0000); // #FFFFFF
const COL_CRITICAL = vec3<f32>(1.0000, 0.0000, 0.0000); // #FF0000

const RAMP_GLYPHS = array<u32, 8>(
    0x00000000u, // ' '
    0x00020000u, // '.'
    0x00020080u, // ':'
    0x00003800u, // '-'
    0x00023880u, // '+'
    0x00AFAC0Au, // '#'
    0x01555555u, // dense 5x5 dither matrix
    0x01FFFFFFu  // solid block
);

const GLYPH_EDGE_H   : u32 = 0x00007C00u; // '-'
const GLYPH_EDGE_V   : u32 = 0x00421084u; // '|'
const GLYPH_EDGE_FWD : u32 = 0x00111110u; // '/'
const GLYPH_EDGE_BCK : u32 = 0x01041041u; // '\'

@vertex
fn vs_ascii(@builtin(vertex_index) idx: u32) -> @builtin(position) vec4<f32> {
    var pos = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -1.0),
        vec2<f32>( 3.0, -1.0),
        vec2<f32>(-1.0,  3.0)
    );
    return vec4<f32>(pos[idx], 0.0, 1.0);
}

fn sampleLuma(uv: vec2<f32>) -> f32 {
    let c = textureSampleLevel(srcTex, srcSampler, clamp(uv, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb;
    return dot(c, vec3<f32>(0.299, 0.587, 0.114));
}

fn evalGlyphBit(mask: u32, localUV: vec2<f32>) -> f32 {
    if (localUV.x < 0.125 || localUV.x >= 0.875 || localUV.y < 0.125 || localUV.y >= 0.875) {
        return 0.0;
    }
    let gx = u32(clamp(floor((localUV.x - 0.125) / 0.75 * 5.0), 0.0, 4.0));
    let gy = u32(clamp(floor((localUV.y - 0.125) / 0.75 * 5.0), 0.0, 4.0));
    return f32((mask >> (gy * 5u + gx)) & 1u);
}

@fragment
fn fs_ascii(@builtin(position) fragPos: vec4<f32>) -> @location(0) vec4<f32> {
    let cellCoord = floor(fragPos.xy / u.cellSize);
    let cellCenterUV = ((cellCoord + 0.5) * u.cellSize) / max(u.resolution, vec2<f32>(1.0));
    let localUV = fract(fragPos.xy / u.cellSize);
    let texel = (u.cellSize * 0.5) / max(u.resolution, vec2<f32>(1.0));

    let centerSample = textureSampleLevel(srcTex, srcSampler, clamp(cellCenterUV, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb;
    let isCriticalCut = (centerSample.r > 0.82 && centerSample.g < 0.18 && centerSample.b < 0.18);

    let tl = sampleLuma(cellCenterUV + vec2<f32>(-texel.x, -texel.y));
    let tc = sampleLuma(cellCenterUV + vec2<f32>(     0.0, -texel.y));
    let tr = sampleLuma(cellCenterUV + vec2<f32>( texel.x, -texel.y));
    let ml = sampleLuma(cellCenterUV + vec2<f32>(-texel.x,      0.0));
    let mc = sampleLuma(cellCenterUV);
    let mr = sampleLuma(cellCenterUV + vec2<f32>( texel.x,      0.0));
    let bl = sampleLuma(cellCenterUV + vec2<f32>(-texel.x,  texel.y));
    let bc = sampleLuma(cellCenterUV + vec2<f32>(     0.0,  texel.y));
    let br = sampleLuma(cellCenterUV + vec2<f32>( texel.x,  texel.y));

    let gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
    let gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
    let gradMag = length(vec2<f32>(gx, gy));

    var mask: u32 = 0u;
    if (gradMag > u.edgeThreshold) {
        let angle = abs(atan2(gy, gx));
        if (angle < 0.39 || angle > 2.75) {
            mask = GLYPH_EDGE_V;
        } else if (angle > 1.18 && angle < 1.96) {
            mask = GLYPH_EDGE_H;
        } else if ((gx * gy) > 0.0) {
            mask = GLYPH_EDGE_FWD;
        } else {
            mask = GLYPH_EDGE_BCK;
        }
    } else {
        var ramp = RAMP_GLYPHS;
        let idx = u32(clamp(floor(mc * 7.999), 0.0, 7.0));
        mask = ramp[idx];
    }

    let lit = evalGlyphBit(mask, localUV);
    let fg = select(COL_SIGNAL, COL_CRITICAL, isCriticalCut);
    return vec4<f32>(select(COL_VOID, fg, lit > 0.5), 1.0);
}
