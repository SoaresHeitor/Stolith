import type { StolithManifestV6 } from './manifest.schema';

export interface KnownDigestEntry {
  nodeId: string;
  nodeCode: string;
  nodeName: string;
  filename: string;
  sha256: string;
}

export interface CryptoDropVerificationResult {
  filename: string;
  bytes: number;
  computedSha256: string;
  matches: KnownDigestEntry[];
  expectedMatch: boolean | null;
  verified: boolean;
}

const SHA256_RE = /^[0-9a-f]{64}$/;

export function extractKnownDigests(suite: readonly StolithManifestV6[]): KnownDigestEntry[] {
  const out: KnownDigestEntry[] = [];
  for (const node of suite) {
    for (const art of node.artifacts) {
      if (art.verifiedSha256 !== null) {
        out.push({
          nodeId: node.id,
          nodeCode: node.nodeCode,
          nodeName: node.name,
          filename: art.filename,
          sha256: art.verifiedSha256.toLowerCase(),
        });
      }
    }
  }
  return out;
}

export async function sha256BufferHex(data: ArrayBuffer | Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function matchDigestEntries(
  digestHex: string,
  entries: readonly KnownDigestEntry[],
): KnownDigestEntry[] {
  const normalized = digestHex.trim().toLowerCase();
  if (!SHA256_RE.test(normalized)) {
    return [];
  }
  return entries.filter((e) => e.sha256.toLowerCase() === normalized);
}

/**
 * Zero-upload local binary SHA-256 verifier.
 * Zero runtime Zod/manifest bundle weight - bytes never leave browser memory.
 */
export async function verifyLocalBinary(
  file: { name: string; size: number; arrayBuffer: () => Promise<ArrayBuffer> },
  expectedSha256?: string,
  knownEntries: readonly KnownDigestEntry[] = [],
): Promise<CryptoDropVerificationResult> {
  const buffer = await file.arrayBuffer();
  const computedSha256 = await sha256BufferHex(buffer);
  const matches = matchDigestEntries(computedSha256, knownEntries);

  const normalizedExpected = expectedSha256?.trim().toLowerCase();
  const hasExplicitExpected =
    normalizedExpected !== undefined &&
    normalizedExpected.length > 0 &&
    SHA256_RE.test(normalizedExpected);

  const expectedMatch = hasExplicitExpected ? computedSha256 === normalizedExpected : null;
  const verified = hasExplicitExpected ? expectedMatch === true : matches.length > 0;

  return {
    filename: file.name,
    bytes: file.size,
    computedSha256,
    matches,
    expectedMatch,
    verified,
  };
}
