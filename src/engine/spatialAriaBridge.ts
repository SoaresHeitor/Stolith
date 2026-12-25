/**
 * STOLITH-INV-008 Tier 3: Accessible ARIA `role="treegrid"` Spatial Bridge.
 * Provides deterministic keyboard navigation across nodes & architectural slices.
 */
export interface SpatialTreeNode {
  id: string;
  label: string;
  stratum: string;
  href: string;
  children: Array<{
    id: string;
    label: string;
    subsystem: string;
    height: number;
    href: string;
  }>;
}

export interface FlattenedSpatialRow {
  rowId: string;
  level: 1 | 2;
  label: string;
  meta: string;
  href: string;
}

export function flattenSpatialTree(nodes: readonly SpatialTreeNode[]): FlattenedSpatialRow[] {
  const rows: FlattenedSpatialRow[] = [];
  for (const node of nodes) {
    rows.push({
      rowId: node.id,
      level: 1,
      label: node.label,
      meta: node.stratum.toUpperCase(),
      href: node.href,
    });
    for (const child of node.children) {
      rows.push({
        rowId: child.id,
        level: 2,
        label: child.label,
        meta: `H=${child.height.toFixed(2)} // ${child.subsystem}`,
        href: child.href,
      });
    }
  }
  return rows;
}

export function computeNextFocusIndex(
  currentIndex: number,
  key: string,
  totalRows: number,
): number {
  if (totalRows <= 0) return 0;
  const clamped = Math.max(0, Math.min(totalRows - 1, currentIndex));
  switch (key) {
    case 'ArrowDown':
      return Math.min(totalRows - 1, clamped + 1);
    case 'ArrowUp':
      return Math.max(0, clamped - 1);
    case 'Home':
      return 0;
    case 'End':
      return totalRows - 1;
    default:
      return clamped;
  }
}

export function mountSpatialTreeGrid(root: HTMLElement): () => void {
  const rows = Array.from(root.querySelectorAll<HTMLElement>('[role="row"][tabindex]'));
  if (rows.length === 0) return () => {};

  const setActive = (nextIdx: number): void => {
    rows.forEach((row, idx) => {
      row.setAttribute('tabindex', idx === nextIdx ? '0' : '-1');
      row.setAttribute('aria-selected', idx === nextIdx ? 'true' : 'false');
    });
    rows[nextIdx]?.focus();
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    const active = (ev.target as HTMLElement | null)?.closest('[role="row"][tabindex]') as HTMLElement | null;
    if (!active) return;
    const idx = rows.indexOf(active);
    if (idx === -1) return;

    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp' || ev.key === 'Home' || ev.key === 'End') {
      ev.preventDefault();
      setActive(computeNextFocusIndex(idx, ev.key, rows.length));
    } else if (ev.key === 'Enter') {
      const link = active.querySelector<HTMLAnchorElement>('a[href]');
      if (link) {
        ev.preventDefault();
        link.click();
      }
    }
  };

  root.addEventListener('keydown', onKeyDown);
  return () => root.removeEventListener('keydown', onKeyDown);
}
