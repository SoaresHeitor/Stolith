/**
 * STOLITH v6.0 Hegemony Doctrine Specification (STOLITH-V6-001 .. STOLITH-V6-010).
 * Single source of truth for /vault doctrine section, /llms.txt, Air-Gap export, and semantic index.
 */
export interface DoctrineInvariant {
  code: string;
  title: string;
  summary: string;
  enforcement: string;
}

export const STOLITH_INVARIANTS: readonly DoctrineInvariant[] = [
  {
    code: 'STOLITH-V6-001',
    title: 'Exact Sovereign Hierarchy',
    summary:
      'SOVEREIGN_SUITE executes strictly in rank order: 1. demiarch-native (Apex Flagship) -> 2. erudia-os (Bedrock) -> 3. agon-v2 (Bedrock) -> 4. kithord-v2 (Studio). On /, #01 DemiarchNative v33.0 commands full-width supremacy above the 3-column cascade.',
    enforcement: 'scripts/stolith_ascension_gauntlet.ts (Tier 2) + src/data/sovereignSuite.ts',
  },
  {
    code: 'STOLITH-V6-002',
    title: 'Absolute Honesty - Zero Fabricated URLs, Digests, or Media',
    summary:
      'All four repositories are private vaults. Zero fabricated GitHub links, fake release downloads, public git clone commands, or placeholder SHA-256 digests. Only verified live deployments https://erudia.vercel.app and https://kithord.vercel.app, physically present /releases/ binaries, and verified real /evidence/*.webp captures are linked.',
    enforcement: 'src/core/manifest.schema.ts + Gauntlet Tier 1 & Tier 2',
  },
  {
    code: 'STOLITH-V6-003',
    title: 'Four Faithful Bespoke 3D Monuments',
    summary:
      'Every project owns a unique parametric SDF monument mirroring its live architecture (Demiarch Palace & Dual Monoliths, Erudia Schwarzschild Core, AGON Sentinel Eye Citadel, Kithord Waveguide Guitar) with 4-step SDF AO, 16-step hard cast shadows, and #FF0000 cross-section laser cut matching across Tier-0 WebGPU, Tier-1 WebGL2, and Tier-2 Isometric SVG.',
    enforcement: 'lith_slicer.wgsl + webglFallback.ts + isometricSvg.ts + Gauntlet Tier 2',
  },
  {
    code: 'STOLITH-V6-004',
    title: 'Real 2-Pass WebGPU Engine & Zero-Leak Interactive Control',
    summary:
      'lithicWorker.ts runs in OffscreenCanvas Web Worker with 1.6s arrival sweep -> 0 FPS idle halt, optional [ORBIT: AUTO / LOCK] toggle, live ResizeObserver, real 2-pass GPUTexture -> sobel_ascii.wgsl, and full geometryId + doctrineCritical sync across WebGPU and WebGL2.',
    enforcement: 'src/engine/lithicWorker.ts + src/components/SpecimenViewport.astro',
  },
  {
    code: 'STOLITH-V6-005',
    title: 'Strict 1-Bit Swiss-Brutalist Aesthetic',
    summary:
      'Strictly 4 chromatic channels: #050505 Void, #FFFFFF Signal (100% / 78% / 46% / 16% luminance tiers), #FF0000 Critical/Cut Laser, and #FFB900 Vector (prohibited inside doctrineCritical nodes erudia-os and agon-v2). Zero rounded corners, shadows, or blur.',
    enforcement: 'src/styles/imperial.css + Gauntlet Tier 1',
  },
  {
    code: 'STOLITH-V6-006',
    title: '100% Local-First, Zero-Server Purity',
    summary:
      'Zero Cloudflare, zero Supabase SDK/SQL/env leaks, zero external font CDNs. Europe/Paris circadian clock (21:30–05:30 Citadel Blackout) evaluates locally via src/core/localClockBeacon.ts.',
    enforcement: 'Gauntlet Tier 1 + src/core/localClockBeacon.ts',
  },
  {
    code: 'STOLITH-V6-007',
    title: '4-Route Consolidation & Instant Scannability',
    summary:
      'Exact 4 routes: / (Apex Hierarchy Index + Live Monumental 3D Hero), /projects (3D Monument Chamber + Sortable Spec Matrix), /node/[slug] (+ .json, 65/35 Dossier + Sticky Access Rail + Click-to-Slice), and /vault (Access Matrix, Spec-Pack ZIP, Drop Verifier, Ledger, Doctrine & Air-Gap Export).',
    enforcement: 'src/pages/ topology + build verification',
  },
  {
    code: 'STOLITH-V6-008',
    title: 'Honest Offline Proving Grounds',
    summary:
      'DemiarchNative v33.0 (demiarch-fastnoise-wasm) and Kithord v14.0 (kithord-dsp-audioworklet) run strictly inside cross-origin isolated iframes (sandbox="allow-scripts", no allow-same-origin, CSP default-src \'none\').',
    enforcement: 'src/components/ProvingGroundFrame.astro',
  },
  {
    code: 'STOLITH-V6-009',
    title: 'Efficiency & Zero Inline Payload Bloat',
    summary:
      'Core JS < 20 KB gzip, 3D Worker < 45 KB gzip, lazy-loaded DOM-safe CommandMatrix (zero innerHTML). Air-Gap HTML snapshot compiles dynamically on click without duplicated inline HTML payloads.',
    enforcement: 'Gauntlet Tier 3 + src/pages/vault.astro',
  },
  {
    code: 'STOLITH-V6-010',
    title: 'Repo Hygiene & Anti-Slop Gauntlet',
    summary:
      'AGENTS.md, CLAUDE.md, .gitignore, and .planning docs stay synchronized to v6.2. Every build passes npm run check && npm run build && npm test && npm run gauntlet with exit 0.',
    enforcement: 'scripts/stolith_ascension_gauntlet.ts + Vitest',
  },
];
