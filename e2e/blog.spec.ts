import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('Blog Navigation & Structure', () => {
  test('navigates from English and Spanish home to /blog and back to portfolio sections', async ({
    page,
  }) => {
    await page.goto('/');
    await page.locator('#main-nav a[href="/blog"]').click();
    await expect(page).toHaveURL(/\/blog\/?$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('h1')).toHaveCount(1);

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);

    // Portfolio links in header must resolve back to the home page sections
    await page.locator('#main-nav a[href="/#projects"]').click();
    await expect(page).toHaveURL(/\/#projects$/);

    // Spanish home also links to the English blog
    await page.goto('/es/');
    await page.locator('#main-nav a[href="/blog"]').click();
    await expect(page).toHaveURL(/\/blog\/?$/);
  });
});

test.describe('Blog Adversarial Routes & Error Handling', () => {
  test('rejects malformed or out-of-range years with HTTP 404 and accessible NotFoundView', async ({
    page,
  }) => {
    const invalidYears = ['not-a-year', '1800', '99999', '2026abc'];

    for (const badYear of invalidYears) {
      const response = await page.goto(`/blog/${badYear}`);
      expect(response?.status()).toBe(404);
      await expect(page.locator('[data-not-found-view]')).toBeVisible();
      await expect(page.locator('h1')).toHaveCount(1);
    }

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);
  });

  test('renders decorative empty state with noindex for valid empty year (/blog/2001)', async ({
    page,
  }) => {
    const response = await page.goto('/blog/2001');
    expect(response?.status()).toBe(200);

    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      'content',
      'noindex, follow',
    );
    await expect(page.locator('[data-blog-empty-state]')).toBeVisible();
    await expect(page.locator('h1')).toHaveCount(1);

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);

    await page.locator('[data-blog-empty-state] a[href="/blog"]').click();
    await expect(page).toHaveURL(/\/blog\/?$/);
  });

  test('handles abusive pagination parameters without server errors', async ({
    page,
  }) => {
    const abusiveQueries = ['?page=-5', '?page=abc', '?page=0', '?page=1e5'];

    for (const query of abusiveQueries) {
      const response = await page.goto(`/blog${query}`);
      expect(response?.status()).toBe(200);
      await expect(page.locator('h1')).toHaveCount(1);
    }

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);
  });

  test('returns HTTP 404 for non-existent post UIDs', async ({ page }) => {
    const response = await page.goto('/blog/2026/non-existent-uid-xyz');
    expect(response?.status()).toBe(404);
    await expect(page.locator('[data-not-found-view]')).toBeVisible();
    await expect(page.locator('h1')).toHaveCount(1);
  });

  test('serves custom accessible 404 page without horizontal overflow on mobile', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    const response = await page.goto('/this-route-does-not-exist');
    expect(response?.status()).toBe(404);
    await expect(page.locator('[data-not-found-view]')).toBeVisible();
    await expect(page.locator('h1')).toHaveCount(1);

    const hasHorizontalOverflow = await page.evaluate(() => {
      return document.documentElement.scrollWidth > window.innerWidth;
    });
    expect(hasHorizontalOverflow).toBe(false);

    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);
  });
});

