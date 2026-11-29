const BLOG_TOC_ROOT = '[data-blog-toc]';
const TOC_GROUP = '[data-toc-group]';
const TOC_SUBLIST = '[data-toc-sublist]';
const TOC_TOGGLE = '[data-toc-toggle]';
const TOC_LINK = '[data-toc-link]';
const TOC_PARENT_LINK = '[data-toc-parent-link]';
const HEADING_TARGET_SELECTOR = '.blog-prose :is(h2, h3)[id]';

const DESKTOP_BREAKPOINT_QUERY = '(min-width: 1024px)';
const CLICK_LOCK_DURATION_MS = 650;
const MIN_READING_LINE_PX = 180;
const READING_LINE_RATIO = 0.28;
const DEFAULT_VIEWPORT_HEIGHT = 800;

export interface TocGroupModel {
  id: string;
  childIds: string[];
}

export interface TocResolvedState {
  activeId: string;
  expandedGroupId: string | null;
  activeParentId: string | null;
}

/**
 * Computes the vertical reading-line threshold in the upper third of the viewport.
 */
export function getReadingLineOffset(viewportHeight: number): number {
  const safeHeight =
    viewportHeight > 0 ? viewportHeight : DEFAULT_VIEWPORT_HEIGHT;
  return Math.max(
    MIN_READING_LINE_PX,
    Math.round(safeHeight * READING_LINE_RATIO),
  );
}

/**
 * Resolves which heading is active, which parent group (if any) should be expanded,
 * and whether a parent group has an active child heading.
 */
export function resolveTocStateForHeading(
  groups: readonly TocGroupModel[],
  activeId: string,
): TocResolvedState {
  for (const group of groups) {
    if (group.id === activeId) {
      return {
        activeId,
        expandedGroupId: group.childIds.length > 0 ? group.id : null,
        activeParentId: null,
      };
    }

    if (group.childIds.includes(activeId)) {
      return {
        activeId,
        expandedGroupId: group.id,
        activeParentId: group.id,
      };
    }
  }

  return {
    activeId,
    expandedGroupId: null,
    activeParentId: null,
  };
}

function readGroupModels(root: Element): TocGroupModel[] {
  const groups = Array.from(root.querySelectorAll<HTMLElement>(TOC_GROUP));
  return groups.map((group) => {
    const id = group.getAttribute('data-toc-group') ?? '';
    const childLinks = Array.from(
      group.querySelectorAll<HTMLElement>(`${TOC_SUBLIST} ${TOC_LINK}`),
    );
    const childIds = childLinks
      .map((link) => link.getAttribute('data-toc-link') ?? '')
      .filter((childId) => childId.length > 0);
    return { id, childIds };
  });
}

function setExpandedGroup(root: Element, groupId: string | null): void {
  const groups = Array.from(root.querySelectorAll<HTMLElement>(TOC_GROUP));
  for (const group of groups) {
    const sublistWrap = group.querySelector<HTMLElement>(TOC_SUBLIST);
    if (!sublistWrap) continue;

    const currentGroupId = group.getAttribute('data-toc-group');
    const expanded = groupId !== null && currentGroupId === groupId;

    group.setAttribute('data-expanded', expanded ? 'true' : 'false');

    const toggle = group.querySelector<HTMLElement>(TOC_TOGGLE);
    if (toggle) {
      toggle.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    }

    if (expanded) {
      sublistWrap.removeAttribute('inert');
    } else {
      sublistWrap.setAttribute('inert', '');
    }
  }
}

function applyActiveHeading(root: Element, headingId: string): void {
  const models = readGroupModels(root);
  const state = resolveTocStateForHeading(models, headingId);

  const links = Array.from(root.querySelectorAll<HTMLElement>(TOC_LINK));
  for (const link of links) {
    const isActive = link.getAttribute('data-toc-link') === state.activeId;
    link.classList?.toggle('target-current', isActive);
    link.setAttribute('aria-current', isActive ? 'true' : 'false');
  }

  const groups = Array.from(root.querySelectorAll<HTMLElement>(TOC_GROUP));
  for (const group of groups) {
    const isParentOfActive =
      state.activeParentId !== null &&
      group.getAttribute('data-toc-group') === state.activeParentId;
    group.setAttribute(
      'data-has-active-child',
      isParentOfActive ? 'true' : 'false',
    );
  }

  setExpandedGroup(root, state.expandedGroupId);
}

function closeMobileDetails(root: HTMLElement): void {
  if (root.getAttribute('data-blog-toc') !== 'mobile') return;
  if ('open' in root) {
    (root as HTMLDetailsElement).open = false;
  }
  root.removeAttribute('open');
}

/**
 * Initializes exclusive collapsible H1->H2 groups, blinking active cursor tracking,
 * mobile auto-close on link click, and passive rAF-throttled desktop scroll tracking.
 */
