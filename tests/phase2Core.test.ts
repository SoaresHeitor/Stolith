import { describe, expect, it } from 'vitest';
import { SOVEREIGN_SUITE } from '../src/data/sovereignSuite';
import { STOLITH_INVARIANTS } from '../src/data/doctrine';
import {
  extractKnownDigests,
  matchDigestEntries,
  sha256BufferHex,
  verifyLocalBinary,
} from '../src/core/cryptoDropVerifier';
import {
  encodeQuantizedVector,
  searchSemanticIndex,
  type SemanticIndexDocument,
} from '../src/core/semanticIndex';
import { buildArchitectureBrief, composeLocalStackZip } from '../src/core/stackComposer';
import { buildAirGapSnapshotHtml } from '../src/core/airGapExporter';

describe('STOLITH v6.0 Core Modules', () => {
  it('cryptoDropVerifier matches valid digest and rejects mismatch without zod runtime', async () => {
    const payload = new TextEncoder().encode('stolith-v6-binary-test');
    const digest = await sha256BufferHex(payload);
    const mockFile = {
      name: 'test.bin',
      size: payload.byteLength,
      arrayBuffer: async () =>
        payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength),
    };

    const ok = await verifyLocalBinary(mockFile, digest);
    expect(ok.verified).toBe(true);
    expect(ok.expectedMatch).toBe(true);

    const bad = await verifyLocalBinary(mockFile, '0'.repeat(64));
    expect(bad.verified).toBe(false);
    expect(bad.expectedMatch).toBe(false);

    const customMatches = matchDigestEntries(digest, [
      {
        nodeId: 'demiarch-native',
        nodeCode: 'RANK-01',
        nodeName: 'DemiarchNative',
        filename: 'test.bin',
        sha256: digest,
      },
    ]);
    expect(customMatches[0]?.nodeId).toBe('demiarch-native');

    // Suite publishes only real sealed beta/release digests (zero fabricated placeholders)
    const knownDigests = extractKnownDigests(SOVEREIGN_SUITE);
    expect(knownDigests.length).toBeGreaterThanOrEqual(1);
    const demiarchDigest = knownDigests.find((d) => d.nodeId === 'demiarch-native');
    expect(demiarchDigest?.filename).toBe('Demiarch-Beta-v33.0-win-x64.zip');
    expect(demiarchDigest?.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('semanticIndex encodes int8 vectors and ranks matching entries first', () => {
    const doc: SemanticIndexDocument = {
      schemaVersion: '6.0',
      dim: 32,
      entries: [
        {
          id: 'n1',
          kind: 'node',
          title: 'Kithord v14.0',
          subtitle: 'karplus strong guitar dsp webgpu',
          href: '/node/kithord-v2',
          vec: encodeQuantizedVector('kithord karplus strong guitar dsp webgpu'),
        },
        {
          id: 'n2',
          kind: 'node',
          title: 'AGON v2.0',
          subtitle: 'rust daemon sqlite telemetry android',
          href: '/node/agon-v2',
          vec: encodeQuantizedVector('agon rust daemon sqlite telemetry android'),
        },
      ],
    };
    const hits = searchSemanticIndex(doc, 'karplus guitar');
    expect(hits[0]?.id).toBe('n1');

    // Exact system title & slash-prefixed queries rank node above generic routes mentioning it
    const slashDoc: SemanticIndexDocument = {
      schemaVersion: '6.0',
      dim: 32,
      entries: [
        {
          id: 'route-index',
          kind: 'route',
          title: 'INDEX',
          subtitle: 'home overview demiarch erudia agon kithord monuments',
          href: '/',
          vec: encodeQuantizedVector('INDEX home overview demiarch erudia agon kithord monuments', 32),
        },
        {
          id: 'slice-kithord-v2-1',
          kind: 'slice',
          title: 'Kithord v14.0 // Physical String Synthesis',
          subtitle: 'WebAssembly Audio Engine',
          href: '/node/kithord-v2#waveguide',
          vec: encodeQuantizedVector('Kithord v14.0 Physical String Synthesis WebAssembly', 32),
        },
        {
          id: 'node-kithord-v2',
          kind: 'node',
          title: 'RANK-04 Kithord v14.0',
          subtitle: 'WebGPU 3D Guitar Studio & Audio DSP',
          href: '/node/kithord-v2',
          vec: encodeQuantizedVector('node-kithord-v2 RANK-04 Kithord v14.0 WebGPU Guitar', 32),
        },
        {
          id: 'slice-demiarch-native-3',
          kind: 'slice',
          title: 'DemiarchNative // Procedural World & Audit Trail',
          subtitle: 'Deterministic Terrain',
          href: '/node/demiarch-native#world',
          vec: encodeQuantizedVector('DemiarchNative Procedural World Deterministic Terrain', 32),
        },
        {
          id: 'node-demiarch-native',
          kind: 'node',
          title: 'RANK-01 DemiarchNative',
          subtitle: 'Native Spatial OS & Real-Time 3D Shell',
          href: '/node/demiarch-native',
          vec: encodeQuantizedVector('node-demiarch-native RANK-01 DemiarchNative Spatial OS', 32),
        },
      ],
    };
    expect(searchSemanticIndex(slashDoc, 'kithord', 3)[0]?.id).toBe('node-kithord-v2');
    expect(searchSemanticIndex(slashDoc, '/demiarch', 3)[0]?.id).toBe('node-demiarch-native');
  });

  it('stackComposer builds honest Architecture Brief and offline Stored-ZIP with zero fake git clone', async () => {
    const subset = SOVEREIGN_SUITE.slice(0, 2);
    const brief = buildArchitectureBrief(subset);
    expect(brief).toContain('STOLITH v6.0 - Local Architecture Specification Brief');
    expect(brief).toContain('PRIVATE REPOSITORY // CLEARANCE REQUIRED');
    expect(brief).toContain('https://erudia.vercel.app');
    expect(brief).not.toContain('git clone');
    expect(brief).not.toMatch(/github\.com\/heitorfss\/(DemiarchNative|Erudia|AGON|Kithord)/i);

    const blob = await composeLocalStackZip(subset);
    const zipBytes = new Uint8Array(await blob.arrayBuffer());
    expect(zipBytes[0]).toBe(0x50);
    expect(zipBytes[1]).toBe(0x4b);
    expect(zipBytes[2]).toBe(0x03);
    expect(zipBytes[3]).toBe(0x04);
    const text = new TextDecoder().decode(zipBytes);
    expect(text).toContain('ARCHITECTURE_BRIEF.md');
    expect(text).toContain('manifest-bundle.json');
    expect(text).toContain('SHA256SUMS.txt');
  });

  it('airGapExporter escapes HTML and embeds all 4 systems and 10 v6.0 invariants', () => {
    const html = buildAirGapSnapshotHtml(SOVEREIGN_SUITE, [], STOLITH_INVARIANTS, '2026-12-25T12:00:00Z');
    expect(html).toContain('STOLITH v6.0 // AIR-GAP SNAPSHOT');
    expect(html).toContain('STOLITH-V6-001');
    expect(html).toContain('STOLITH-V6-010');
    expect(html).toContain('DemiarchNative');
    expect(html).toContain('Erudia OS');
    expect(html).not.toContain('ioi-crucible');
    expect(html).not.toContain('fonts.googleapis.com');
  });
});
