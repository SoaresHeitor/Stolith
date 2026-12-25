/**
 * STOLITH v6.2 - Runtime Evidence Manifest & Sync Utility.
 * Documents all 14 verified /evidence/*.webp captures in public/evidence/.
 *   - 11 automated PNG->WebP audit captures synced from sibling local workspaces (set PROJECTS_DIR to override parent directory).
 *   - 3 static/live runtime captures preserved directly in public/evidence/ (Erudia live web + AGON boot terminal).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

interface EvidenceSource {
  src: string;
  out: string;
  resolution: string;
  origin: string;
}

const PROJECTS_DIR = path.resolve(process.env.PROJECTS_DIR ?? '..');

const SYNC_SOURCES: readonly EvidenceSource[] = [
  {
    src: path.join(PROJECTS_DIR, 'DemiarchNative/screenshots_codex_audit/25_palace_grand_nave.png'),
    out: 'demiarch-palace-nave.webp',
    resolution: '1280x720',
    origin: 'DemiarchNative v33.0 local audit',
  },
  {
    src: path.join(PROJECTS_DIR, 'DemiarchNative/screenshots_codex_audit/07_dual_monolith_collision_free_dock.png'),
    out: 'demiarch-dual-monoliths.webp',
    resolution: '1280x720',
    origin: 'DemiarchNative v33.0 local audit',
  },
  {
    src: path.join(PROJECTS_DIR, 'DemiarchNative/screenshots_codex_audit/04_modular_command_windows_all.png'),
    out: 'demiarch-command-hud.webp',
    resolution: '1280x720',
    origin: 'DemiarchNative v33.0 local audit',
  },
  {
    src: path.join(PROJECTS_DIR, 'DemiarchNative/screenshots_codex_audit/18_monolith_1bit_brutalist_shader.png'),
    out: 'demiarch-1bit-shader.webp',
    resolution: '1280x720',
    origin: 'DemiarchNative v33.0 local audit',
  },
  {
    src: path.join(PROJECTS_DIR, 'DemiarchNative/screenshots_codex_audit/06_monolith_focus_2d_ui_mesh.png'),
    out: 'demiarch-focus-2d.webp',
    resolution: '1280x720',
    origin: 'DemiarchNative v33.0 local audit',
  },
  {
    src: path.join(PROJECTS_DIR, 'DemiarchNative/screenshots_codex_audit/27_palace_sky_observatory.png'),
    out: 'demiarch-sky-observatory.webp',
    resolution: '1280x720',
    origin: 'DemiarchNative v33.0 local audit',
  },
  {
    src: path.join(PROJECTS_DIR, 'Kithord/exports/audit-shots/12-studio-full-cockpit.png'),
    out: 'kithord-cockpit.webp',
    resolution: '1280x800',
    origin: 'Kithord v14.0 local audit',
  },
  {
    src: path.join(PROJECTS_DIR, 'Kithord/exports/audit-shots/03-studio-pov-prs-ascii.png'),
    out: 'kithord-ascii.webp',
    resolution: '1280x800',
    origin: 'Kithord v14.0 local audit',
  },
  {
    src: path.join(PROJECTS_DIR, 'Kithord/exports/audit-shots/02-studio-pov-prs-pbr.png'),
    out: 'kithord-prs-hands.webp',
    resolution: '1280x800',
    origin: 'Kithord v14.0 local audit',
  },
  {
    src: path.join(PROJECTS_DIR, 'Kithord/exports/audit-shots/04-studio-front-acoustic-12str.png'),
    out: 'kithord-acoustic-12str.webp',
    resolution: '1280x800',
    origin: 'Kithord v14.0 local audit',
  },
  {
    src: path.join(PROJECTS_DIR, 'Kithord/exports/audit-shots/10-studio-xray-fretboard.png'),
    out: 'kithord-xray.webp',
    resolution: '1280x800',
    origin: 'Kithord v14.0 local audit',
  },
];

// Preserved captures checked in directly without external workspace re-export:
//   12. erudia-ingress-void.webp   (1280x720) - Live deployment capture from https://erudia.vercel.app
//   13. erudia-signal-reveal.webp  (1280x720) - Live deployment capture from https://erudia.vercel.app
//   14. agon-boot-terminal.webp    (1280x720) - Compiled AGON v2.0 kernel boot sequence capture
const PRESERVED_CAPTURES: readonly { out: string; resolution: string; origin: string }[] = [
  { out: 'erudia-ingress-void.webp', resolution: '1280x720', origin: 'https://erudia.vercel.app (live web)' },
  { out: 'erudia-signal-reveal.webp', resolution: '1280x720', origin: 'https://erudia.vercel.app (live web)' },
  { out: 'agon-boot-terminal.webp', resolution: '1280x720', origin: 'AGON v2.0 compiled boot capture' },
];

const outDir = path.resolve('public/evidence');
fs.mkdirSync(outDir, { recursive: true });

for (const item of SYNC_SOURCES) {
  if (!fs.existsSync(item.src)) {
    console.warn(`[SKIP] Missing source: ${item.src}`);
    continue;
  }
  const dest = path.join(outDir, item.out);
  execFileSync('python3', [
    '-c',
    `from PIL import Image; im=Image.open(${JSON.stringify(item.src)}).convert('RGB'); im.resize((1280,int(im.height*1280/im.width)),Image.LANCZOS).save(${JSON.stringify(dest)},'WEBP',quality=82,method=6) if im.width>1280 else im.save(${JSON.stringify(dest)},'WEBP',quality=82,method=6)`,
  ]);
  const kb = Math.round(fs.statSync(dest).size / 1024);
  console.log(`[SYNC] ${item.out} (${item.resolution}, ${kb} KB) - ${item.origin}`);
}

for (const item of PRESERVED_CAPTURES) {
  const dest = path.join(outDir, item.out);
  if (!fs.existsSync(dest)) {
    console.warn(`[MISSING] Preserved capture missing: ${item.out}`);
    continue;
  }
  const kb = Math.round(fs.statSync(dest).size / 1024);
  console.log(`[KEEP] ${item.out} (${item.resolution}, ${kb} KB) - ${item.origin}`);
}

console.log(`[EVIDENCE] ${SYNC_SOURCES.length + PRESERVED_CAPTURES.length} total captures documented.`);
