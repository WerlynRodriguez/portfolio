/** Number of blog posts displayed per page. */
export const BLOG_PAGE_SIZE = 10;

/** Prismic locale identifier for the English-only blog. */
export const BLOG_PRISMIC_LANG = 'en-us';

/** Minimum accepted archive year in `/blog/[year]` routes. */
export const BLOG_MIN_YEAR = 2000;

/** Upper bound for `?page=` query parameter to prevent extreme integer values. */
export const BLOG_MAX_PAGE = 10_000;

const YEAR_PATTERN = /^\d{4}$/;
const POSITIVE_INT_PATTERN = /^\d+$/;
const ISO_DATE_PREFIX_PATTERN = /^(\d{4}-\d{2}-\d{2})/;

/**
 * Parses and validates a 4-digit year route parameter.
 *
 * Returns `null` when the input is malformed or outside `[BLOG_MIN_YEAR, nowYear + 1]`.
 */
export function parseYearParam(
  raw: string | undefined,
  nowYear = new Date().getFullYear(),
): number | null {
  if (!raw || !YEAR_PATTERN.test(raw)) {
    return null;
  }

  const year = Number.parseInt(raw, 10);
  if (year < BLOG_MIN_YEAR || year > nowYear + 1) {
    return null;
  }

  return year;
}

/**
 * Parses and normalizes a `?page=` query parameter.
 *
 * Invalid, non-positive, floating-point, or non-numeric inputs safely default to `1`.
 */
export function parsePageParam(raw: string | null | undefined): number {
  if (!raw || !POSITIVE_INT_PATTERN.test(raw)) {
    return 1;
  }

  const parsed = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return 1;
  }

  return Math.min(parsed, BLOG_MAX_PAGE);
}

/**
 * Builds the canonical path for a blog post (`/blog/[year]/[uid]`).
 */
export function buildBlogPostPath(year: number, uid: string): string {
  return `/blog/${year}/${encodeURIComponent(uid)}`;
}

/**
 * Builds the path for a year-filtered blog index (`/blog/[year]`), appending `?page=N` when `page > 1`.
 */
export function buildBlogYearPath(year: number, page = 1): string {
  const base = `/blog/${year}`;
  return page > 1 ? `${base}?page=${page}` : base;
}

/**
 * Builds the path for the main blog index (`/blog`), appending `?page=N` when `page > 1`.
 */
export function buildBlogIndexPath(page = 1): string {
  return page > 1 ? `/blog?page=${page}` : '/blog';
}

/**
 * Extracts a canonical `YYYY-MM-DD` date string and numeric year from Prismic dates,
 * falling back to `firstPublicationDate` when `publishDate` is missing or invalid.
 */
export function extractPostDate(
  publishDate: string | null | undefined,
  firstPublicationDate: string,
): { isoDate: string; year: number } {
  const candidate = publishDate?.trim() ?? '';
  const match = ISO_DATE_PREFIX_PATTERN.exec(candidate);
  const fallbackMatch = ISO_DATE_PREFIX_PATTERN.exec(
    firstPublicationDate.trim(),
  );

  const isoDate =
    match?.[1] ?? fallbackMatch?.[1] ?? new Date().toISOString().slice(0, 10);

  const year = Number.parseInt(isoDate.slice(0, 4), 10);
  return {
    isoDate,
    year: Number.isFinite(year) ? year : new Date().getFullYear(),
  };
}

/**
 * Estimates reading time in minutes at 200 words per minute (minimum 1 minute).
 */
export function estimateReadingTime(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 1;

  const wordCount = trimmed.split(/\s+/).length;
  return Math.max(1, Math.ceil(wordCount / 200));
}

/**
 * Formats an ISO `YYYY-MM-DD` date string into a consistent UTC English display date.
 */
export function formatBlogDate(isoDate: string): string {
  const match = ISO_DATE_PREFIX_PATTERN.exec(isoDate.trim());
  if (!match) return isoDate;

  const parsed = new Date(`${match[1]}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;

  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(parsed);
}

/**
 * Heading entry extracted from a blog post's Rich Text AST for the Table of Contents.
 */
export interface BlogHeading {
  id: string;
  text: string;
  depth: 1 | 2;
}

/**
 * Converts a heading string into a URL-safe lowercase ASCII slug,
 * stripping diacritics and falling back to `'section'` when empty.
 */
export function slugifyHeading(text: string): string {
  const normalized = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return normalized || 'section';
}

/**
 * Produces a unique anchor ID for a heading, appending `-2`, `-3`, ... on duplicates.
 */
export function buildUniqueHeadingId(
  text: string,
  seen: Map<string, number>,
): string {
  const base = slugifyHeading(text);
  const count = (seen.get(base) ?? 0) + 1;
  seen.set(base, count);
  return count === 1 ? base : `${base}-${count}`;
}

/**
 * Hierarchical TOC group pairing a top-level heading (`depth === 1`)
 * with its nested sub-headings (`depth === 2`).
 */
export interface BlogTocGroup {
  heading: BlogHeading;
  children: BlogHeading[];
}

/**
 * Groups flat `BlogHeading[]` entries into collapsible parent/child chapters.
 * Leading orphan `depth === 2` headings are promoted to standalone leaf groups.
 */
export function groupBlogHeadings(headings: BlogHeading[]): BlogTocGroup[] {
  const groups: BlogTocGroup[] = [];

  for (const heading of headings) {
    if (heading.depth === 1 || groups.length === 0) {
      groups.push({ heading, children: [] });
    } else {
      groups[groups.length - 1]?.children.push(heading);
    }
  }

  return groups;
}
