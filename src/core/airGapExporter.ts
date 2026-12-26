import type { LedgerBlock } from './ledgerVerifier';
import type { DoctrineInvariant } from '../data/doctrine';
import type { StolithManifestV6 } from './manifest.schema';
import { toPublicManifest, type PublicStolithManifest } from './publicManifest';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generates a completely self-contained, zero-network Air-Gap HTML snapshot
 * of the redacted STOLITH v6.0 Sovereign Suite, SHA-256 Ledger, and 10 Immutable Invariants.
 */
export function buildAirGapSnapshotHtml(
  suite: readonly (StolithManifestV6 | PublicStolithManifest)[],
  ledger: readonly LedgerBlock[],
  invariants: readonly DoctrineInvariant[],
  exportedAt = new Date().toISOString(),
): string {
  const safeSuite = suite.map((raw) => ('disclosureLevel' in raw ? raw : toPublicManifest(raw)));
  const nodeRows = safeSuite
    .map((n) => {
      const accessLine = n.liveDeploymentUrl
        ? `LIVE_PUBLIC: ${escapeHtml(n.liveDeploymentUrl)}`
        : n.repositoryVisibility === 'PRIVATE_VAULT'
          ? 'PRIVATE REPOSITORY // CLEARANCE REQUIRED'
          : 'PUBLIC';

      const artifactItems =
        n.artifacts.length > 0
          ? n.artifacts
              .map((a) => {
                const refLabel = a.kind === 'GATED_BETA_PACKAGE' ? 'ACCESS ON REQUEST (GATED BETA)' : a.href;
                return `<li><code>${escapeHtml(a.platform.toUpperCase())}</code> - ${escapeHtml(a.label)} (<code>${escapeHtml(a.filename)}</code> · ${escapeHtml(a.kind)})<br><code>REF: ${escapeHtml(refLabel)}</code><br><code>SHA-256: ${escapeHtml(a.verifiedSha256 ?? 'LIVE WEB DEPLOYMENT')}</code></li>`;
              })
              .join('')
          : '<li><code>PRIVATE_VAULT</code> - No public staged binary attached.</li>';

      return `<section class="card"><h3>${escapeHtml(n.nodeCode)} // ${escapeHtml(n.name)} (v${escapeHtml(n.version)})</h3><p>${escapeHtml(n.headline)}</p><p><strong>CATEGORY:</strong> ${escapeHtml(n.categoryLabel)} | <strong>STRATUM:</strong> ${escapeHtml(n.stratum)} | <strong>ACCESS:</strong> ${accessLine}</p><p><strong>STACK:</strong> ${escapeHtml(n.stack.join(', '))}</p><ul>${artifactItems}</ul></section>`;
    })
    .join('\n');

  const invRows = invariants
    .map(
      (i) =>
        `<tr><td><strong>${escapeHtml(i.code)}</strong></td><td>${escapeHtml(i.title)}</td><td>${escapeHtml(i.summary)}</td></tr>`,
    )
    .join('\n');

  const ledgerRows = ledger
    .map(
      (b) =>
        `<tr><td>#${b.index}</td><td>${escapeHtml(b.timestamp)}</td><td>${escapeHtml(b.eventType)}</td><td>${escapeHtml(b.nodeId)}</td><td><code>${escapeHtml(b.hash)}</code></td></tr>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>STOLITH v6.0 // AIR-GAP SNAPSHOT</title>
<style>
*{box-sizing:border-box;border-radius:0}
body{margin:0;padding:24px;background:#050505;color:#FFFFFF;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;line-height:1.5}
h1,h2,h3{margin:0 0 8px 0;text-transform:uppercase;letter-spacing:.12em}
.card{border:1px solid #FFFFFF;padding:12px;margin-bottom:12px}
table{width:100%;border-collapse:collapse;margin-bottom:16px}
th,td{border:1px solid #FFFFFF;padding:6px 8px;text-align:left;vertical-align:top;word-break:break-all}
.crit{color:#FF0000}
</style>
</head>
<body>
<header class="card">
<h1>STOLITH // AIR-GAP DOCTRINE &amp; MANIFEST SNAPSHOT</h1>
<p>SCHEMA v6.0 // EXPORTED: ${escapeHtml(exportedAt)} // 100% LOCAL · ZERO EXTERNAL NETWORK DEPENDENCIES</p>
</header>
<h2>I. SOVEREIGN SUITE (${suite.length} SYSTEMS)</h2>
${nodeRows}
<h2>II. IMMUTABLE INVARIANTS (${invariants.length})</h2>
<table><thead><tr><th>CODE</th><th>TITLE</th><th>DIRECTIVE</th></tr></thead><tbody>${invRows}</tbody></table>
<h2>III. PROOF-OF-WORK LEDGER (${ledger.length} BLOCKS)</h2>
<table><thead><tr><th>IDX</th><th>TIMESTAMP</th><th>EVENT</th><th>NODE</th><th>HASH</th></tr></thead><tbody>${ledgerRows}</tbody></table>
</body>
</html>\n`;
}
