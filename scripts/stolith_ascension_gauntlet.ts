import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { SOVEREIGN_SUITE } from '../src/data/sovereignSuite';
import { verifyStolithLedgerChain, type LedgerBlock } from '../src/core/ledgerVerifier';

const EXPECTED_HIERARCHY = ['demiarch-native', 'erudia-os', 'agon-v2', 'kithord-v2'] as const;
const MAX_ROUTE_INITIAL_JS_GZIP = 12 * 1024; // Tightened per-route ceiling: 12 KB gzip
const MAX_WORKER_JS_GZIP = 45 * 1024;

const FORBIDDEN_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  { label: 'ROUNDED_TAILWIND_CLASS', regex: /\brounded-(sm|md|lg|xl|2xl|3xl|full)\b/g },
  { label: 'VILLAGE_DROP_SHADOW', regex: /\bshadow-(sm|md|lg|xl|2xl)\b/g },
  { label: 'GLASSMORPHISM_BLUR', regex: /\bbackdrop-blur\b/g },
  { label: 'SLATE_OR_PASTEL_BG', regex: /\bbg-(slate|gray|zinc|neutral|emerald|sky|blue|indigo|purple)-/g },
  { label: 'NON_ZERO_BORDER_RADIUS', regex: /border-radius\s*:\s*(?!\s*0(?:px|rem|em|%)?(?:\s*!important)?\s*[;}])/g },
  { label: 'GOOGLE_FONTS_CDN_LEAK', regex: /fonts\.googleapis\.com/g },
  { label: 'SERVER_INFRA_LEAK', regex: /@supabase\/supabase-js|@cloudflare\/|public_stolith_beacon|SUPABASE_ANON_KEY|cdn\.stolith\.org|mcp\.stolith\.org/g },
  { label: 'FABRICATED_PRIVATE_GITHUB_URL', regex: /github\.com\/heitorfss\/(DemiarchNative|Erudia|AGON|Kithord)/gi },
  { label: 'AI_SLOP_OR_FICTIONAL_REPO', regex: /Precision Systems,\s*Engines|ioi-crucible|Crucible-Archive|Unsealed \(upstream\)/g },
];

// STOLITH IP PROTECTION: Secrets, filenames, build pipelines, seals, and internal hashes that MUST NEVER enter public/ or dist/.
const FORBIDDEN_PUBLIC_IP_LEAKS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  { label: 'INTERNAL_SOURCE_FILENAME', regex: /\b(NeuralCore\.tsx|sentinelEyeRenderer\.ts|aegis\.rs|ulysses\.rs|watchdog\.rs|omni\.rs|chronos\.rs|forensics\.rs|event_coalescer\.rs|demiarch_compositor\.dll|kithord_dsp\.wasm|kithord_amt\.wasm|native_ascension_gauntlet\.ts|Demiarch_substrate\/Cargo\.toml|rust\/Cargo\.toml)\b/g },
  { label: 'INTERNAL_BUILD_COMMAND', regex: /(cargo build --manifest-path|npm run tauri:android:build|npm run tauri build|pnpm run build:wasm|cd Erudia &&|cd AGON &&|cd Kithord &&)/g },
  { label: 'INTERNAL_SECRET_CONSTANT_OR_SEAL', regex: /\b(SEA_LEVEL\s*=\s*38|I ACCEPT THE ARCHITECTURE|contract_submitted|safe_ffi!|ManuallyDrop|oracle-analysis|path-split|PRD-5\.0 Chameleon)\b/g },
  { label: 'INTERNAL_COMMIT_REF_LEAK', regex: /\b(1b2a681|6786ff2|1d906c3|30767cc3)\b/g },
  { label: 'PRIVATE_LOCAL_BUILD_FIELD_LEAK', regex: /"localBuildCommands"\s*:|"commitRef"\s*:/g },
];

function walkFiles(dir: string, exts: Set<string>, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, exts, out);
    else if (exts.has(path.extname(entry.name))) out.push(full);
  }
  return out;
}

