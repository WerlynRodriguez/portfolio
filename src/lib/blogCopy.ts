/** Static English UI copy for the blog section. */
export const blogCopy = {
  meta: {
    title: 'Blog — Werlyn',
    description:
      'Technical notes, engineering logs, and software development articles by Werlyn.',
    yearTitle: (year: number) => `Blog (${year}) — Werlyn`,
    yearDescription: (year: number) =>
      `Articles and engineering notes published in ${year} by Werlyn.`,
  },
  header: {
    prefix: '// ARCHIVE_FEED',
    title: 'Blog',
    subtitle: 'Engineering notes, architecture logs, and field dispatches.',
    yearPrefix: (year: number) => `// ARCHIVE_${year}`,
    yearTitle: (year: number) => `Blog · ${year}`,
    yearSubtitle: (year: number) =>
      `Filtered dispatches published during ${year}.`,
  },
  filters: {
    ariaLabel: 'Filter posts by year',
    allYears: 'All years',
  },
  sections: {
    featured: 'Featured',
    morePosts: 'More Posts',
    archive: 'More from the archive',
  },
  toc: {
    label: 'On this page',
    ariaLabel: 'Table of contents',
  },
  pagination: {
    ariaLabel: 'Blog pagination',
    previous: 'Previous',
    next: 'Next',
    indicator: (page: number, totalPages: number) =>
      `Page ${page} of ${totalPages}`,
  },
  article: {
    breadcrumbAria: 'Breadcrumb',
    blogCrumb: 'Blog',
    backToBlog: 'Back to all posts',
    readingTime: (minutes: number) => `${minutes} min read`,
    publishedLabel: 'Published on',
  },
  empty: {
    yearCode: (year: number) => `EMPTY_ARCHIVE // ${year}`,
    globalCode: 'EMPTY_ARCHIVE // 0_ENTRIES',
    yearTitle: (year: number) => `No dispatches logged for ${year}`,
    globalTitle: 'No dispatches published yet',
    yearDescription: (year: number) =>
      `No articles matched the ${year} archive window. Select another year or browse the full feed.`,
    globalDescription:
      'No articles are currently published in the repository. Check back soon for new notes.',
    backToAll: 'View all posts',
    availableYearsHeading: 'Available archive years',
  },
  error: {
    code: 'UPSTREAM_503 // CMS_UNAVAILABLE',
    title: 'Unable to reach the blog feed',
    description:
      'The content service did not respond in time. Please try again in a few moments.',
    retry: 'Reload page',
    backHome: 'Back to portfolio',
  },
} as const;
