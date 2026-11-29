import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getReadingLineOffset,
  initBlogToc,
  resolveTocStateForHeading,
} from './blogToc';

type Listener = (event: unknown) => void;

interface MockElement {
  tagName: string;
  id: string;
  open?: boolean;
  classList: {
    toggle: (cls: string, force?: boolean) => boolean;
    contains: (cls: string) => boolean;
  };
  getAttribute: (key: string) => string | null;
  setAttribute: (key: string, val: string) => void;
  removeAttribute: (key: string) => void;
  matches: (sel: string) => boolean;
  closest: (sel: string) => MockElement | null;
  querySelector: (sel: string) => MockElement | null;
  querySelectorAll: (sel: string) => MockElement[];
  addEventListener: (type: string, fn: Listener) => void;
  removeEventListener: (type: string, fn: Listener) => void;
  dispatch: (type: string, event: unknown) => void;
  getBoundingClientRect: () => { top: number };
  parent: MockElement | null;
  children: MockElement[];
  setRectTop: (top: number) => void;
  setAttributeCalls: () => number;
  resetSetAttributeCalls: () => void;
}

function createEl(
  tag: string,
  attrs: Record<string, string> = {},
  initialClasses: string[] = [],
): MockElement {
  const attributes: Record<string, string> = { ...attrs };
  const classes = new Set<string>(initialClasses);
  const listeners = new Map<string, Set<Listener>>();
  let rectTop = 9999;
  let setAttrCount = 0;

  const el: MockElement = {
    tagName: tag.toUpperCase(),
    id: attrs.id ?? '',
    parent: null,
    children: [],
    classList: {
      toggle: (cls: string, force?: boolean) => {
        if (force === undefined) {
          if (classes.has(cls)) {
            classes.delete(cls);
            return false;
          }
          classes.add(cls);
          return true;
        }
        if (force) classes.add(cls);
        else classes.delete(cls);
        return force;
      },
      contains: (cls: string) => classes.has(cls),
    },
    getAttribute: (key: string) => attributes[key] ?? null,
    setAttribute: (key: string, val: string) => {
      setAttrCount++;
      attributes[key] = String(val);
    },
    removeAttribute: (key: string) => {
      delete attributes[key];
    },
    matches: (sel: string): boolean => {
      if (sel.includes(' ')) {
        const parts = sel.trim().split(/\s+/);
        const tail = parts[parts.length - 1];
        const head = parts.slice(0, -1).join(' ');
        if (!tail || !el.matches(tail)) return false;
        let cur = el.parent;
        while (cur) {
          if (cur.matches(head)) return true;
          cur = cur.parent;
        }
        return false;
      }
      const attrMatch = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(sel);
      if (attrMatch) {
        const key = attrMatch[1];
        const expected = attrMatch[2];
        if (!key) return false;
        if (expected === undefined) return key in attributes;
        return attributes[key] === expected;
      }
      return false;
    },
    closest: (sel: string): MockElement | null => {
      let cur: MockElement | null = el;
      while (cur) {
        if (cur.matches(sel)) return cur;
        cur = cur.parent;
      }
      return null;
    },
    querySelectorAll: (sel: string): MockElement[] => {
      const results: MockElement[] = [];
      const walk = (node: MockElement): void => {
        for (const child of node.children) {
          if (child.matches(sel)) results.push(child);
          walk(child);
        }
      };
      walk(el);
      return results;
    },
    querySelector: (sel: string): MockElement | null =>
      el.querySelectorAll(sel)[0] ?? null,
    addEventListener: (type: string, fn: Listener) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)?.add(fn);
    },
    removeEventListener: (type: string, fn: Listener) => {
      listeners.get(type)?.delete(fn);
    },
    dispatch: (type: string, event: unknown) => {
      for (const fn of listeners.get(type) ?? []) {
        fn(event);
      }
    },
    getBoundingClientRect: () => ({ top: rectTop }),
    setRectTop: (top: number) => {
      rectTop = top;
    },
    setAttributeCalls: () => setAttrCount,
    resetSetAttributeCalls: () => {
      setAttrCount = 0;
    },
  };

  if (tag.toLowerCase() === 'details') {
    el.open = 'open' in attrs;
  }

  return el;
}

