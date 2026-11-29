import { describe, expect, it } from 'vitest';
import {
  BLOG_MAX_PAGE,
  type BlogHeading,
  buildBlogIndexPath,
  buildBlogPostPath,
  buildBlogYearPath,
  buildUniqueHeadingId,
  estimateReadingTime,
  extractPostDate,
  formatBlogDate,
  groupBlogHeadings,
  parsePageParam,
  parseYearParam,
  slugifyHeading,
} from './blog';

describe('parseYearParam', () => {
  it('accepts valid 4-digit years within the allowed range', () => {
    expect(parseYearParam('2000', 2026)).toBe(2000);
    expect(parseYearParam('2026', 2026)).toBe(2026);
    expect(parseYearParam('2027', 2026)).toBe(2027);
  });

  it('rejects malformed, out-of-range, or adversarial year inputs', () => {
    const invalidInputs: Array<string | undefined> = [
      undefined,
      '',
      'abc',
      '2026a',
      'a2026',
      '02026',
      '-2026',
      '1999',
      '2028',
      '9999',
      '2026/../../etc',
      '2026.html',
      ' 2026 ',
    ];

    for (const input of invalidInputs) {
      expect(parseYearParam(input, 2026)).toBeNull();
    }
  });
});

describe('parsePageParam', () => {
  it('parses valid positive integer page numbers', () => {
    expect(parsePageParam('1')).toBe(1);
    expect(parsePageParam('2')).toBe(2);
    expect(parsePageParam('42')).toBe(42);
  });

  it('normalizes invalid, negative, floating-point, or abusive values safely', () => {
    const invalidPages: Array<string | null | undefined> = [
      undefined,
      null,
      '',
      '0',
      '-1',
      '-999',
      '1.5',
      '1e5',
      'NaN',
      'Infinity',
      'abc',
      '2;DROP TABLE',
      '99999999999999999999999999',
    ];

    for (const input of invalidPages) {
      expect(parsePageParam(input)).toBe(1);
    }

    expect(parsePageParam('999999')).toBe(BLOG_MAX_PAGE);
  });
});

describe('blog path builders', () => {
  it('builds post paths preserving numeric prefixes and underscores', () => {
    expect(buildBlogPostPath(2026, '01_stormintheocean')).toBe(
      '/blog/2026/01_stormintheocean',
    );
    expect(buildBlogPostPath(2025, 'astro-cloudflare-notes')).toBe(
      '/blog/2025/astro-cloudflare-notes',
    );
  });

  it('builds index and year paths with optional pagination query', () => {
    expect(buildBlogIndexPath()).toBe('/blog');
    expect(buildBlogIndexPath(1)).toBe('/blog');
    expect(buildBlogIndexPath(3)).toBe('/blog?page=3');

    expect(buildBlogYearPath(2026)).toBe('/blog/2026');
    expect(buildBlogYearPath(2026, 1)).toBe('/blog/2026');
    expect(buildBlogYearPath(2026, 2)).toBe('/blog/2026?page=2');
  });
});

describe('extractPostDate', () => {
  it('prefers valid publishDate over firstPublicationDate', () => {
    expect(extractPostDate('2026-11-29', '2025-01-01T10:00:00+0000')).toEqual({
      isoDate: '2026-11-29',
      year: 2026,
    });
  });

  it('falls back to firstPublicationDate when publishDate is missing or malformed', () => {
    expect(extractPostDate(null, '2026-04-12T18:30:00+0000')).toEqual({
      isoDate: '2026-04-12',
      year: 2026,
    });
    expect(extractPostDate('invalid-date', '2025-08-05T00:00:00Z')).toEqual({
      isoDate: '2025-08-05',
      year: 2025,
    });
  });
});

describe('estimateReadingTime', () => {
  it('returns at least 1 minute for empty or short text', () => {
    expect(estimateReadingTime('')).toBe(1);
    expect(estimateReadingTime('   ')).toBe(1);
    expect(estimateReadingTime('Hello world')).toBe(1);
  });

  it('scales by 200 words per minute rounded up', () => {
    const words201 = new Array(201).fill('word').join(' ');
    const words450 = new Array(450).fill('word').join(' ');
    expect(estimateReadingTime(words201)).toBe(2);
    expect(estimateReadingTime(words450)).toBe(3);
  });
});

describe('formatBlogDate', () => {
  it('formats YYYY-MM-DD consistently in UTC English', () => {
    expect(formatBlogDate('2026-11-29')).toBe('Nov 29, 2026');
    expect(formatBlogDate('2026-01-01')).toBe('Jan 1, 2026');
  });

  it('returns input unchanged when date string is invalid', () => {
    expect(formatBlogDate('not-a-date')).toBe('not-a-date');
  });
});

describe('slugifyHeading & buildUniqueHeadingId', () => {
  it('normalizes diacritics, punctuation, and whitespace into lowercase slugs', () => {
    expect(slugifyHeading('¿Por qué Astro?')).toBe('por-que-astro');
    expect(slugifyHeading('C# & .NET Architecture')).toBe('c-net-architecture');
    expect(slugifyHeading('  01. Setup & Config!  ')).toBe('01-setup-config');
  });

  it('falls back to "section" for empty or symbol/emoji-only headings', () => {
    expect(slugifyHeading('')).toBe('section');
    expect(slugifyHeading('   ')).toBe('section');
    expect(slugifyHeading('🚀✨')).toBe('section');
    expect(slugifyHeading('---')).toBe('section');
  });

  it('deduplicates repeated headings deterministically', () => {
    const seen = new Map<string, number>();
    expect(buildUniqueHeadingId('Summary', seen)).toBe('summary');
    expect(buildUniqueHeadingId('Summary', seen)).toBe('summary-2');
    expect(buildUniqueHeadingId('summary!', seen)).toBe('summary-3');
    expect(buildUniqueHeadingId('🚀', seen)).toBe('section');
    expect(buildUniqueHeadingId('✨', seen)).toBe('section-2');
  });
});

describe('groupBlogHeadings', () => {
  it('groups nested depth-2 headings under their preceding depth-1 heading', () => {
    const headings: BlogHeading[] = [
      { id: 'prologue', text: 'Prologue', depth: 1 },
      { id: 'context', text: 'Context', depth: 2 },
      { id: 'goals', text: 'Goals', depth: 2 },
      { id: 'references', text: 'References', depth: 1 },
    ];

    expect(groupBlogHeadings(headings)).toEqual([
      {
        heading: { id: 'prologue', text: 'Prologue', depth: 1 },
        children: [
          { id: 'context', text: 'Context', depth: 2 },
          { id: 'goals', text: 'Goals', depth: 2 },
        ],
      },
      {
        heading: { id: 'references', text: 'References', depth: 1 },
        children: [],
      },
    ]);
  });

  it('keeps flat depth-1 lists as leaf groups and promotes leading orphan depth-2', () => {
    expect(
      groupBlogHeadings([
        { id: 'orphan', text: 'Orphan', depth: 2 },
        { id: 'main', text: 'Main', depth: 1 },
        { id: 'sub', text: 'Sub', depth: 2 },
      ]),
    ).toEqual([
      { heading: { id: 'orphan', text: 'Orphan', depth: 2 }, children: [] },
      {
        heading: { id: 'main', text: 'Main', depth: 1 },
        children: [{ id: 'sub', text: 'Sub', depth: 2 }],
      },
    ]);

    expect(groupBlogHeadings([])).toEqual([]);
  });
});
