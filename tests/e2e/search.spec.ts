import { test, expect } from '@playwright/test';
import { HomePage } from './pages/HomePage';
import { EventsPage } from './pages/EventsPage';

test.describe('Search', () => {
  test('submitting the hero search bar navigates to /events', async ({ page }) => {
    const home = new HomePage(page);
    await home.goto();

    // Submit without any filters — should land on /events with all events
    await home.search({});

    await expect(page).toHaveURL(/\/events/, { timeout: 10000 });
  });

  test('an unfiltered search lists the catalogue', async ({ page }) => {
    const events = new EventsPage(page);
    await events.goto();

    // Both catalogues are searched, and the aggregator alone carries hundreds
    // of Santiago listings — an empty results page here means the search is
    // querying the wrong table again.
    expect(await events.resultsCount()).toBeGreaterThan(0);
  });

  test('searching by keyword narrows the results without emptying them', async ({ page }) => {
    const events = new EventsPage(page);
    await events.goto();
    const all = await events.resultsCount();

    await events.goto({ query: 'concierto' });
    const narrowed = await events.resultsCount();

    expect(narrowed).toBeGreaterThan(0);
    expect(narrowed).toBeLessThanOrEqual(all);
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });
  });

  test('accents are not part of the query: "sinfonica" reaches "Sinfónica"', async ({ page }) => {
    const events = new EventsPage(page);

    await events.goto({ query: 'sinfonica' });
    const bare = await events.resultsCount();
    await events.goto({ query: 'sinfónica' });
    const accented = await events.resultsCount();

    expect(bare).toBeGreaterThan(0);
    expect(accented).toBe(bare);
  });

  test('every result opens a page on DondeGO, not the ticketing site', async ({ page }) => {
    const events = new EventsPage(page);
    await events.goto({ query: 'concierto' });

    const hrefs = await events
      .eventCards()
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('href') ?? ''));

    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      expect(href).toMatch(/^\/(shows|events)\//);
    }
  });

  test('category chip navigation filters by that category', async ({ page }) => {
    const events = new EventsPage(page);
    await events.goto();

    // The category strip links with taxonomy slugs (concierto, obra-de-teatro…).
    await page.locator('nav a[href*="category="]').first().click();

    await expect(page).toHaveURL(/\/events\?.*category=/, { timeout: 10000 });
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });
  });

  test('the "all" chip removes the category filter', async ({ page }) => {
    const events = new EventsPage(page);
    await events.goto({ category: 'concierto' });

    await page.locator('nav a[href="/events"]').first().click();

    await expect(page).toHaveURL(/\/events$/, { timeout: 10000 });
  });

  test('a legacy category link still lands on results', async ({ page }) => {
    // The homepage strips still link with the old vocabulary.
    const events = new EventsPage(page);
    await events.goto({ category: 'music' });

    expect(await events.resultsCount()).toBeGreaterThan(0);
  });
});
