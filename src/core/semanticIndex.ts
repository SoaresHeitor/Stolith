/**
 * Lightweight zero-dependency quantized semantic index (int8 cosine projection).
 * Used both at build time (`scripts/generate_llms_txt.ts`) and lazy-loaded by CommandMatrix.
 */
export const SEMANTIC_DIM = 32;

export interface SemanticIndexEntry {
  id: string;
  kind: 'node' | 'route' | 'slice' | 'invariant';
  title: string;
  subtitle: string;
  href: string;
  vec: number[]; // int8 values in [-127, 127]
}

export interface SemanticIndexDocument {
  schemaVersion: '6.0';
  dim: number;
  entries: SemanticIndexEntry[];
}

function fnv1a(token: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function tokenizeText(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

/** Deterministic signed feature-hashing vector quantized to int8 [-127..127]. */
export function encodeQuantizedVector(text: string, dim = SEMANTIC_DIM): number[] {
  const accum = new Float64Array(dim);
  const tokens = tokenizeText(text);

  for (const token of tokens) {
    const h = fnv1a(token);
    const idx = h % dim;
    const sign = ((h >>> 16) & 1) === 0 ? 1 : -1;
    accum[idx] = (accum[idx] ?? 0) + sign;

    if (token.length >= 4) {
      const ph = fnv1a(`p:${token.slice(0, 3)}`);
      const pidx = ph % dim;
      const psign = ((ph >>> 16) & 1) === 0 ? 0.5 : -0.5;
      accum[pidx] = (accum[pidx] ?? 0) + psign;
    }
  }

  let normSq = 0;
  for (let i = 0; i < dim; i++) {
    normSq += (accum[i] ?? 0) * (accum[i] ?? 0);
  }
  const norm = Math.sqrt(normSq);
  if (norm === 0) {
    return new Array<number>(dim).fill(0);
  }

  return Array.from(accum, (v) => Math.max(-127, Math.min(127, Math.round((v / norm) * 127))));
}

export function cosineSimilarityInt8(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function searchSemanticIndex(
  index: SemanticIndexDocument,
  query: string,
  limit = 10,
): SemanticIndexEntry[] {
  const cleaned = query.trim().replace(/^\/+/, '').toLowerCase();
  if (!cleaned) {
    return index.entries.slice(0, limit);
  }

  const queryVec = encodeQuantizedVector(cleaned, index.dim);
  const scored = index.entries.map((entry) => {
    const titleLower = entry.title.toLowerCase();
    const titleCore = titleLower.replace(/^rank-\d+\s+/, '');
    const idLower = entry.id.toLowerCase();
    const subLower = entry.subtitle.toLowerCase();
    const titleMatch = titleLower.includes(cleaned);
    const idMatch = idLower.includes(cleaned);
    const titleBoost = titleMatch ? 1.25 : 0;
    const prefixBoost = titleLower.startsWith(cleaned) || titleCore.startsWith(cleaned) ? 0.35 : 0;
    const idBoost = idMatch ? 0.85 : 0;
    const subBoost = subLower.includes(cleaned) ? 0.30 : 0;
    const nodePriority = entry.kind === 'node' && (titleMatch || idMatch) ? 1.15 : 0;
    const vecScore = cosineSimilarityInt8(queryVec, entry.vec);
    return { entry, score: vecScore + titleBoost + prefixBoost + idBoost + subBoost + nodePriority };
  });

  scored.sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title));
  return scored
    .filter((item) => item.score > 0.08)
    .slice(0, limit)
    .map((item) => item.entry);
}