export function initBlogToc(
  doc: Document = document,
  win: Window = window,
): () => void {
  const roots = Array.from(doc.querySelectorAll<HTMLElement>(BLOG_TOC_ROOT));
  if (roots.length === 0) {
    return () => {};
  }

  // Ensure collapsed sublists receive `inert` on JS boot while leaving SSR HTML accessible without JS
  for (const root of roots) {
    const groups = Array.from(root.querySelectorAll<HTMLElement>(TOC_GROUP));
    const initialExpanded = groups.find(
      (g) => g.getAttribute('data-expanded') === 'true',
    );
    setExpandedGroup(
      root,
      initialExpanded?.getAttribute('data-toc-group') ?? null,
    );
  }

  let currentActiveId: string | null = null;
  let lockUntil = 0;
  let rafId: number | null = null;

  const syncAllRoots = (headingId: string, force = false): void => {
    if (!force && headingId === currentActiveId) {
      return;
    }
    currentActiveId = headingId;
    for (const root of roots) {
      applyActiveHeading(root, headingId);
    }
  };

  const cleanupClickHandlers: Array<() => void> = [];

  for (const root of roots) {
    const handleClick = (
      event: MouseEvent | { target: unknown; preventDefault?: () => void },
    ): void => {
      const target = event.target as Element | null;
      if (!target) return;

      const toggleBtn = target.closest?.(TOC_TOGGLE) as HTMLElement | null;
      if (toggleBtn) {
        const group = toggleBtn.closest?.(TOC_GROUP) as HTMLElement | null;
        const groupId = group?.getAttribute('data-toc-group') ?? null;
        if (!group || !groupId) return;

        const isOpen = group.getAttribute('data-expanded') === 'true';
        setExpandedGroup(root, isOpen ? null : groupId);
        return;
      }

      const link = target.closest?.(TOC_LINK) as HTMLElement | null;
      if (!link) return;

      const targetId = link.getAttribute('data-toc-link');
      if (!targetId) return;

      const isParentLink = link.matches(TOC_PARENT_LINK);
      if (isParentLink) {
        const group = link.closest?.(TOC_GROUP) as HTMLElement | null;
        const isOpen = group?.getAttribute('data-expanded') === 'true';
        if (isOpen) {
          event.preventDefault?.();
          setExpandedGroup(root, null);
          return;
        }
      }

      lockUntil = Date.now() + CLICK_LOCK_DURATION_MS;
      syncAllRoots(targetId, true);
      closeMobileDetails(root);
    };

    root.addEventListener('click', handleClick as EventListener);
    cleanupClickHandlers.push(() => {
      root.removeEventListener('click', handleClick as EventListener);
    });
  }

  const desktopRoot =
    roots.find((root) => root.getAttribute('data-blog-toc') === 'desktop') ??
    roots[0];

  const validIds = new Set(
    Array.from(desktopRoot.querySelectorAll<HTMLElement>(TOC_LINK))
      .map((el) => el.getAttribute('data-toc-link') ?? '')
      .filter((id) => id.length > 0),
  );

  const observedHeadings = Array.from(
    doc.querySelectorAll<HTMLElement>(HEADING_TARGET_SELECTOR),
  ).filter((heading) => validIds.has(heading.id));

  const computeActiveHeadingId = (): string | null => {
    if (observedHeadings.length === 0) {
      return null;
    }

    const viewportHeight = win.innerHeight ?? DEFAULT_VIEWPORT_HEIGHT;
    const docEl = doc.documentElement;
    const scrollBottom = (win.scrollY ?? 0) + viewportHeight;
    if (
      docEl?.scrollHeight &&
      docEl.scrollHeight > viewportHeight &&
      scrollBottom >= docEl.scrollHeight - 48
    ) {
      return observedHeadings[observedHeadings.length - 1]?.id ?? null;
    }

    const readingLine = getReadingLineOffset(viewportHeight);
    let candidateId: string | null = null;

    for (const heading of observedHeadings) {
      const top = heading.getBoundingClientRect?.().top;
      if (typeof top === 'number' && top <= readingLine) {
        candidateId = heading.id;
      }
    }

    return candidateId ?? observedHeadings[0]?.id ?? null;
  };

  let scrollSpyActive = false;

  const scheduleSync = (): void => {
    if (rafId !== null || Date.now() < lockUntil) {
      return;
    }

    const raf = win.requestAnimationFrame;
    if (typeof raf === 'function') {
      rafId = raf(() => {
        rafId = null;
        if (Date.now() < lockUntil) return;
        const activeId = computeActiveHeadingId();
        if (activeId) {
          syncAllRoots(activeId);
        }
      });
    } else {
      const activeId = computeActiveHeadingId();
      if (activeId) {
        syncAllRoots(activeId);
      }
    }
  };

  const handleScrollEnd = (): void => {
    lockUntil = 0;
    const activeId = computeActiveHeadingId();
    if (activeId) {
      syncAllRoots(activeId);
    }
  };

  const startScrollSpy = (): void => {
    if (scrollSpyActive || observedHeadings.length === 0) return;
    scrollSpyActive = true;

    win.addEventListener('scroll', scheduleSync, { passive: true });
    win.addEventListener('resize', scheduleSync, { passive: true });
    doc.addEventListener('scrollend', handleScrollEnd, { passive: true });

    const initialId = computeActiveHeadingId();
    if (initialId) {
      syncAllRoots(initialId, true);
    }
  };

  const stopScrollSpy = (): void => {
    if (!scrollSpyActive) return;
    scrollSpyActive = false;

    if (rafId !== null) {
      win.cancelAnimationFrame?.(rafId);
      rafId = null;
    }

    win.removeEventListener('scroll', scheduleSync);
    win.removeEventListener('resize', scheduleSync);
    doc.removeEventListener('scrollend', handleScrollEnd);
  };

  let mediaQueryList: MediaQueryList | null = null;
  const handleMediaChange = (event: { matches: boolean }): void => {
    if (event.matches) {
      startScrollSpy();
    } else {
      stopScrollSpy();
    }
  };

  if (typeof win.matchMedia === 'function') {
    mediaQueryList = win.matchMedia(DESKTOP_BREAKPOINT_QUERY);
    if (mediaQueryList.matches) {
      startScrollSpy();
    }
    mediaQueryList.addEventListener?.('change', handleMediaChange);
  } else {
    startScrollSpy();
  }

  return () => {
    stopScrollSpy();
    for (const cleanup of cleanupClickHandlers) {
      cleanup();
    }
    if (mediaQueryList) {
      mediaQueryList.removeEventListener?.('change', handleMediaChange);
    }
  };
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  initBlogToc();
}
