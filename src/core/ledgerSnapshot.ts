import fs from 'node:fs';
import path from 'node:path';
import {
  GENESIS_PREV_HASH,
  verifyStolithLedgerChain,
  type LedgerBlock,
  type LedgerVerificationReport,
} from './ledgerVerifier';

export interface LedgerSnapshot {
  blocks: readonly LedgerBlock[];
  report: LedgerVerificationReport;
  tipHash: string;
  blockCount: number;
}

/**
 * Build-time loader for `.ledger/events.jsonl`.
 * Used strictly in Astro server/build frontmatter (zero client bundle impact).
 */
export async function loadLedgerSnapshot(): Promise<LedgerSnapshot> {
  const ledgerPath = path.resolve('.ledger/events.jsonl');
  if (!fs.existsSync(ledgerPath)) {
    const emptyReport = await verifyStolithLedgerChain([]);
    return {
      blocks: [],
      report: emptyReport,
      tipHash: GENESIS_PREV_HASH,
      blockCount: 0,
    };
  }

  const rawLines = fs
    .readFileSync(ledgerPath, 'utf8')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const blocks = rawLines.map((line) => JSON.parse(line) as LedgerBlock);
  const report = await verifyStolithLedgerChain(blocks);

  return {
    blocks,
    report,
    tipHash: report.chainTip ?? GENESIS_PREV_HASH,
    blockCount: blocks.length,
  };
}
