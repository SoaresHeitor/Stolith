import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluateParisCircadian } from '../src/core/localClockBeacon';
import { ARCHITECT_PROFILE } from '../src/data/architect';

describe('STOLITH v6.0 Local-First Purity, Routes, Architect Credentials & Air-Gap Hygiene', () => {
  it('verifies legacy server directories, orphaned modules, and redundant routes are liquidated', () => {
    expect(fs.existsSync(path.resolve('workers'))).toBe(false);
    expect(fs.existsSync(path.resolve('supabase'))).toBe(false);
    expect(fs.existsSync(path.resolve('scripts/ingest_manifests.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve('src/core/faultDetector.ts'))).toBe(false);
    expect(fs.existsSync(path.resolve('src/pages/strata.astro'))).toBe(false);
    expect(fs.existsSync(path.resolve('src/pages/ledger.astro'))).toBe(false);
    expect(fs.existsSync(path.resolve('src/pages/doctrine.astro'))).toBe(false);
    expect(fs.existsSync(path.resolve('src/pages/nexus.astro'))).toBe(false);
    expect(fs.existsSync(path.resolve('src/pages/stack'))).toBe(false);
  });

  it('verifies AGENTS.md and CLAUDE.md share v6.2 parity and sw.js bounds /_astro/ cache', () => {
    const agents = fs.readFileSync(path.resolve('AGENTS.md'), 'utf8');
    const claude = fs.readFileSync(path.resolve('CLAUDE.md'), 'utf8');
    for (const doc of [agents, claude]) {
      expect(doc).toContain('STOLITH v6.2');
      expect(doc).toContain('DEMIARCH NATIVE v33.0');
      expect(doc).toContain('KITHORD v14.0');
      expect(doc).not.toContain('ioi-crucible');
      expect(doc).not.toContain('STOLITH v5.0');
    }

    const sw = fs.readFileSync(path.resolve('public/sw.js'), 'utf8');
    expect(sw).toContain('stolith-v6-2-static');
    expect(sw).toContain('MAX_ASTRO_CACHE_ENTRIES = 40');
    expect(sw).toContain('pruneAstroCache');
  });

  it('verifies consolidated 4-route topology and public contact metadata', () => {
    expect(fs.existsSync(path.resolve('src/pages/index.astro'))).toBe(true);
    expect(fs.existsSync(path.resolve('src/pages/projects.astro'))).toBe(true);
    expect(fs.existsSync(path.resolve('src/pages/node/[slug].astro'))).toBe(true);
    expect(fs.existsSync(path.resolve('src/pages/node/[slug].json.ts'))).toBe(true);
    expect(fs.existsSync(path.resolve('src/pages/vault.astro'))).toBe(true);

    expect(ARCHITECT_PROFILE.name).toBe('Heitor Soares Silva');
    expect(ARCHITECT_PROFILE.email).toBe('system.erudia@gmail.com');
  });

  it('verifies vault.astro builds Air-Gap HTML dynamically without duplicated inline script payload', () => {
    const vaultSrc = fs.readFileSync(path.resolve('src/pages/vault.astro'), 'utf8');
    expect(vaultSrc).not.toContain('id="airgap-html-data"');
    expect(vaultSrc).toContain('buildAirGapSnapshotHtml');
  });

  it('evaluates Europe/Paris Citadel Blackout window (21:30–05:30) accurately', () => {
    const active = evaluateParisCircadian(new Date('2026-12-25T11:00:00Z')); // 12:00 Paris
    expect(active.state).toBe('FORGE_ACTIVE');
    expect(active.isBlackout).toBe(false);
    expect(active.time24).toBe('12:00');

    const blackoutLate = evaluateParisCircadian(new Date('2026-12-25T20:30:00Z')); // 21:30 Paris
    expect(blackoutLate.state).toBe('CITADEL_BLACKOUT');
    expect(blackoutLate.isBlackout).toBe(true);

    const blackoutEarly = evaluateParisCircadian(new Date('2026-12-25T04:29:00Z')); // 05:29 Paris
    expect(blackoutEarly.state).toBe('CITADEL_BLACKOUT');
    expect(blackoutEarly.isBlackout).toBe(true);

    const morningOpen = evaluateParisCircadian(new Date('2026-12-25T04:30:00Z')); // 05:30 Paris
    expect(morningOpen.state).toBe('FORGE_ACTIVE');
    expect(morningOpen.isBlackout).toBe(false);
  });

  it('NON_ZERO_BORDER_RADIUS regex allows zero and flags non-zero values', () => {
    const gauntletSrc = fs.readFileSync(
      path.resolve('scripts/stolith_ascension_gauntlet.ts'),
      'utf8',
    );
    const match = gauntletSrc.match(/label:\s*'NON_ZERO_BORDER_RADIUS',\s*regex:\s*(\/.+?\/[gimsuy]*)/s);
    expect(match?.[1]).toBeTruthy();

    const patternBody = match![1]!.slice(1, match![1]!.lastIndexOf('/'));
    const flags = match![1]!.slice(match![1]!.lastIndexOf('/') + 1);
    const re = () => new RegExp(patternBody, flags);

    expect(re().test('border-radius: 0 !important;')).toBe(false);
    expect(re().test('border-radius: 0px;')).toBe(false);
    expect(re().test('border-radius: 0;}')).toBe(false);
    expect(re().test('border-radius: 1px;')).toBe(true);
    expect(re().test('border-radius: 4px !important;')).toBe(true);
    expect(re().test('border-radius: 0.25rem;')).toBe(true);
  });
});
