/**
 * STOLITH v6.2 - Deterministic viewport-center chapter choreographer.
 * Immune to tall-card IntersectionObserver threshold failures & fast-scroll desyncs (A-06).
 */
export function mountExhibitionChoreography(
  chapters: readonly HTMLElement[],
  railLinks: readonly HTMLAnchorElement[],
): () => void {
  if (chapters.length === 0) return () => {};

  let activeId = '';
  let scheduled = false;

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
          offsetY: Number(el.dataset.choreoOffsetY ?? '0'),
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
    const midY = window.innerHeight * 0.48;
    let bestEl = chapters[0]!;
    let bestDist = Number.POSITIVE_INFINITY;

    for (const el of chapters) {
      const r = el.getBoundingClientRect();
      // If chapter spans viewport midpoint, distance is 0 (deterministic priority)
      const dist = r.top <= midY && r.bottom >= midY ? 0 : Math.min(Math.abs(r.top - midY), Math.abs(r.bottom - midY));
      if (dist < bestDist) {
        bestDist = dist;
        bestEl = el;
      }
    }
    activate(bestEl);
  };

  const onScrollOrResize = (): void => {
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

  window.addEventListener('scroll', onScrollOrResize, { passive: true });
  window.addEventListener('resize', onScrollOrResize, { passive: true });
  window.addEventListener('keydown', onKeyDown);
  evaluateNearestChapter();

  return () => {
    window.removeEventListener('scroll', onScrollOrResize);
    window.removeEventListener('resize', onScrollOrResize);
    window.removeEventListener('keydown', onKeyDown);
  };
}
