import fs from 'node:fs';
import path from 'node:path';
import { SOVEREIGN_SUITE } from '../src/data/sovereignSuite';
import { ARCHITECT_PROFILE } from '../src/data/architect';
import { STOLITH_INVARIANTS } from '../src/data/doctrine';
import { toPublicManifestList } from '../src/core/publicManifest';
import { DICTIONARIES, SUPPORTED_LOCALES } from '../src/i18n';
import {
  SEMANTIC_DIM,
  encodeQuantizedVector,
  type SemanticIndexDocument,
  type SemanticIndexEntry,
} from '../src/core/semanticIndex';

const PUBLIC_SUITE = toPublicManifestList(SOVEREIGN_SUITE);

function generateLlmsTxt(): string {
  const lines = [
    '# STOLITH v6.0 // Local-First Sovereign Systems Registry',
    '',
    `> 100% static, local-first, zero-server Swiss-Brutalist architectural showcase and bespoke 1-Bit WebGPU 3D monument registry for ${ARCHITECT_PROFILE.name}.`,
    '',
    '## Canonical Routes (4 Routes)',
    '- [Index](/) - Apex Hierarchy showcase (#01 DemiarchNative, #02 Erudia, #03 AGON, #04 Kithord) with live 3D monuments and verified runtime captures.',
    '- [Chamber & Matrix](/projects) - Interactive 3D Monument Chamber and sortable specification matrix.',
    '- [Node Dossier](/node/demiarch-native) - 65/35 asymmetric dossier with access posture, IP protection notice, and click-to-slice layers.',
    '- [Vault & Ledger](/vault) - Access matrix, IP-redacted Architecture Brief & Stored-ZIP composer, SHA-256 drop verifier, ledger, doctrine, and Air-Gap export.',
    '',
    '## Languages (Lazy Local JSON Packs)',
    `- Supported: ${SUPPORTED_LOCALES.map((l) => `/i18n/${l}.json`).join(', ')}`,
    '',
    '## Sovereign Hierarchy (Exact Order)',
    ...PUBLIC_SUITE.map(
      (n) =>
        `- [${n.nodeCode} ${n.name}](/node/${n.id}) ([JSON](/node/${n.id}.json)): ${n.headline}`,
    ),
    '',
    '## Contact & Rights',
    `- **Author:** ${ARCHITECT_PROFILE.name}`,
    `- **Email:** ${ARCHITECT_PROFILE.email}`,
    `- © 2026 ${ARCHITECT_PROFILE.name}. All rights reserved.`,
    '',
    '## Static Local Files',
    '- `/node/<slug>.json`: Public redacted StolithManifestV6 contract (`PUBLIC_REDACTED`).',
    '- `/llms-full.txt`: Extended public overview, access posture, and v6.0 invariant reference.',
    '- `/semantic-index.json`: Quantized int8 offline search index (lazy-loaded by CommandMatrix).',
    '- `/i18n/<lang>.json`: Typed multilingual UI & content dictionaries.',
    '',
  ];
  return lines.join('\n');
}

function generateLlmsFullTxt(): string {
  const sections: string[] = [generateLlmsTxt(), '## Immutable v6.0 Invariants'];
  for (const inv of STOLITH_INVARIANTS) {
    sections.push(`### ${inv.code} - ${inv.title}\n${inv.summary}\nEnforcement: ${inv.enforcement}\n`);
  }

  sections.push('## Public Redacted Sovereign Node Manifests');
  for (const node of PUBLIC_SUITE) {
    const accessSummary =
      node.repositoryVisibility === 'PRIVATE_VAULT'
        ? 'PRIVATE REPOSITORY // CLEARANCE REQUIRED'
        : node.publicRepositoryUrl ?? 'PUBLIC';
    const artifactLines =
      node.artifacts.length > 0
        ? node.artifacts.map((a) => {
            const loc = a.kind === 'GATED_BETA_PACKAGE' ? 'Gated Beta (Access on Request)' : a.href;
            return `  - \`${a.platform}\`: ${a.label} (\`${a.filename}\`, ${a.kind}) - ${loc} | SHA-256: \`${a.verifiedSha256 ?? 'live'}\``;
          })
        : ['  - No public staged binary attached.'];

    sections.push(
      [
        `### ${node.nodeCode} ${node.name} (\`${node.id}\` / v${node.version})`,
        `- Disclosure: \`${node.disclosureLevel}\``,
        `- Category: \`${node.categoryLabel}\` | Stratum: \`${node.stratum}\` | Doctrine Critical: \`${String(node.doctrineCritical)}\``,
        `- Monument: \`${node.spatial3d.monumentTitle}\` (geometryId=${node.spatial3d.geometryId})`,
        `- Stack: ${node.stack.join(', ')}`,
        `- Repository Access: ${accessSummary}`,
        ...(node.liveDeploymentUrl ? [`- Live Deployment: ${node.liveDeploymentUrl}`] : []),
        `- Artifacts:`,
        ...artifactLines,
        `- High-Level Capabilities:`,
        ...node.spatial3d.slices.map(
          (s) => `  - [${s.index}] ${s.designation} (${s.subsystem}) H=${s.normalizedHeight}`,
        ),
        '',
      ].join('\n'),
    );
  }
  return sections.join('\n');
}

