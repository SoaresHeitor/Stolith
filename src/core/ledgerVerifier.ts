/**
 * STOLITH-INV-004: Client-side Web Crypto SHA-256 ledger chain auditor.
 * Synthesized from AGENTS.md & scripts/stolith_ascension_gauntlet.ts (prior-audit file was not attached).
 */
export const GENESIS_PREV_HASH = '0'.repeat(64);

export interface LedgerBlock {
  index: number;
  timestamp: string;
  eventType: string;
  nodeId: string;
  payloadDigest: string;
  prevHash: string;
  hash: string;
}

export interface LedgerVerificationReport {
  verified: boolean;
  totalBlocks: number;
  chainTip: string | null;
  fractureAtBlock: number | null;
  reason: string | null;
}

const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

export function serializeLedgerBlockPreimage(block: Omit<LedgerBlock, 'hash'>): string {
  return [
    String(block.index),
    block.timestamp,
    block.eventType,
    block.nodeId,
    block.payloadDigest,
    block.prevHash,
  ].join('|');
}

export async function computeLedgerBlockHash(block: Omit<LedgerBlock, 'hash'>): Promise<string> {
  const bytes = new TextEncoder().encode(serializeLedgerBlockPreimage(block));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyStolithLedgerChain(
  blocks: readonly LedgerBlock[],
): Promise<LedgerVerificationReport> {
  if (blocks.length === 0) {
    return {
      verified: true,
      totalBlocks: 0,
      chainTip: GENESIS_PREV_HASH,
      fractureAtBlock: null,
      reason: null,
    };
  }

  let expectedPrevHash = GENESIS_PREV_HASH;

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (!block) {
      return {
        verified: false,
        totalBlocks: blocks.length,
        chainTip: null,
        fractureAtBlock: i,
        reason: 'MISSING_BLOCK_ENTRY',
      };
    }

    if (block.index !== i) {
      return {
        verified: false,
        totalBlocks: blocks.length,
        chainTip: null,
        fractureAtBlock: block.index,
        reason: `INDEX_DISCONTINUITY: expected ${i}, got ${block.index}`,
      };
    }

    if (!SHA256_HEX_RE.test(block.prevHash) || !SHA256_HEX_RE.test(block.hash)) {
      return {
        verified: false,
        totalBlocks: blocks.length,
        chainTip: null,
        fractureAtBlock: block.index,
        reason: 'MALFORMED_SHA256_HEX',
      };
    }

    if (block.prevHash !== expectedPrevHash) {
      return {
        verified: false,
        totalBlocks: blocks.length,
        chainTip: null,
        fractureAtBlock: block.index,
        reason: `PREV_HASH_MISMATCH at block #${block.index}`,
      };
    }

    const computed = await computeLedgerBlockHash({
      index: block.index,
      timestamp: block.timestamp,
      eventType: block.eventType,
      nodeId: block.nodeId,
      payloadDigest: block.payloadDigest,
      prevHash: block.prevHash,
    });

    if (computed !== block.hash) {
      return {
        verified: false,
        totalBlocks: blocks.length,
        chainTip: null,
        fractureAtBlock: block.index,
        reason: `HASH_MISMATCH at block #${block.index}`,
      };
    }

    expectedPrevHash = block.hash;
  }

  return {
    verified: true,
    totalBlocks: blocks.length,
    chainTip: expectedPrevHash,
    fractureAtBlock: null,
    reason: null,
  };
}