test.describe('Blog Phase 2 Editorial Layout, Themes & TOC', () => {
  test('renders /blog without horizontal overflow on desktop, tablet, and mobile', async ({
    page,
  }) => {
    const viewports = [
      { width: 1280, height: 720 },
      { width: 768, height: 1024 },
      { width: 375, height: 667 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      const response = await page.goto('/blog');
      expect(response?.status()).toBe(200);

      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(hasOverflow).toBe(false);
    }
  });

  test('passes WCAG 2.2 AA Axe scan across dark, light, and bee themes on /blog and /blog/2001', async ({
    page,
  }) => {
    const themes = ['dark', 'light', 'bee'] as const;

    for (const theme of themes) {
      await page.goto('/blog');
      await page.evaluate((t) => localStorage.setItem('theme', t), theme);
      await page.reload();

      const blogAxe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      expect(blogAxe.violations).toEqual([]);

      await page.goto('/blog/2001');
      const emptyAxe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      expect(emptyAxe.violations).toEqual([]);
    }
  });

  test('supports clickable image-top cards, year filtering, and responsive TOC when posts exist', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/blog');

    const cards = page.locator('[data-blog-card]');
    const cardCount = await cards.count();
    if (cardCount === 0) {
      await expect(page.locator('[data-blog-empty-state]')).toBeVisible();
      return;
    }

    // Every card has a 16:9 image or CAD SVG placeholder and no redundant "Read article" button
    for (let i = 0; i < cardCount; i++) {
      const card = cards.nth(i);
      await expect(card.locator('.post-media')).toBeVisible();
      await expect(
        card.getByRole('link', { name: /read article/i }),
      ).toHaveCount(0);
    }

    // Clicking the secondary /[year] link navigates to the year archive independently
    const firstCard = cards.first();
    const yearHref = await firstCard
      .locator('a.post-year')
      .getAttribute('href');
    expect(yearHref).toMatch(/^\/blog\/\d{4}$/);

    await firstCard.locator('a.post-year').click();
    await expect(page).toHaveURL(new RegExp(`${yearHref}$`));

    // Clicking the card surface (media) opens the article via stretched link
    const yearCards = page.locator('[data-blog-card]');
    await expect(yearCards.first()).toBeVisible();
    const expectedPostHref = await yearCards
      .first()
      .locator('a.card-link')
      .getAttribute('href');
    expect(expectedPostHref).toBeTruthy();

    const firstMedia = yearCards.first().locator('.post-media');
    await firstMedia.scrollIntoViewIfNeeded();
    const mediaBox = await firstMedia.boundingBox();
    expect(mediaBox).not.toBeNull();
    if (mediaBox) {
      await page.mouse.click(
        mediaBox.x + mediaBox.width / 2,
        mediaBox.y + mediaBox.height / 2,
      );
    }
    await expect(page).toHaveURL(new RegExp(`${expectedPostHref}$`));
    await expect(page.locator('h1')).toHaveCount(1);

    const headingCount = await page
      .locator('.blog-prose :is(h2, h3)[id]')
      .count();
    if (headingCount >= 2) {
      const desktopToc = page.locator('[data-blog-toc="desktop"]');
      await expect(desktopToc).toBeVisible();
      await expect(page.locator('[data-blog-toc="mobile"]')).toBeHidden();

      const firstTocLink = desktopToc.locator('a.toc-link').first();
      const targetHash = await firstTocLink.getAttribute('href');
      expect(targetHash).toMatch(/^#[a-z0-9-]+$/);
      if (targetHash) {
        await expect(page.locator(targetHash)).toBeAttached();
      }

      await expect(desktopToc.locator('.toc-cursor').first()).toBeAttached();
      await expect(
        desktopToc.locator('[data-toc-link][aria-current="true"]'),
      ).toHaveCount(1);

      const toggleCount = await desktopToc.locator('[data-toc-toggle]').count();
      if (toggleCount > 0) {
        const expandedCount = await desktopToc
          .locator('[data-toc-group][data-expanded="true"]')
          .count();
        expect(expandedCount).toBeLessThanOrEqual(1);

        const firstParentGroup = desktopToc
          .locator('[data-toc-group][data-expanded]')
          .first();
        const firstParentLink = firstParentGroup.locator(
          '[data-toc-parent-link]',
        );
        if ((await firstParentGroup.getAttribute('data-expanded')) === 'true') {
          await firstParentLink.click();
          await expect(firstParentGroup).toHaveAttribute(
            'data-expanded',
            'false',
          );
          await firstParentLink.click();
          await expect(firstParentGroup).toHaveAttribute(
            'data-expanded',
            'true',
          );
        }
      }

      // On mobile viewport, sticky desktop TOC hides and native <details> TOC auto-closes on link click
      await page.setViewportSize({ width: 375, height: 667 });
      const mobileToc = page.locator('[data-blog-toc="mobile"]');
      await expect(mobileToc).toBeVisible();
      await expect(desktopToc).toBeHidden();
      await expect(mobileToc).not.toHaveAttribute('open', '');

      await mobileToc.locator('summary').click();
      await expect(mobileToc).toHaveAttribute('open', '');

      const mobileLeafOrChild = mobileToc
        .locator('[data-toc-link]:not([data-toc-parent-link])')
        .first();
      if ((await mobileLeafOrChild.count()) > 0) {
        await mobileLeafOrChild.click();
        await expect(mobileToc).not.toHaveAttribute('open', '');
      }
    }

    const postAxe = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(postAxe.violations).toEqual([]);
  });
});
