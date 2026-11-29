import {
  asHTML,
  asLink,
  asText,
  createClient,
  type DateField,
  filter,
  type HTMLRichTextMapSerializer,
  type ImageField,
  isFilled,
  type KeyTextField,
  LinkType,
  NotFoundError,
  type PrismicDocumentWithUID,
  type RichTextField,
} from '@prismicio/client';
import {
  BLOG_PAGE_SIZE,
  BLOG_PRISMIC_LANG,
  type BlogHeading,
  buildBlogPostPath,
  buildUniqueHeadingId,
  estimateReadingTime,
  extractPostDate,
} from './blog';

const DEFAULT_PRISMIC_REPO = 'xif0nxp0';

export type BlogPostData = {
  title: KeyTextField;
  excerpt: KeyTextField;
  publish_date: DateField;
  cover_image: ImageField;
  body: RichTextField;
  meta_title: KeyTextField;
  meta_description: KeyTextField;
  meta_image: ImageField;
};

export type BlogPostDocument = PrismicDocumentWithUID<BlogPostData>;

export interface BlogImage {
  url: string;
  alt: string;
  width?: number;
  height?: number;
}

export interface BlogPostSummary {
  uid: string;
  title: string;
  excerpt: string;
  isoDate: string;
  year: number;
  path: string;
  coverImage: BlogImage | null;
}

export interface BlogPostDetail extends BlogPostSummary {
  bodyHtml: string;
  headings: BlogHeading[];
  readingTimeMinutes: number;
  metaTitle: string;
  metaDescription: string;
  metaImage: string | null;
}

export interface PaginatedBlogResult {
  posts: BlogPostSummary[];
  page: number;
  pageSize: number;
  totalPages: number;
  totalResults: number;
}

export type BlogListOutcome =
  | { status: 'ok'; data: PaginatedBlogResult }
  | { status: 'error'; message: string };

export type BlogPostOutcome =
  | { status: 'ok'; data: BlogPostDetail }
  | { status: 'not_found' }
  | { status: 'error'; message: string };

function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function readEnvString(
  runtimeEnv: Record<string, unknown> | undefined,
  key: 'PRISMIC_REPO_NAME' | 'PRISMIC_ACCESS_TOKEN',
): string | undefined {
  const fromRuntime = runtimeEnv?.[key];
  if (typeof fromRuntime === 'string' && fromRuntime.trim().length > 0) {
    return fromRuntime.trim();
  }

  const fromImportMeta = import.meta.env[key];
  if (typeof fromImportMeta === 'string' && fromImportMeta.trim().length > 0) {
    return fromImportMeta.trim();
  }

  return undefined;
}

/**
 * Instantiates a Prismic client configured for the blog repository.
 */
export function createPrismicBlogClient(runtimeEnv?: Record<string, unknown>) {
  const repoName =
    readEnvString(runtimeEnv, 'PRISMIC_REPO_NAME') ?? DEFAULT_PRISMIC_REPO;
  const accessToken = readEnvString(runtimeEnv, 'PRISMIC_ACCESS_TOKEN');

  return createClient(repoName, accessToken ? { accessToken } : undefined);
}

interface ExtractedRichTextHeadings {
  headings: BlogHeading[];
  headingIds: string[];
  hasHeading1: boolean;
}

/**
 * Extracts `heading1` and `heading2` entries from a Prismic Rich Text AST in one O(N) pass,
 * producing deduplicated anchor IDs aligned with `createPrismicHtmlSerializer`.
 */
export function extractHeadingsFromRichText(
  body: RichTextField,
): ExtractedRichTextHeadings {
  const hasHeading1 = body.some(
    (node) => node.type === 'heading1' && node.text.trim().length > 0,
  );
  const seen = new Map<string, number>();
  const headings: BlogHeading[] = [];
  const headingIds: string[] = [];

  for (const node of body) {
    if (node.type !== 'heading1' && node.type !== 'heading2') {
      continue;
    }

    const trimmed = node.text.trim();
    if (!trimmed) {
      headingIds.push('');
      continue;
    }

    const id = buildUniqueHeadingId(trimmed, seen);
    headingIds.push(id);
    headings.push({
      id,
      text: trimmed,
      depth: node.type === 'heading1' ? 1 : hasHeading1 ? 2 : 1,
    });
  }

  return { headings, headingIds, hasHeading1 };
}

