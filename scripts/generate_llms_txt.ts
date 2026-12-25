import fs from 'node:fs';
import path from 'node:path';
import { SOVEREIGN_SUITE } from '../src/data/sovereignSuite';
import { ARCHITECT_PROFILE } from '../src/data/architect';
import { STOLITH_INVARIANTS } from '../src/data/doctrine';
import {
  SEMANTIC_DIM,
  encodeQuantizedVector,
  type SemanticIndexDocument,
  type SemanticIndexEntry,
} from '../src/core/semanticIndex';

function generateLlmsTxt(): string {
  const lines = [
    '# STOLITH v6.0 // Local-First Sovereign Systems Registry',
    '',
    `> 100% static, local-first, zero-server Swiss-Brutalist architectural showcase and bespoke 1-Bit WebGPU 3D monument registry for ${ARCHITECT_PROFILE.name}.`,
    '',
    '## Canonical Routes (4 Routes)',
    '- [Index](/) - Apex Hierarchy showcase (#01 DemiarchNative full-width above #02 Erudia, #03 AGON, #04 Kithord) with live hover-morphing 3D monuments.',
    '- [Chamber & Matrix](/projects) - Interactive 3D Monument Chamber and sortable specification matrix.',
    '- [Node Dossier](/node/demiarch-native) - 65/35 asymmetric dossier with sticky access rail, local build commands, and click-to-slice architecture layers.',
    '- [Vault & Ledger](/vault) - Access matrix, local Architecture Brief & Stored-ZIP composer, SHA-256 drop verifier, proof-of-work ledger, doctrine, and dynamic Air-Gap export.',
    '',
    '## Sovereign Hierarchy (Exact Order)',
    ...SOVEREIGN_SUITE.map(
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
    '- `/node/<slug>.json`: Validated StolithManifestV6 contract.',
    '- `/llms-full.txt`: Extended architecture, access posture, and v6.0 invariant reference.',
    '- `/semantic-index.json`: Quantized int8 offline search index (lazy-loaded by CommandMatrix).',
    '',
  ];
  return lines.join('\n');
}

function generateLlmsFullTxt(): string {
  const sections: string[] = [generateLlmsTxt(), '## Immutable v6.0 Invariants'];
  for (const inv of STOLITH_INVARIANTS) {
    sections.push(`### ${inv.code} - ${inv.title}\n${inv.summary}\nEnforcement: ${inv.enforcement}\n`);
  }

  sections.push('## Detailed Sovereign Node Manifests');
  for (const node of SOVEREIGN_SUITE) {
    const accessSummary =
      node.repositoryVisibility === 'PRIVATE_VAULT'
        ? 'PRIVATE REPOSITORY // CLEARANCE REQUIRED'
        : node.publicRepositoryUrl ?? 'PUBLIC';
    const artifactLines =
      node.artifacts.length > 0
        ? node.artifacts.map(
            (a) =>
              `  - \`${a.platform}\`: ${a.label} (\`${a.filename}\`, ${a.kind}) - ${a.href} | SHA-256: \`${a.verifiedSha256 ?? 'live'}\``,
          )
        : ['  - No public staged binary attached.'];

    sections.push(
      [
        `### ${node.nodeCode} ${node.name} (\`${node.id}\` / v${node.version})`,
        `- Category: \`${node.categoryLabel}\` | Stratum: \`${node.stratum}\` | Doctrine Critical: \`${String(node.doctrineCritical)}\``,
        `- Monument: \`${node.spatial3d.monumentTitle}\` (geometryId=${node.spatial3d.geometryId})`,
        `- Stack: ${node.stack.join(', ')}`,
        `- Repository Access: ${accessSummary}`,
        ...(node.liveDeploymentUrl ? [`- Live Deployment: ${node.liveDeploymentUrl}`] : []),
        `- Artifacts:`,
        ...artifactLines,
        `- Architecture Slices:`,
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

  for (const node of SOVEREIGN_SUITE) {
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
  fs.mkdirSync(pubDir, { recursive: true });

  const llms = generateLlmsTxt();
  const llmsFull = generateLlmsFullTxt();
  const semantic = generateSemanticIndex();

  fs.writeFileSync(path.join(pubDir, 'llms.txt'), llms, 'utf8');
  fs.writeFileSync(path.join(pubDir, 'llms-full.txt'), llmsFull, 'utf8');
  fs.writeFileSync(path.join(pubDir, 'semantic-index.json'), JSON.stringify(semantic), 'utf8');

  console.log(
    `[INDEX v6.0 GENERATED] llms.txt (${llms.length} B), llms-full.txt (${llmsFull.length} B), semantic-index.json (${semantic.entries.length} entries)`,
  );
}

main();