function generateSemanticIndex(): SemanticIndexDocument {
  const entries: SemanticIndexEntry[] = [];

  const staticRoutes: Array<{ id: string; title: string; subtitle: string; href: string }> = [
    {
      id: 'route-index',
      title: 'INDEX',
      subtitle: 'home overview apex hierarchy demiarch erudia agon kithord monuments',
      href: '/',
    },
    {
      id: 'route-projects-chamber',
      title: '3D CHAMBER',
      subtitle: 'interactive webgpu monument explorer bayer sobel ascii',
      href: '/projects?view=chamber',
    },
    {
      id: 'route-projects-matrix',
      title: 'SPEC MATRIX',
      subtitle: 'sortable comparison table platforms stack versions',
      href: '/projects?view=matrix',
    },
    {
      id: 'route-vault',
      title: 'VAULT & ACCESS',
      subtitle: 'private vault live deployment local brief zip verifier',
      href: '/vault',
    },
    {
      id: 'route-vault-ledger',
      title: 'PROOF-OF-WORK LEDGER',
      subtitle: 'sha256 hash chain verification events jsonl',
      href: '/vault#ledger',
    },
    {
      id: 'route-vault-doctrine',
      title: '1-BIT DOCTRINE',
      subtitle: 'invariants palette air-gap html snapshot',
      href: '/vault#doctrine',
    },
    {
      id: 'route-stack-bedrock',
      title: 'PACK: BEDROCK',
      subtitle: 'erudia-os and agon-v2 local architecture brief and zip',
      href: '/vault?nodes=erudia-os,agon-v2#composer',
    },
    {
      id: 'route-stack-all',
      title: 'PACK: ALL 4 SYSTEMS',
      subtitle: 'demiarch-native erudia-os agon-v2 kithord-v2 architecture brief zip',
      href: '/vault?nodes=demiarch-native,erudia-os,agon-v2,kithord-v2#composer',
    },
  ];

  for (const r of staticRoutes) {
    entries.push({
      id: r.id,
      kind: 'route',
      title: r.title,
      subtitle: r.subtitle,
      href: r.href,
      vec: encodeQuantizedVector(`${r.title} ${r.subtitle}`, SEMANTIC_DIM),
    });
  }

  for (const node of PUBLIC_SUITE) {
    const nodeText = `${node.id} ${node.nodeCode} ${node.name} ${node.categoryLabel} ${node.stratum} ${node.headline} ${node.stack.join(' ')} ${node.spatial3d.monumentTitle}`;
    entries.push({
      id: `node-${node.id}`,
      kind: 'node',
      title: `${node.nodeCode} ${node.name}`,
      subtitle: `${node.categoryLabel} · v${node.version} · ${node.stack.slice(0, 4).join(', ')}`,
      href: `/node/${node.id}`,
      vec: encodeQuantizedVector(nodeText, SEMANTIC_DIM),
    });

    for (const slice of node.spatial3d.slices) {
      entries.push({
        id: `slice-${node.id}-${slice.index}`,
        kind: 'slice',
        title: `${node.name} // ${slice.designation}`,
        subtitle: slice.subsystem,
        href: `/node/${node.id}${slice.docAnchor}`,
        vec: encodeQuantizedVector(`${node.name} ${slice.designation} ${slice.subsystem}`, SEMANTIC_DIM),
      });
    }
  }

  for (const inv of STOLITH_INVARIANTS) {
    entries.push({
      id: inv.code.toLowerCase(),
      kind: 'invariant',
      title: `${inv.code}: ${inv.title}`,
      subtitle: inv.summary.slice(0, 96),
      href: `/vault#${inv.code.toLowerCase()}`,
      vec: encodeQuantizedVector(`${inv.code} ${inv.title} ${inv.summary}`, SEMANTIC_DIM),
    });
  }

  return { schemaVersion: '6.0', dim: SEMANTIC_DIM, entries };
}

function main(): void {
  const pubDir = path.resolve('public');
  const i18nDir = path.join(pubDir, 'i18n');
  fs.mkdirSync(pubDir, { recursive: true });
  fs.mkdirSync(i18nDir, { recursive: true });

  const llms = generateLlmsTxt();
  const llmsFull = generateLlmsFullTxt();
  const semantic = generateSemanticIndex();

  fs.writeFileSync(path.join(pubDir, 'llms.txt'), llms, 'utf8');
  fs.writeFileSync(path.join(pubDir, 'llms-full.txt'), llmsFull, 'utf8');
  fs.writeFileSync(path.join(pubDir, 'semantic-index.json'), JSON.stringify(semantic), 'utf8');

  let totalI18nBytes = 0;
  for (const locale of SUPPORTED_LOCALES) {
    const payload = JSON.stringify(DICTIONARIES[locale]);
    fs.writeFileSync(path.join(i18nDir, `${locale}.json`), payload, 'utf8');
    totalI18nBytes += Buffer.byteLength(payload, 'utf8');
  }

  console.log(
    `[INDEX v6.0 GENERATED] llms.txt (${llms.length} B), llms-full.txt (${llmsFull.length} B), semantic-index.json (${semantic.entries.length} entries), ${SUPPORTED_LOCALES.length} i18n packs (${totalI18nBytes} B raw)`,
  );
}

main();