function appendChild(parent: MockElement, child: MockElement): MockElement {
  child.parent = parent;
  parent.children.push(child);
  return child;
}

function buildTocDom(mode: 'desktop' | 'mobile') {
  const root = createEl(
    mode === 'mobile' ? 'details' : 'aside',
    mode === 'mobile'
      ? { 'data-blog-toc': 'mobile', open: '' }
      : { 'data-blog-toc': 'desktop' },
  );

  // Group 1: prologue (expanded initially) with 1 child: context
  const g1 = appendChild(
    root,
    createEl('li', {
      'data-toc-group': 'prologue',
      'data-expanded': 'true',
      'data-has-active-child': 'false',
    }),
  );
  const g1Link = appendChild(
    g1,
    createEl(
      'a',
      {
        'data-toc-link': 'prologue',
        'data-toc-parent-link': '',
        'aria-current': 'true',
      },
      ['target-current'],
    ),
  );
  const g1Toggle = appendChild(
    g1,
    createEl('button', { 'data-toc-toggle': '', 'aria-expanded': 'true' }),
  );
  const g1Sublist = appendChild(
    g1,
    createEl('div', { 'data-toc-sublist': '' }),
  );
  const g1ChildLink = appendChild(
    g1Sublist,
    createEl('a', { 'data-toc-link': 'context', 'aria-current': 'false' }),
  );

  // Group 2: what-ideas (collapsed initially) with 1 child: dag
  const g2 = appendChild(
    root,
    createEl('li', {
      'data-toc-group': 'what-ideas',
      'data-expanded': 'false',
      'data-has-active-child': 'false',
    }),
  );
  const g2Link = appendChild(
    g2,
    createEl('a', {
      'data-toc-link': 'what-ideas',
      'data-toc-parent-link': '',
      'aria-current': 'false',
    }),
  );
  const g2Toggle = appendChild(
    g2,
    createEl('button', { 'data-toc-toggle': '', 'aria-expanded': 'false' }),
  );
  const g2Sublist = appendChild(
    g2,
    createEl('div', { 'data-toc-sublist': '' }),
  );
  const g2ChildLink = appendChild(
    g2Sublist,
    createEl('a', { 'data-toc-link': 'dag', 'aria-current': 'false' }),
  );

  // Group 3: references (leaf H1, no children)
  const g3 = appendChild(
    root,
    createEl('li', {
      'data-toc-group': 'references',
      'data-has-active-child': 'false',
    }),
  );
  const g3Link = appendChild(
    g3,
    createEl('a', {
      'data-toc-link': 'references',
      'aria-current': 'false',
    }),
  );

  return {
    root,
    g1,
    g1Link,
    g1Toggle,
    g1Sublist,
    g1ChildLink,
    g2,
    g2Link,
    g2Toggle,
    g2Sublist,
    g2ChildLink,
    g3,
    g3Link,
  };
}

describe('getReadingLineOffset', () => {
  it('enforces a 180px floor and scales to 28% on taller viewports', () => {
    expect(getReadingLineOffset(500)).toBe(180);
    expect(getReadingLineOffset(800)).toBe(224);
    expect(getReadingLineOffset(1000)).toBe(280);
    expect(getReadingLineOffset(0)).toBe(224);
  });
});

describe('resolveTocStateForHeading', () => {
  const groups = [
    { id: 'prologue', childIds: ['context', 'goals'] },
    { id: 'what-ideas', childIds: ['dag'] },
    { id: 'references', childIds: [] },
  ];

  it('expands parent group when parent with children is active', () => {
    expect(resolveTocStateForHeading(groups, 'what-ideas')).toEqual({
      activeId: 'what-ideas',
      expandedGroupId: 'what-ideas',
      activeParentId: null,
    });
  });

  it('expands parent and sets activeParentId when an inner H2 child is active', () => {
    expect(resolveTocStateForHeading(groups, 'dag')).toEqual({
      activeId: 'dag',
      expandedGroupId: 'what-ideas',
      activeParentId: 'what-ideas',
    });
  });

  it('collapses any expanded group when a leaf H1 without children is active', () => {
    expect(resolveTocStateForHeading(groups, 'references')).toEqual({
      activeId: 'references',
      expandedGroupId: null,
      activeParentId: null,
    });
  });
});