function resolveDistInternalPath(distDir: string, urlPath: string): boolean {
  const clean = urlPath.split('#')[0]!.split('?')[0]!;
  if (!clean || clean === '/') return fs.existsSync(path.join(distDir, 'index.html'));
  const rel = clean.replace(/^\//, '');
  return (
    fs.existsSync(path.join(distDir, rel)) ||
    fs.existsSync(path.join(distDir, rel, 'index.html')) ||
    fs.existsSync(path.join(distDir, `${rel}.html`))
  );
}

async function runGauntlet(): Promise<void> {
  const failures: string[] = [];

  // TIER 1: ZERO-SERVER, 1-BIT PALETTE, DOC PARITY & ANTI-SLOP PURITY
  for (const forbiddenDir of ['workers', 'supabase']) {
    if (fs.existsSync(path.resolve(forbiddenDir))) {
      failures.push(`[TIER-1 FRACTURE] Forbidden server directory present: ${forbiddenDir}/`);
    }
  }

  for (const doc of ['AGENTS.md', 'CLAUDE.md']) {
    const txt = fs.readFileSync(path.resolve(doc), 'utf8');
    if (txt.includes('ioi-crucible') || txt.includes('STOLITH v5.0')) {
      failures.push(`[TIER-1 FRACTURE] Stale v5.0 directive rot detected in ${doc}`);
    }
  }

  const srcFiles = walkFiles(path.resolve('src'), new Set(['.astro', '.tsx', '.ts', '.css', '.svelte']));
  const scriptFiles = walkFiles(path.resolve('scripts'), new Set(['.ts']));
  const allConsumerText = [...srcFiles, ...scriptFiles].map((f) => fs.readFileSync(f, 'utf8')).join('\n');

  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    for (const rule of FORBIDDEN_PATTERNS) {
      if (rule.regex.test(content)) {
        failures.push(`[TIER-1 FRACTURE] ${rule.label} in ${path.relative(process.cwd(), file)}`);
      }
      rule.regex.lastIndex = 0;
    }
  }

  // Zero Dead Modules inside src/core/
  for (const coreFile of walkFiles(path.resolve('src/core'), new Set(['.ts']))) {
    const stem = path.basename(coreFile, '.ts');
    const importRe = new RegExp(`['"][^'"]*\\b${stem}(?:\\.ts)?['"]`);
    if (!importRe.test(allConsumerText)) {
      failures.push(`[TIER-1 FRACTURE] Orphaned dead core module: src/core/${stem}.ts`);
    }
  }

  // TIER 2: EXACT HIERARCHY, EVIDENCE INTEGRITY & ALL 4 BESPOKE MONUMENTS
  const actualIds = SOVEREIGN_SUITE.map((n) => n.id);
  if (JSON.stringify(actualIds) !== JSON.stringify(EXPECTED_HIERARCHY)) {
    failures.push(`[TIER-2 FRACTURE] Hierarchy breach: ${actualIds.join(' -> ')}`);
  }

  for (const node of SOVEREIGN_SUITE) {
    for (const ev of node.evidence) {
      const evDisk = path.resolve('public', ev.src.replace(/^\//, ''));
      if (!fs.existsSync(evDisk) || fs.statSync(evDisk).size < 1024) {
        failures.push(`[TIER-2 FRACTURE] Missing or empty evidence image: ${evDisk}`);
      }
    }
    for (const art of node.artifacts) {
      if (art.kind === 'LOCAL_STAGED_BINARY') {
        const diskPath = path.resolve('public', art.href.replace(/^\//, ''));
        if (!fs.existsSync(diskPath)) {
          failures.push(`[TIER-2 FRACTURE] Missing staged local binary: ${diskPath}`);
        } else if (art.verifiedSha256) {
          const actualSha = crypto.createHash('sha256').update(fs.readFileSync(diskPath)).digest('hex');
          if (actualSha !== art.verifiedSha256) {
            failures.push(`[TIER-2 FRACTURE] SHA-256 mismatch for ${art.href}`);
          }
        }
      } else if (art.kind === 'GATED_BETA_PACKAGE') {
        if (art.href !== '#request-beta' || !art.verifiedSha256) {
          failures.push(`[TIER-2 FRACTURE] Invalid GATED_BETA_PACKAGE contract on ${node.id}`);
        }
        const leakedPublicPath = path.resolve('public/releases', art.filename);
        if (fs.existsSync(leakedPublicPath)) {
          failures.push(`[IP-LEAK FRACTURE] Gated beta package must NOT exist in public/releases/: ${art.filename}`);
        }
      }
    }
  }

  const lithWgsl = fs.readFileSync(path.resolve('src/engine/shaders/lith_slicer.wgsl'), 'utf8');
  const workerSrc = fs.readFileSync(path.resolve('src/engine/lithicWorker.ts'), 'utf8');
  for (const fnName of ['sdfDemiarchPalace', 'sdfErudiaSchwarzschild', 'sdfAgonSentinel', 'sdfKithordGuitar', 'calcAO', 'calcShadow']) {
    if (!lithWgsl.includes(fnName)) failures.push(`[TIER-2 FRACTURE] Missing SDF/lighting symbol in lith_slicer.wgsl: ${fnName}`);
  }
  for (const shaderFile of walkFiles(path.resolve('src/engine/shaders'), new Set(['.wgsl']))) {
    const base = path.basename(shaderFile);
    const code = fs.readFileSync(shaderFile, 'utf8');
    if (!workerSrc.includes(base)) failures.push(`[TIER-2 FRACTURE] Dead unimported shader: ${base}`);
    if (!code.includes('@vertex') || !code.includes('@fragment')) failures.push(`[TIER-2 FRACTURE] Incomplete entrypoints in ${base}`);
  }

  // IP PROTECTION AUDIT: ensure zero proprietary internals leak into public/ artifacts
  for (const pubFile of walkFiles(path.resolve('public'), new Set(['.json', '.txt', '.js', '.html']))) {
    const content = fs.readFileSync(pubFile, 'utf8');
    for (const rule of FORBIDDEN_PUBLIC_IP_LEAKS) {
      if (rule.regex.test(content)) {
        failures.push(`[IP-LEAK FRACTURE] ${rule.label} in ${path.relative(process.cwd(), pubFile)}`);
      }
      rule.regex.lastIndex = 0;
    }
  }

  // TIER 3: PER-ROUTE INITIAL JS CEILING (< 12KB GZIP) & ZERO BROKEN INTERNAL LINKS IN DIST/
  const distDir = path.resolve('dist');
  if (fs.existsSync(distDir)) {
    for (const distTextFile of walkFiles(distDir, new Set(['.html', '.json', '.txt']))) {
      const content = fs.readFileSync(distTextFile, 'utf8');
      for (const rule of FORBIDDEN_PUBLIC_IP_LEAKS) {
        if (rule.regex.test(content)) {
          failures.push(`[IP-LEAK FRACTURE] ${rule.label} in ${path.relative(process.cwd(), distTextFile)}`);
        }
        rule.regex.lastIndex = 0;
      }
    }
    const gzipCache = new Map<string, number>();
    const gzipOf = (absPath: string): number => {
      const hit = gzipCache.get(absPath);
      if (hit !== undefined) return hit;
      const gz = zlib.gzipSync(fs.readFileSync(absPath)).length;
      gzipCache.set(absPath, gz);
      return gz;
    };

    for (const f of walkFiles(path.join(distDir, '_astro'), new Set(['.js']))) {
      if (path.basename(f).includes('lithicWorker')) {
        const gz = gzipOf(f);
        if (gz > MAX_WORKER_JS_GZIP) failures.push(`[TIER-3 FRACTURE] 3D Worker exceeds 45KB gzip (${gz} B)`);
      }
    }

    for (const htmlFile of walkFiles(distDir, new Set(['.html']))) {
      const html = fs.readFileSync(htmlFile, 'utf8');
      const relHtml = path.relative(distDir, htmlFile);

      // Per-route module script budget
      let routeInitialGzip = 0;
      const seenScripts = new Set<string>();
      for (const m of html.matchAll(/<script[^>]+src="(\/_astro\/[^"]+\.js)"/g)) {
        const scriptPath = m[1]!;
        if (seenScripts.has(scriptPath)) continue;
        seenScripts.add(scriptPath);
        const abs = path.join(distDir, scriptPath.replace(/^\//, ''));
        if (!fs.existsSync(abs)) {
          failures.push(`[TIER-3 FRACTURE] Missing script asset ${scriptPath} referenced in ${relHtml}`);
        } else {
          routeInitialGzip += gzipOf(abs);
        }
      }
      if (routeInitialGzip > MAX_ROUTE_INITIAL_JS_GZIP) {
        failures.push(`[TIER-3 FRACTURE] Route ${relHtml} initial JS exceeds 12KB gzip (${routeInitialGzip} B)`);
      }

      // Zero broken internal links & media references
      for (const m of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
        const target = m[1]!;
        if (target.startsWith('//')) continue;
        if (!resolveDistInternalPath(distDir, target)) {
          failures.push(`[TIER-3 FRACTURE] Broken internal target "${target}" in ${relHtml}`);
        }
      }
    }
  }

  // TIER 4: LOCAL SHA-256 PROOF-OF-WORK LEDGER INTEGRITY
  const ledgerPath = path.resolve('.ledger/events.jsonl');
  if (fs.existsSync(ledgerPath)) {
    const blocks = fs.readFileSync(ledgerPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as LedgerBlock);
    const report = await verifyStolithLedgerChain(blocks);
    if (!report.verified) {
      failures.push(`[TIER-4 FRACTURE] Ledger broken at block #${report.fractureAtBlock}: ${report.reason}`);
    }
  }

  if (failures.length > 0) {
    console.error('\n=== STOLITH v6.2 ASCENSION GAUNTLET: VETOED ===');
    for (const f of failures) console.error(`  ${f}`);
    process.exit(1);
  }

  console.log(`[GAUNTLET v6.2 PASSED] 4 BESPOKE MONUMENTS // PER-ROUTE JS <=12KB // 0 BROKEN LINKS // 0 DEAD MODULES.`);
}

void runGauntlet();
