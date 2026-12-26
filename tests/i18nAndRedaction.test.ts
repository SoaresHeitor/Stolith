import { describe, expect, it } from 'vitest';
import { DICTIONARIES, SUPPORTED_LOCALES, resolveLocaleFromTag } from '../src/i18n';
import { SOVEREIGN_SUITE } from '../src/data/sovereignSuite';
import { toPublicManifest, toPublicManifestList } from '../src/core/publicManifest';
import { buildArchitectureBrief, composeLocalStackZip } from '../src/core/stackComposer';
import { buildAirGapSnapshotHtml } from '../src/core/airGapExporter';
import { STOLITH_INVARIANTS } from '../src/data/doctrine';

const SECRET_PATTERNS: readonly RegExp[] = [
  /NeuralCore\.tsx/,
  /sentinelEyeRenderer\.ts/,
  /\b(aegis|ulysses|watchdog|omni|chronos|forensics|event_coalescer)\.rs\b/,
  /demiarch_compositor\.dll/,
  /kithord_(dsp|amt)\.wasm/,
  /SEA_LEVEL\s*=\s*38/,
  /I ACCEPT THE ARCHITECTURE/,
  /contract_submitted/,
  /safe_ffi!/,
  /oracle-analysis/,
  /path-split/,
  /PRD-5\.0 Chameleon/,
  /cargo build --manifest-path/,
  /1b2a681|6786ff2|1d906c3|30767cc3/,
];

describe('Multilingual i18n parity & IP Protection Redaction', () => {
  it('supports EN, PT, FR, DE, ES, IT, JA with exact key parity and zero empty values', () => {
    expect(SUPPORTED_LOCALES).toEqual(['en', 'pt', 'fr', 'de', 'es', 'it', 'ja']);
    const enKeys = Object.keys(DICTIONARIES.en).sort();

    for (const locale of SUPPORTED_LOCALES) {
      const dict = DICTIONARIES[locale];
      const keys = Object.keys(dict).sort();
      expect(keys, `Key mismatch in locale "${locale}"`).toEqual(enKeys);
      for (const key of keys) {
        const val = dict[key as keyof typeof dict];
        expect(val.trim().length, `Empty value for ${locale}.${key}`).toBeGreaterThan(0);
        for (const pat of SECRET_PATTERNS) {
          expect(pat.test(val), `Secret pattern ${pat} leaked in ${locale}.${key}`).toBe(false);
        }
      }
    }
  });

  it('resolves BCP-47 locale tags accurately', () => {
    expect(resolveLocaleFromTag('pt-BR')).toBe('pt');
    expect(resolveLocaleFromTag('fr-FR')).toBe('fr');
    expect(resolveLocaleFromTag('de-DE')).toBe('de');
    expect(resolveLocaleFromTag('es-MX')).toBe('es');
    expect(resolveLocaleFromTag('it-IT')).toBe('it');
    expect(resolveLocaleFromTag('ja-JP')).toBe('ja');
    expect(resolveLocaleFromTag('en-US')).toBe('en');
    expect(resolveLocaleFromTag('xx-YY')).toBeNull();
  });

  it('redacts commitRef and localBuildCommands from public manifests, briefs, ZIPs, and Air-Gap exports', async () => {
    const first = toPublicManifest(SOVEREIGN_SUITE[0]!);
    expect(first.disclosureLevel).toBe('PUBLIC_REDACTED');
    expect('commitRef' in first).toBe(false);
    expect('localBuildCommands' in first).toBe(false);

    const list = toPublicManifestList(SOVEREIGN_SUITE);
    const listJson = JSON.stringify(list);
    const brief = buildArchitectureBrief(SOVEREIGN_SUITE);
    const airGap = buildAirGapSnapshotHtml(SOVEREIGN_SUITE, [], STOLITH_INVARIANTS);
    const zipText = new TextDecoder().decode(new Uint8Array(await (await composeLocalStackZip(SOVEREIGN_SUITE)).arrayBuffer()));

    for (const [label, payload] of [
      ['publicManifestList', listJson],
      ['brief', brief],
      ['airGap', airGap],
      ['zip', zipText],
    ] as const) {
      expect(payload, `${label} leaked commitRef`).not.toContain('"commitRef"');
      expect(payload, `${label} leaked localBuildCommands`).not.toContain('"localBuildCommands"');
      for (const pat of SECRET_PATTERNS) {
        expect(pat.test(payload), `${label} leaked secret pattern ${pat}`).toBe(false);
      }
    }
  });
});
