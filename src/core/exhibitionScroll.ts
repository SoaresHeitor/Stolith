/**
 * STOLITH v6.2 - Zero-layout-thrash viewport-center chapter choreographer.
 * Caches chapter offsets on resize (zero per-scroll getBoundingClientRect calls)
 * and signals scroll-active throttling to the background 3D stage.
 */
export function mountExhibitionChoreography(
  chapters: readonly HTMLElement[],
  railLinks: readonly HTMLAnchorElement[],
): () => void {
  if (chapters.length === 0) return () => {};

  let activeId = '';
  let scheduled = false;
  let scrollIdleTimer: number | null = null;
  let isScrolling = false;
  let lastDocHeight = 0;
  let bounds: Array<{ el: HTMLElement; top: number; bottom: number }> = [];

  const measureBounds = (): void => {
    const scrollY = window.scrollY;
    lastDocHeight = document.documentElement.scrollHeight;
    bounds = chapters.map((el) => {
      const r = el.getBoundingClientRect();
      return { el, top: r.top + scrollY, bottom: r.bottom + scrollY };
    });
  };

  const setScrolling = (next: boolean): void => {
    if (isScrolling === next) return;
    isScrolling = next;
    window.dispatchEvent(new CustomEvent('stolith:scroll-3d', { detail: { scrolling: next } }));
  };

  const activate = (el: HTMLElement): void => {
    if (activeId === el.id) return;
    activeId = el.id;

    railLinks.forEach((a) => {
      const active = a.dataset.chapterLink === activeId;
      a.classList.toggle('border-signal', active);
      a.classList.toggle('text-signal', active);
      a.classList.toggle('font-bold', active);
      a.classList.toggle('border-[var(--color-line)]', !active);
      a.classList.toggle('text-[var(--color-signal-dim)]', !active);
    });

    const isNarrow = window.innerWidth < 1024;
    window.dispatchEvent(
      new CustomEvent('stolith:morph-specimen', {
        detail: {
          title: el.dataset.choreoTitle,
          geometryId: Number(el.dataset.choreoGeom ?? '0') as 0 | 1 | 2 | 3,
          renderMode: Number(el.dataset.choreoKernel ?? '0') as 0 | 1 | 2,
          doctrineCritical: el.dataset.choreoCritical === 'true',
          offsetX: isNarrow ? 0 : Number(el.dataset.choreoOffsetX ?? '0'),
          offsetY: isNarrow ? 0 : Number(el.dataset.choreoOffsetY ?? '0'),
          zoom: isNarrow ? 4.35 : Number(el.dataset.choreoZoom ?? '4.45'),
          yaw: Number(el.dataset.choreoYaw ?? '0.5'),
          pitch: Number(el.dataset.choreoPitch ?? '0.24'),
          sliceY: Number(el.dataset.choreoSlice ?? '1.0'),
        },
      }),
    );
  };

  const evaluateNearestChapter = (): void => {
    scheduled = false;
    if (bounds.length === 0 || document.documentElement.scrollHeight !== lastDocHeight) {
      measureBounds();
    }
    const midY = window.scrollY + window.innerHeight * 0.48;
    let bestEl = bounds[0]!.el;
    let bestDist = Number.POSITIVE_INFINITY;

    for (const b of bounds) {
      const dist = b.top <= midY && b.bottom >= midY ? 0 : Math.min(Math.abs(b.top - midY), Math.abs(b.bottom - midY));
      if (dist < bestDist) {
        bestDist = dist;
        bestEl = b.el;
      }
    }
    activate(bestEl);
  };

  const onScroll = (): void => {
    setScrolling(true);
    if (scrollIdleTimer !== null) window.clearTimeout(scrollIdleTimer);
    scrollIdleTimer = window.setTimeout(() => {
      scrollIdleTimer = null;
      setScrolling(false);
    }, 140);

    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(evaluateNearestChapter);
    }
  };

  const onResize = (): void => {
    measureBounds();
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(evaluateNearestChapter);
    }
  };

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const tag = (ev.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const modalOpen =
      !document.getElementById('command-matrix-modal')?.classList.contains('hidden') ||
      !document.getElementById('beta-access-modal')?.classList.contains('hidden') ||
      !document.getElementById('stolith-evidence-lightbox')?.classList.contains('hidden');
    if (modalOpen) return;

    const currentIdx = Math.max(0, chapters.findIndex((c) => c.id === activeId));
    if (ev.key >= '0' && ev.key <= '5') {
      const idx = Number(ev.key);
      chapters[idx]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (ev.key === 'j' || ev.key === 'J') {
      chapters[Math.min(chapters.length - 1, currentIdx + 1)]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (ev.key === 'k' || ev.key === 'K') {
      chapters[Math.max(0, currentIdx - 1)]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('keydown', onKeyDown);
  measureBounds();
  evaluateNearestChapter();

  return () => {
    if (scrollIdleTimer !== null) window.clearTimeout(scrollIdleTimer);
    setScrolling(false);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('keydown', onKeyDown);
  };
}
