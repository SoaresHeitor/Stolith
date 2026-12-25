import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  GENESIS_PREV_HASH,
  computeLedgerBlockHash,
  verifyStolithLedgerChain,
  type LedgerBlock,
} from '../src/core/ledgerVerifier';

async function makeBlock(
  index: number,
  prevHash: string,
  eventType = 'TEST_EVENT',
  nodeId = 'agon-v2',
): Promise<LedgerBlock> {
  const base = {
    index,
    timestamp: `2026-12-25T12:00:0${index}.000Z`,
    eventType,
    nodeId,
    payloadDigest: String(index).repeat(64).slice(0, 64),
    prevHash,
  };
  const hash = await computeLedgerBlockHash(base);
  return { ...base, hash };
}

describe('verifyStolithLedgerChain', () => {
  it('verifies empty ledger cleanly', async () => {
    const report = await verifyStolithLedgerChain([]);
    expect(report.verified).toBe(true);
    expect(report.totalBlocks).toBe(0);
    expect(report.chainTip).toBe(GENESIS_PREV_HASH);
  });

  it('verifies the live .ledger/events.jsonl genesis chain', async () => {
    const raw = fs.readFileSync(path.resolve('.ledger/events.jsonl'), 'utf8');
    const blocks = raw
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as LedgerBlock);
    const report = await verifyStolithLedgerChain(blocks);
    expect(report.verified).toBe(true);
    expect(report.totalBlocks).toBeGreaterThanOrEqual(1);
    expect(report.fractureAtBlock).toBeNull();
  });

  it('verifies a valid multi-block chain', async () => {
    const b0 = await makeBlock(0, GENESIS_PREV_HASH, 'GENESIS_SEAL', 'stolith-monolith');
    const b1 = await makeBlock(1, b0.hash, 'NODE_SEAL', 'erudia-os');
    const report = await verifyStolithLedgerChain([b0, b1]);
    expect(report.verified).toBe(true);
    expect(report.chainTip).toBe(b1.hash);
  });

  it('detects single-bit payload tamper', async () => {
    const b0 = await makeBlock(0, GENESIS_PREV_HASH);
    const tampered = { ...b0, eventType: 'TAMPERED_EVENT' };
    const report = await verifyStolithLedgerChain([tampered]);
    expect(report.verified).toBe(false);
    expect(report.fractureAtBlock).toBe(0);
    expect(report.reason).toContain('HASH_MISMATCH');
  });

  it('detects prevHash break and index discontinuity', async () => {
    const b0 = await makeBlock(0, GENESIS_PREV_HASH);
    const b1BadPrev = await makeBlock(1, 'f'.repeat(64));
    const r1 = await verifyStolithLedgerChain([b0, b1BadPrev]);
    expect(r1.verified).toBe(false);
    expect(r1.fractureAtBlock).toBe(1);

    const b2Skipped = await makeBlock(2, b0.hash);
    const r2 = await verifyStolithLedgerChain([b0, b2Skipped]);
    expect(r2.verified).toBe(false);
    expect(r2.fractureAtBlock).toBe(2);
    expect(r2.reason).toContain('INDEX_DISCONTINUITY');
  });

  it('detects malformed hex hash', async () => {
    const b0 = await makeBlock(0, GENESIS_PREV_HASH);
    const report = await verifyStolithLedgerChain([{ ...b0, hash: 'xyz' }]);
    expect(report.verified).toBe(false);
    expect(report.reason).toBe('MALFORMED_SHA256_HEX');
  });
});
