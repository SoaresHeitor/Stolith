import { describe, expect, it } from 'vitest';
import { SOVEREIGN_SUITE } from '../src/data/sovereignSuite';
import { StolithManifestV6Schema } from '../src/core/manifest.schema';

describe('StolithManifestV6Schema & SOVEREIGN_SUITE', () => {
  it('enforces exact v6.0 hierarchy: demiarch-native -> erudia-os -> agon-v2 -> kithord-v2', () => {
    const ids = SOVEREIGN_SUITE.map((n) => n.id);
    const codes = SOVEREIGN_SUITE.map((n) => n.nodeCode);
    const ranks = SOVEREIGN_SUITE.map((n) => n.rank);
    expect(ids).toEqual(['demiarch-native', 'erudia-os', 'agon-v2', 'kithord-v2']);
    expect(codes).toEqual(['RANK-01', 'RANK-02', 'RANK-03', 'RANK-04']);
    expect(ranks).toEqual([1, 2, 3, 4]);
    expect(ids).not.toContain('ioi-crucible');
  });

  it('enforces STOLITH-V6-005: rejects #FFB900 inside doctrineCritical nodes', () => {
    const erudia = structuredClone(SOVEREIGN_SUITE[1]!);
    expect(erudia.id).toBe('erudia-os');
    expect(erudia.doctrineCritical).toBe(true);
    erudia.spatial3d.telemetryAccent = '#FFB900';

    const result = StolithManifestV6Schema.safeParse(erudia);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.message.includes('#FFB900'))).toBe(true);
    }
  });

  it('enforces STOLITH-V6-002: rejects fabricated private GitHub URLs, clone commands, and fake SHAs', () => {
    const demiarch = structuredClone(SOVEREIGN_SUITE[0]!);
    expect(demiarch.repositoryVisibility).toBe('PRIVATE_VAULT');

    // Public repo URL on PRIVATE_VAULT
    expect(
      StolithManifestV6Schema.safeParse({
        ...demiarch,
        publicRepositoryUrl: 'https://github.com/heitorfss/DemiarchNative',
      }).success,
    ).toBe(false);

    // Public git clone command on PRIVATE_VAULT
    expect(
      StolithManifestV6Schema.safeParse({
        ...demiarch,
        localBuildCommands: [
          { label: 'Bad', command: 'git clone https://github.com/heitorfss/DemiarchNative.git' },
        ],
      }).success,
    ).toBe(false);

    // Placeholder SHA-256
    expect(
      StolithManifestV6Schema.safeParse({
        ...demiarch,
        artifacts: [
          {
            platform: 'windows',
            label: 'Bad',
            filename: 'bad.dll',
            href: '/releases/demiarch/bad.dll',
            kind: 'LOCAL_STAGED_BINARY',
            verifiedSha256: '1'.repeat(64),
          },
        ],
      }).success,
    ).toBe(false);

    // LOCAL_STAGED_BINARY outside /releases/
    expect(
      StolithManifestV6Schema.safeParse({
        ...demiarch,
        artifacts: [
          {
            platform: 'windows',
            label: 'Bad Path',
            filename: 'bad.dll',
            href: 'https://github.com/heitorfss/DemiarchNative/releases',
            kind: 'LOCAL_STAGED_BINARY',
            verifiedSha256: null,
          },
        ],
      }).success,
    ).toBe(false);

    // Empty-file SHA-256 rejected
    expect(
      StolithManifestV6Schema.safeParse({
        ...demiarch,
        artifacts: [
          {
            platform: 'windows',
            label: 'Empty SHA',
            filename: 'bad.dll',
            href: '/releases/demiarch/bad.dll',
            kind: 'LOCAL_STAGED_BINARY',
            verifiedSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
          },
        ],
      }).success,
    ).toBe(false);

    // GATED_BETA_PACKAGE must use #request-beta and a real non-null SHA-256
    expect(
      StolithManifestV6Schema.safeParse({
        ...demiarch,
        artifacts: [
          {
            platform: 'windows',
            label: 'Leaked Gated URL',
            filename: 'Demiarch-Beta-v33.0-win-x64.zip',
            href: '/releases/Demiarch-Beta-v33.0-win-x64.zip',
            kind: 'GATED_BETA_PACKAGE',
            verifiedSha256: 'd0ca1393826701c4550c1f6d41feb790e844447e1af9e486d4c0ee6ac8a6eac7',
          },
        ],
      }).success,
    ).toBe(false);

    expect(
      StolithManifestV6Schema.safeParse({
        ...demiarch,
        artifacts: [
          {
            platform: 'windows',
            label: 'Missing Gated SHA',
            filename: 'Demiarch-Beta-v33.0-win-x64.zip',
            href: '#request-beta',
            kind: 'GATED_BETA_PACKAGE',
            verifiedSha256: null,
          },
        ],
      }).success,
    ).toBe(false);
  });

  it('rejects dead Cloudflare URLs and inconsistent provingGround', () => {
    const base = structuredClone(SOVEREIGN_SUITE[0]!);
    expect(
      StolithManifestV6Schema.safeParse({
        ...base,
        artifacts: [
          {
            platform: 'windows',
            label: 'Dead CDN',
            filename: 'demiarch_compositor.dll',
            href: 'https://cdn.stolith.org/demiarch_compositor.dll',
            kind: 'LIVE_DEPLOYMENT',
            verifiedSha256: null,
          },
        ],
      }).success,
    ).toBe(false);

    expect(
      StolithManifestV6Schema.safeParse({
        ...base,
        provingGround: { enabled: true, engineType: 'none' },
      }).success,
    ).toBe(false);
  });

  it('requires real commitRef and valid /evidence/*.webp entries', () => {
    for (const node of SOVEREIGN_SUITE) {
      expect(node.commitRef).toMatch(/^[0-9a-f]{7,40}$/);
      expect(node.evidence.length).toBeGreaterThanOrEqual(1);
      for (const ev of node.evidence) {
        expect(ev.src.startsWith('/evidence/')).toBe(true);
        expect(ev.src.endsWith('.webp')).toBe(true);
      }
    }
    const base = structuredClone(SOVEREIGN_SUITE[0]!);
    expect(
      StolithManifestV6Schema.safeParse({
        ...base,
        evidence: [
          {
            id: 'bad-shot',
            src: 'https://example.com/fake.png',
            label: 'Bad Screenshot',
            caption: 'Should be rejected by schema.',
            subsystem: 'TEST',
            resolution: '1280x720',
            aspect: '16:9',
          },
        ],
      }).success,
    ).toBe(false);
  });
});