describe('initBlogToc', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function setupEnvironment(options: {
    desktopMatches: boolean;
    initialTops?: number[];
  }) {
    const desktop = buildTocDom('desktop');
    const mobile = buildTocDom('mobile');

    const headings = [
      createEl('h2', { id: 'prologue' }),
      createEl('h3', { id: 'context' }),
      createEl('h2', { id: 'what-ideas' }),
      createEl('h3', { id: 'dag' }),
      createEl('h2', { id: 'references' }),
    ];

    const tops = options.initialTops ?? [120, 320, 620, 740, 1200];
    headings.forEach((h, i) => {
      h.setRectTop(tops[i] ?? 9999);
    });

    const docListeners = new Map<string, Set<Listener>>();
    const doc = {
      documentElement: { scrollHeight: 3000 },
      querySelectorAll: (sel: string) => {
        if (sel === '[data-blog-toc]') return [desktop.root, mobile.root];
        if (sel === '.blog-prose :is(h2, h3)[id]') return headings;
        return [];
      },
      addEventListener: (type: string, fn: Listener) => {
        if (!docListeners.has(type)) docListeners.set(type, new Set());
        docListeners.get(type)?.add(fn);
      },
      removeEventListener: (type: string, fn: Listener) => {
        docListeners.get(type)?.delete(fn);
      },
      dispatch: (type: string, event: unknown) => {
        for (const fn of docListeners.get(type) ?? []) {
          fn(event);
        }
      },
    };

    const winListeners = new Map<string, Set<Listener>>();
    let nextRafId = 1;
    const rafQueue = new Map<number, FrameRequestCallback>();

    const addEventListenerSpy = vi.fn((type: string, fn: Listener) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)?.add(fn);
    });
    const removeEventListenerSpy = vi.fn((type: string, fn: Listener) => {
      winListeners.get(type)?.delete(fn);
    });

    const win = {
      scrollY: 0,
      innerHeight: 800,
      addEventListener: addEventListenerSpy,
      removeEventListener: removeEventListenerSpy,
      requestAnimationFrame: vi.fn((cb: FrameRequestCallback) => {
        const id = nextRafId++;
        rafQueue.set(id, cb);
        return id;
      }),
      cancelAnimationFrame: vi.fn((id: number) => {
        rafQueue.delete(id);
      }),
      matchMedia: vi.fn(() => ({
        matches: options.desktopMatches,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    };

    const cleanup = initBlogToc(
      doc as unknown as Document,
      win as unknown as Window,
    );

    const flushAnimationFrame = (): void => {
      const pending = Array.from(rafQueue.entries());
      rafQueue.clear();
      for (const [, cb] of pending) {
        cb(performance.now());
      }
    };

    const dispatchScroll = (): void => {
      for (const fn of winListeners.get('scroll') ?? []) {
        fn({});
      }
    };

    return {
      desktop,
      mobile,
      headings,
      doc,
      win,
      addEventListenerSpy,
      dispatchScroll,
      flushAnimationFrame,
      cleanup,
    };
  }

  it('sets inert on collapsed sublists at boot and toggles inert cleanly on clicks', () => {
    const { desktop, cleanup } = setupEnvironment({ desktopMatches: true });

    expect(desktop.g1Sublist.getAttribute('inert')).toBeNull();
    expect(desktop.g2Sublist.getAttribute('inert')).toBe('');

    // First click on collapsed "what-ideas" parent link
    const firstPrevent = vi.fn();
    desktop.root.dispatch('click', {
      target: desktop.g2Link,
      preventDefault: firstPrevent,
    });

    expect(firstPrevent).not.toHaveBeenCalled();
    expect(desktop.g2.getAttribute('data-expanded')).toBe('true');
    expect(desktop.g2Sublist.getAttribute('inert')).toBeNull();
    expect(desktop.g1.getAttribute('data-expanded')).toBe('false');
    expect(desktop.g1Sublist.getAttribute('inert')).toBe('');
    expect(desktop.g2Link.getAttribute('aria-current')).toBe('true');
    expect(desktop.g1Link.getAttribute('aria-current')).toBe('false');

    // Second click on already-expanded "what-ideas" collapses it
    const secondPrevent = vi.fn();
    desktop.root.dispatch('click', {
      target: desktop.g2Link,
      preventDefault: secondPrevent,
    });

    expect(secondPrevent).toHaveBeenCalledTimes(1);
    expect(desktop.g2.getAttribute('data-expanded')).toBe('false');
    expect(desktop.g2Sublist.getAttribute('inert')).toBe('');

    cleanup();
  });

  it('toggles group exclusively when clicking the chevron button', () => {
    const { desktop, cleanup } = setupEnvironment({ desktopMatches: true });

    desktop.root.dispatch('click', { target: desktop.g2Toggle });
    expect(desktop.g2.getAttribute('data-expanded')).toBe('true');
    expect(desktop.g2Sublist.getAttribute('inert')).toBeNull();
    expect(desktop.g1.getAttribute('data-expanded')).toBe('false');
    expect(desktop.g1Sublist.getAttribute('inert')).toBe('');

    desktop.root.dispatch('click', { target: desktop.g2Toggle });
    expect(desktop.g2.getAttribute('data-expanded')).toBe('false');
    expect(desktop.g2Sublist.getAttribute('inert')).toBe('');

    cleanup();
  });

  it('tracks upper-third reading line via passive rAF scroll without redundant DOM writes', () => {
    const { desktop, headings, dispatchScroll, flushAnimationFrame, cleanup } =
      setupEnvironment({ desktopMatches: true });

    // On an 800px viewport, readingLine is 224px.
    // "what-ideas" at top=155 and "dag" at top=210 (just like the user's screenshot!)
    headings[0]?.setRectTop(-300);
    headings[1]?.setRectTop(-120);
    headings[2]?.setRectTop(155);
    headings[3]?.setRectTop(210);

    dispatchScroll();
    flushAnimationFrame();

    expect(desktop.g1.getAttribute('data-expanded')).toBe('false');
    expect(desktop.g2.getAttribute('data-expanded')).toBe('true');
    expect(desktop.g2.getAttribute('data-has-active-child')).toBe('true');
    expect(desktop.g2ChildLink.getAttribute('aria-current')).toBe('true');
    expect(desktop.g2ChildLink.classList.contains('target-current')).toBe(true);

    // Scrolling within the same section performs zero redundant DOM writes
    desktop.g2ChildLink.resetSetAttributeCalls();
    desktop.g2.resetSetAttributeCalls();
    headings[3]?.setRectTop(190);
    dispatchScroll();
    flushAnimationFrame();

    expect(desktop.g2ChildLink.setAttributeCalls()).toBe(0);
    expect(desktop.g2.setAttributeCalls()).toBe(0);

    // Scrolling into leaf H1 "references" collapses "what-ideas"
    headings[3]?.setRectTop(-120);
    headings[4]?.setRectTop(200);
    dispatchScroll();
    flushAnimationFrame();

    expect(desktop.g2.getAttribute('data-expanded')).toBe('false');
    expect(desktop.g2.getAttribute('data-has-active-child')).toBe('false');
    expect(desktop.g3Link.getAttribute('aria-current')).toBe('true');

    cleanup();
  });

  it('auto-closes mobile <details> on link click and skips scroll listener below 1024px', () => {
    const { mobile, addEventListenerSpy, cleanup } = setupEnvironment({
      desktopMatches: false,
    });

    expect(addEventListenerSpy).not.toHaveBeenCalled();
    expect(mobile.root.open).toBe(true);

    mobile.root.dispatch('click', { target: mobile.g1ChildLink });
    expect(mobile.root.open).toBe(false);
    expect(mobile.root.getAttribute('open')).toBeNull();
    expect(mobile.g1ChildLink.getAttribute('aria-current')).toBe('true');

    cleanup();
  });
});