/**
 * Creates a Rich Text HTML serializer enforcing heading hierarchy, anchor IDs, and safe links:
 * - Renders `heading1` as `<h2>` and `heading2` as `<h3>` (or `<h2>` if no `heading1` exists)
 *   so pages keep a single `<h1>` without skipped heading levels.
 * - Attaches deterministic `id` attributes matching `extractHeadingsFromRichText`.
 * - Adds `target="_blank" rel="noopener noreferrer"` on external web links.
 * - Wraps images in semantic `<figure>` with `loading="lazy" decoding="async"`.
 */
export function createPrismicHtmlSerializer(options: {
  headingIds: string[];
  hasHeading1: boolean;
}): HTMLRichTextMapSerializer {
  let headingIdx = 0;

  return {
    heading1: ({ children }) => {
      const id = options.headingIds[headingIdx++] ?? '';
      return id
        ? `<h2 id="${escapeHtmlAttr(id)}" tabindex="-1">${children}</h2>`
        : `<h2>${children}</h2>`;
    },
    heading2: ({ children }) => {
      const id = options.headingIds[headingIdx++] ?? '';
      const tag = options.hasHeading1 ? 'h3' : 'h2';
      return id
        ? `<${tag} id="${escapeHtmlAttr(id)}" tabindex="-1">${children}</${tag}>`
        : `<${tag}>${children}</${tag}>`;
    },
    hyperlink: ({ node, children }) => {
      const url = asLink(node.data);
      if (!url) {
        return children;
      }

      const safeUrl = escapeHtmlAttr(url);
      if (node.data.link_type === LinkType.Web) {
        return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${children}</a>`;
      }

      return `<a href="${safeUrl}">${children}</a>`;
    },
    image: ({ node }) => {
      const safeUrl = escapeHtmlAttr(node.url);
      const safeAlt = escapeHtmlAttr(node.alt ?? '');
      const caption = node.copyright
        ? `<figcaption>${escapeHtmlAttr(node.copyright)}</figcaption>`
        : '';
      return `<figure class="blog-figure"><img src="${safeUrl}" alt="${safeAlt}" loading="lazy" decoding="async" />${caption}</figure>`;
    },
  };
}

function mapSummary(doc: BlogPostDocument): BlogPostSummary {
  const { isoDate, year } = extractPostDate(
    doc.data.publish_date,
    doc.first_publication_date,
  );
  const title = isFilled.keyText(doc.data.title)
    ? doc.data.title.trim()
    : doc.uid;
  const excerpt = isFilled.keyText(doc.data.excerpt)
    ? doc.data.excerpt.trim()
    : '';
  const coverImage: BlogImage | null = isFilled.image(doc.data.cover_image)
    ? {
        url: doc.data.cover_image.url,
        alt: doc.data.cover_image.alt ?? title,
        width: doc.data.cover_image.dimensions?.width,
        height: doc.data.cover_image.dimensions?.height,
      }
    : null;

  return {
    uid: doc.uid,
    title,
    excerpt,
    isoDate,
    year,
    path: buildBlogPostPath(year, doc.uid),
    coverImage,
  };
}

function mapDetail(doc: BlogPostDocument): BlogPostDetail {
  const summary = mapSummary(doc);
  const hasBody = isFilled.richText(doc.data.body);
  const extracted = hasBody
    ? extractHeadingsFromRichText(doc.data.body)
    : { headings: [], headingIds: [], hasHeading1: false };
  const bodyHtml = hasBody
    ? (asHTML(doc.data.body, {
        serializer: createPrismicHtmlSerializer(extracted),
      }) ?? '')
    : '';
  const plainBody = hasBody ? asText(doc.data.body) : '';
  const readingTimeMinutes = estimateReadingTime(plainBody);

  const metaTitle = isFilled.keyText(doc.data.meta_title)
    ? doc.data.meta_title.trim()
    : `${summary.title} — Werlyn`;
  const metaDescription = isFilled.keyText(doc.data.meta_description)
    ? doc.data.meta_description.trim()
    : summary.excerpt || summary.title;
  const metaImage = isFilled.image(doc.data.meta_image)
    ? doc.data.meta_image.url
    : (summary.coverImage?.url ?? null);

  return {
    ...summary,
    bodyHtml,
    headings: extracted.headings,
    readingTimeMinutes,
    metaTitle,
    metaDescription,
    metaImage,
  };
}

/**
 * Fetches paginated English blog posts from Prismic, optionally filtered by publication year.
 */
export async function getBlogPosts(options: {
  page: number;
  pageSize?: number;
  year?: number;
  runtimeEnv?: Record<string, unknown>;
}): Promise<BlogListOutcome> {
  const { page, pageSize = BLOG_PAGE_SIZE, year, runtimeEnv } = options;

  try {
    const client = createPrismicBlogClient(runtimeEnv);
    const response = await client.getByType<BlogPostDocument>('blog_post', {
      lang: BLOG_PRISMIC_LANG,
      page,
      pageSize,
      orderings: [
        { field: 'my.blog_post.publish_date', direction: 'desc' },
        { field: 'document.first_publication_date', direction: 'desc' },
      ],
      filters:
        year !== undefined
          ? [filter.dateYear('my.blog_post.publish_date', year)]
          : undefined,
    });

    return {
      status: 'ok',
      data: {
        posts: response.results.map(mapSummary),
        page: response.page,
        pageSize: response.results_per_page,
        totalPages: response.total_pages,
        totalResults: response.total_results_size,
      },
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unknown Prismic error';
    return { status: 'error', message };
  }
}

/**
 * Fetches a single English blog post by UID from Prismic.
 */
export async function getBlogPostByUid(options: {
  uid: string;
  runtimeEnv?: Record<string, unknown>;
}): Promise<BlogPostOutcome> {
  const { uid, runtimeEnv } = options;

  try {
    const client = createPrismicBlogClient(runtimeEnv);
    const doc = await client.getByUID<BlogPostDocument>('blog_post', uid, {
      lang: BLOG_PRISMIC_LANG,
    });

    return { status: 'ok', data: mapDetail(doc) };
  } catch (error) {
    if (error instanceof NotFoundError) {
      return { status: 'not_found' };
    }

    const message =
      error instanceof Error ? error.message : 'Unknown Prismic error';
    return { status: 'error', message };
  }
}

/**
 * Returns a deduplicated descending list of years with published blog posts.
 * Falls back to an empty array if Prismic is unreachable.
 */
export async function getAvailableBlogYears(
  runtimeEnv?: Record<string, unknown>,
): Promise<number[]> {
  try {
    const client = createPrismicBlogClient(runtimeEnv);
    const docs = await client.getAllByType<BlogPostDocument>('blog_post', {
      lang: BLOG_PRISMIC_LANG,
      fetch: ['blog_post.publish_date'],
    });

    const years = new Set<number>();
    for (const doc of docs) {
      const { year } = extractPostDate(
        doc.data.publish_date,
        doc.first_publication_date,
      );
      years.add(year);
    }

    return Array.from(years).sort((a, b) => b - a);
  } catch {
    return [];
  }
}

/**
 * Sets edge caching headers for dynamic blog responses.
 * Error and 404 responses are explicitly marked `no-store` so CDN edges never cache failures.
 */
export function setBlogCacheHeaders(
  headers: Headers,
  status: 200 | 404 | 503,
): void {
  if (status === 200) {
    headers.set(
      'Cache-Control',
      'public, max-age=300, stale-while-revalidate=3600',
    );
    return;
  }

  headers.set('Cache-Control', 'no-store');
}
