import type { StolithManifestV6 } from './manifest.schema';
import { toPublicManifest, type PublicStolithManifest } from './publicManifest';

export interface StackBundleEntry {
  name: string;
  content: string;
}

type ExportableManifest = StolithManifestV6 | PublicStolithManifest;

function sanitizeForExport(node: ExportableManifest): PublicStolithManifest {
  return 'disclosureLevel' in node ? node : toPublicManifest(node);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function computeSha256Hex(data: Uint8Array<ArrayBuffer>): Promise<string> {
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

interface ZipRecord {
  nameBytes: Uint8Array<ArrayBuffer>;
  data: Uint8Array<ArrayBuffer>;
  crc: number;
  localOffset: number;
}

/**
 * Generates an honest, zero-fabrication, IP-redacted Architecture Specification Brief for
 * the selected STOLITH v6.0 systems. Strips internal commit hashes, repo paths, and build pipelines.
 */
export function buildArchitectureBrief(nodes: readonly ExportableManifest[]): string {
  const lines: string[] = [
    '# STOLITH v6.0 - Local Architecture Specification Brief',
    '# Zero-server local dossier export. Proprietary internals & build pipelines withheld.',
    '',
  ];

  for (const raw of nodes) {
    const n = sanitizeForExport(raw);
    lines.push(`## ${n.nodeCode} // ${n.name} (v${n.version})`);
    lines.push(`- Stratum: ${n.stratum.toUpperCase()} | Category: ${n.categoryLabel}`);
    lines.push(
      `- Access: ${n.repositoryVisibility === 'PRIVATE_VAULT' ? 'PRIVATE REPOSITORY // CLEARANCE REQUIRED' : 'PUBLIC'}`,
    );
    lines.push(`- Disclosure: ${n.disclosureLevel}`);
    if (n.liveDeploymentUrl) {
      lines.push(`- Live Deployment: ${n.liveDeploymentUrl}`);
    }
    if (n.publicRepositoryUrl) {
      lines.push(`- Public Repository: ${n.publicRepositoryUrl}`);
    }
    lines.push(`- Summary: ${n.headline}`);
    lines.push(`- Stack: ${n.stack.join(', ')}`);
    lines.push(`- Monument: ${n.spatial3d.monumentTitle}`);
    lines.push('- Source & Build Pipeline: Withheld (Private Vault / IP Protection)');
    const staged = n.artifacts.filter(
      (a) => a.kind === 'LOCAL_STAGED_BINARY' || a.kind === 'GATED_BETA_PACKAGE',
    );
    if (staged.length > 0) {
      lines.push('- Verified Binary Releases:');
      for (const a of staged) {
        const accessNote = a.kind === 'GATED_BETA_PACKAGE' ? 'GATED BETA — ACCESS ON REQUEST' : a.href;
        lines.push(
          `  - [${a.platform.toUpperCase()}] ${a.filename} (${accessNote}) SHA-256: ${a.verifiedSha256 ?? 'UNCOMPUTED'}`,
        );
      }
    }
    lines.push('- High-Level Capabilities:');
    for (const s of n.spatial3d.slices) {
      lines.push(`  - [0${s.index}] H=${s.normalizedHeight.toFixed(2)} ${s.designation} - ${s.subsystem}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * STOLITH v6.0: 100% client-side Stored-ZIP builder.
 * Packages IP-redacted Architecture Brief, public JSON manifests, and SHA256SUMS.txt locally
 * with zero network calls, zero internal paths, and zero fabricated clone scripts.
 */
export async function composeLocalStackZip(
  nodes: readonly ExportableManifest[],
): Promise<Blob> {
  const safeNodes = nodes.map(sanitizeForExport);
  const encoder = new TextEncoder();
  const entriesToPack: StackBundleEntry[] = [
    {
      name: 'ARCHITECTURE_BRIEF.md',
      content: `${buildArchitectureBrief(safeNodes)}\n`,
    },
    {
      name: 'manifest-bundle.json',
      content: `${JSON.stringify({ schemaVersion: '6.0', disclosureLevel: 'PUBLIC_REDACTED', nodes: safeNodes }, null, 2)}\n`,
    },
    ...safeNodes.map((n) => ({
      name: `manifests/${n.id}.json`,
      content: `${JSON.stringify(n, null, 2)}\n`,
    })),
  ];

  const rawEntries: Array<{ name: string; data: Uint8Array<ArrayBuffer> }> = [];
  const checksumLines: string[] = [];

  for (const item of entriesToPack) {
    const bytes = encoder.encode(item.content) as Uint8Array<ArrayBuffer>;
    const digest = await computeSha256Hex(bytes);
    rawEntries.push({ name: item.name, data: bytes });
    checksumLines.push(`${digest}  ${item.name}`);
  }

  rawEntries.push({
    name: 'SHA256SUMS.txt',
    data: encoder.encode(`${checksumLines.join('\n')}\n`) as Uint8Array<ArrayBuffer>,
  });

  const parts: Uint8Array<ArrayBuffer>[] = [];
  const records: ZipRecord[] = [];
  let offset = 0;

  for (const item of rawEntries) {
    const nameBytes = encoder.encode(item.name) as Uint8Array<ArrayBuffer>;
    const crc = crc32(item.data);
    const localHdr = new Uint8Array(30 + nameBytes.length);
    const dv = new DataView(localHdr.buffer);

    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0x0800, true); // UTF-8
    dv.setUint16(8, 0, true);      // STORE
    dv.setUint32(14, crc, true);
    dv.setUint32(18, item.data.length, true);
    dv.setUint32(22, item.data.length, true);
    dv.setUint16(26, nameBytes.length, true);
    localHdr.set(nameBytes, 30);

    records.push({ nameBytes, data: item.data, crc, localOffset: offset });
    parts.push(localHdr, item.data);
    offset += localHdr.length + item.data.length;
  }

  const centralStart = offset;
  let centralSize = 0;

  for (const r of records) {
    const cd = new Uint8Array(46 + r.nameBytes.length);
    const dv = new DataView(cd.buffer);
    dv.setUint32(0, 0x02014b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 20, true);
    dv.setUint16(8, 0x0800, true);
    dv.setUint16(10, 0, true);
    dv.setUint32(16, r.crc, true);
    dv.setUint32(20, r.data.length, true);
    dv.setUint32(24, r.data.length, true);
    dv.setUint16(28, r.nameBytes.length, true);
    dv.setUint32(42, r.localOffset, true);
    cd.set(r.nameBytes, 46);
    parts.push(cd);
    centralSize += cd.length;
  }

  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(8, records.length, true);
  edv.setUint16(10, records.length, true);
  edv.setUint32(12, centralSize, true);
  edv.setUint32(16, centralStart, true);
  parts.push(eocd);

  return new Blob(parts, { type: 'application/zip' });
}
