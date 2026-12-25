export interface IsometricSliceInput {
  index: number;
  designation: string;
  normalizedHeight: number;
  docAnchor?: string;
}

export interface IsometricMonolithOptions {
  title: string;
  geometryId: 0 | 1 | 2 | 3;
  sliceY: number;
  slices: readonly IsometricSliceInput[];
  width?: number;
  height?: number;
  offsetX?: number;
  compactAnnotations?: boolean;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMonumentSilhouette(
  geometryId: 0 | 1 | 2 | 3,
  cx: number,
  baseY: number,
  totalH: number,
): string {
  const topY = baseY - totalH;
  const midY = baseY - totalH * 0.5;

  if (geometryId === 0) {
    // MONUMENT 0: DEMIARCH v33.0 - Sovereign Palace Grand Nave & Dual Floating WGC Monoliths
    const cols = [-110, -76, 76, 110]
      .map(
        (dx) =>
          `<rect x="${cx + dx - 7}" y="${topY + 42}" width="14" height="${totalH - 58}" fill="#050505" stroke="#FFFFFF" stroke-width="1.1"/>`,
      )
      .join('');
    return [
      `<rect x="${cx - 128}" y="${baseY - 16}" width="256" height="16" fill="#050505" stroke="#FFFFFF" stroke-width="1.3"/>`,
      `<rect x="${cx - 32}" y="${baseY - 12}" width="64" height="8" fill="#FFFFFF" fill-opacity="0.16" stroke="#FFFFFF" stroke-width="0.9"/>`,
      cols,
      `<rect x="${cx - 122}" y="${topY + 28}" width="244" height="14" fill="#050505" stroke="#FFFFFF" stroke-width="1.3"/>`,
      // Dual floating WGC Monolith quads docked in the nave
      `<rect x="${cx - 64}" y="${midY - 34}" width="54" height="62" fill="#050505" stroke="#FFFFFF" stroke-width="1.5"/>`,
      `<line x1="${cx - 58}" y1="${midY - 24}" x2="${cx - 16}" y2="${midY - 24}" stroke="#FF0000" stroke-width="1.4"/>`,
      `<rect x="${cx + 10}" y="${midY - 34}" width="54" height="62" fill="#050505" stroke="#FFFFFF" stroke-width="1.5"/>`,
      `<line x1="${cx + 16}" y1="${midY - 24}" x2="${cx + 58}" y2="${midY - 24}" stroke="#FF0000" stroke-width="1.4"/>`,
      `<polygon points="${cx},${topY} ${cx + 18},${topY + 18} ${cx},${topY + 36} ${cx - 18},${topY + 18}" fill="#050505" stroke="#FFFFFF" stroke-width="1.2"/>`,
    ].join('');
  }

  if (geometryId === 1) {
    // MONUMENT 1: ERUDIA OS - Schwarzschild Event Horizon, Accretion Disk & Geodesic Icosahedron Core
    return [
      `<line x1="${cx}" y1="${topY}" x2="${cx}" y2="${baseY}" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="1"/>`,
      `<ellipse cx="${cx}" cy="${midY}" rx="120" ry="26" transform="rotate(-14 ${cx} ${midY})" fill="none" stroke="#FFFFFF" stroke-width="1.2" stroke-dasharray="10 4"/>`,
      `<circle cx="${cx}" cy="${midY}" r="84" fill="none" stroke="#FFFFFF" stroke-width="1.2"/>`,
      `<ellipse cx="${cx}" cy="${midY}" rx="84" ry="34" fill="none" stroke="#FFFFFF" stroke-width="1.1"/>`,
      `<ellipse cx="${cx}" cy="${midY}" rx="84" ry="34" transform="rotate(60 ${cx} ${midY})" fill="none" stroke="#FFFFFF" stroke-width="1"/>`,
      `<ellipse cx="${cx}" cy="${midY}" rx="84" ry="34" transform="rotate(-60 ${cx} ${midY})" fill="none" stroke="#FFFFFF" stroke-width="1"/>`,
      `<polygon points="${cx},${midY - 82} ${cx + 72},${midY - 26} ${cx + 44},${midY + 68} ${cx - 44},${midY + 68} ${cx - 72},${midY - 26}" fill="none" stroke="#FFFFFF" stroke-width="1.1"/>`,
      `<circle cx="${cx}" cy="${midY}" r="36" fill="#050505" stroke="#FFFFFF" stroke-width="1.8"/>`,
      `<circle cx="${cx}" cy="${midY}" r="44" fill="none" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="1"/>`,
    ].join('');
  }

  if (geometryId === 2) {
    // MONUMENT 2: AGON v2.0 - Panopticon Sentinel Eye & 7-Daemon Citadel
    const pillars = [-102, -68, -34, 0, 34, 68, 102]
      .map(
        (dx) =>
          `<rect x="${cx + dx - 7}" y="${topY + 20}" width="14" height="${totalH - 34}" fill="#050505" stroke="#FFFFFF" stroke-width="1.1"/>`,
      )
      .join('');
    return [
      `<rect x="${cx - 120}" y="${baseY - 14}" width="240" height="14" fill="#050505" stroke="#FFFFFF" stroke-width="1.4"/>`,
      pillars,
      `<rect x="${cx - 114}" y="${topY + 46}" width="228" height="14" fill="#050505" stroke="#FFFFFF" stroke-width="1.4"/>`,
      `<rect x="${cx - 114}" y="${baseY - 58}" width="228" height="14" fill="#050505" stroke="#FFFFFF" stroke-width="1.4"/>`,
      // Sentinel Eye armored aperture & shutters
      `<rect x="${cx - 64}" y="${midY - 38}" width="128" height="76" fill="#050505" stroke="#FFFFFF" stroke-width="1.6"/>`,
      `<polygon points="${cx - 56},${midY} ${cx - 24},${midY - 22} ${cx + 24},${midY - 22} ${cx + 56},${midY} ${cx + 24},${midY + 22} ${cx - 24},${midY + 22}" fill="#050505" stroke="#FFFFFF" stroke-width="1.4"/>`,
      `<circle cx="${cx}" cy="${midY}" r="14" fill="#050505" stroke="#FF0000" stroke-width="1.8"/>`,
      `<circle cx="${cx}" cy="${midY}" r="4" fill="#FF0000"/>`,
    ].join('');
  }

  // MONUMENT 3: KITHORD v14.0 - Waveguide Guitar, Helmholtz Cavity, 6 Strings & Chromagram Halo
  const strings = [-15, -9, -3, 3, 9, 15]
    .map(
      (dx) =>
        `<line x1="${cx + dx}" y1="${topY + 26}" x2="${cx + dx}" y2="${baseY - 28}" stroke="#FFFFFF" stroke-width="1"/>`,
    )
    .join('');
  const frets = Array.from({ length: 8 }, (_, i) => {
    const y = topY + 48 + i * 16;
    return `<line x1="${cx - 21}" y1="${y}" x2="${cx + 21}" y2="${y}" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="1"/>`;
  }).join('');
  return [
    `<ellipse cx="${cx}" cy="${baseY - 56}" rx="68" ry="50" fill="#050505" stroke="#FFFFFF" stroke-width="1.5"/>`,
    `<ellipse cx="${cx}" cy="${baseY - 102}" rx="48" ry="32" fill="#050505" stroke="#FFFFFF" stroke-width="1.3"/>`,
    `<rect x="${cx - 22}" y="${topY + 34}" width="44" height="${totalH - 58}" fill="#050505" stroke="#FFFFFF" stroke-width="1.2"/>`,
    `<rect x="${cx - 28}" y="${topY + 6}" width="56" height="28" fill="#050505" stroke="#FFFFFF" stroke-width="1.3"/>`,
    `<circle cx="${cx}" cy="${baseY - 64}" r="28" fill="#050505" stroke="#FFFFFF" stroke-width="1.4"/>`,
    `<circle cx="${cx}" cy="${baseY - 64}" r="18" fill="none" stroke="#FFFFFF" stroke-opacity="0.5" stroke-width="1"/>`,
    `<circle cx="${cx}" cy="${topY + 22}" r="42" fill="none" stroke="#FFFFFF" stroke-width="1.1" stroke-dasharray="5 4"/>`,
    frets,
    strings,
  ].join('');
}

export function renderIsometricMonolithSvg(opts: IsometricMonolithOptions): string {
  const width = opts.width ?? 640;
  const height = opts.height ?? 360;
  const sliceY = Math.max(0, Math.min(1, opts.sliceY));
  const compact = Boolean(opts.compactAnnotations);
  const offsetPx = (opts.offsetX ?? 0) * (width * 0.56);
  const cx = Math.round((compact ? width * 0.5 : width * 0.4) + offsetPx);
  const baseY = height - (compact ? 64 : 34);
  const totalH = height - (compact ? 140 : 76);
  const yAt = (h: number): number => Math.round(baseY - h * totalH);
  const cutY = yAt(sliceY);

  const sliceMarkers = compact
    ? ''
    : opts.slices
        .map((s) => {
          const y = yAt(Math.max(0.05, Math.min(1, s.normalizedHeight)));
          const active = Math.abs(s.normalizedHeight - sliceY) <= 0.08;
          const col = active ? '#FF0000' : '#FFFFFF';
          const op = active ? '1' : '0.6';
          return `<line x1="${cx + 128}" y1="${y}" x2="${cx + 152}" y2="${y}" stroke="${col}" stroke-opacity="${op}" stroke-width="1"/><text x="${cx + 158}" y="${y + 3}" fill="${col}" fill-opacity="${op}" font-family="ui-monospace, monospace" font-size="10">[0${s.index}] ${escapeXml(s.designation.slice(0, 24))}</text>`;
        })
        .join('');

  const laserLine = compact
    ? ''
    : `<line x1="16" y1="${cutY}" x2="${cx + 124}" y2="${cutY}" stroke="#FF0000" stroke-width="1.8" stroke-dasharray="6 3"/><text x="16" y="${Math.max(16, cutY - 6)}" fill="#FF0000" font-family="ui-monospace, monospace" font-size="10" font-weight="bold">LASER Y=${sliceY.toFixed(2)}</text>`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="${height}" role="img" aria-label="${escapeXml(opts.title)} 1-bit architectural elevation" style="background:#050505;display:block">`,
    `<rect x="0" y="0" width="${width}" height="${height}" fill="#050505"/>`,
    renderMonumentSilhouette(opts.geometryId, cx, baseY, totalH),
    sliceMarkers,
    laserLine,
    `</svg>`,
  ].join('');
}
