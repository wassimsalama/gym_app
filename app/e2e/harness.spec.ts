/**
 * Harness checks, not tests of app behaviour. They prove what every real
 * end-to-end test relies on: the production bundle boots in both browsers, the
 * router runs, the HTML shell carries the same patches users get, and deep
 * links are served the way Cloudflare Pages serves them.
 * Real tests are designed from the graph-coverage model of the user flows and
 * go alongside this file.
 */
import fs from 'node:fs';
import path from 'node:path';

import { expect, test } from './fixtures';

/** First file below `dir` whose path has a `segment` directory, relative to dist-e2e. */
function findUnder(dir: string, segment: string, inside = false): string | null {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const within = inside || entry.name === segment;
    if (entry.isDirectory()) {
      const hit = findUnder(full, segment, within);
      if (hit) return hit;
    } else if (inside) {
      return path
        .relative(path.join(__dirname, '..', 'dist-e2e'), full)
        .split(path.sep)
        .join('/');
    }
  }
  return null;
}

test('the bundle boots and a signed-out visitor lands on sign-in', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByPlaceholder('Email')).toBeVisible();
});

test('the HTML shell is patched the way production is', async ({ page }) => {
  // scripts/patch-html.js runs after every export, and these are the three
  // patches verify-build.js asserts. Without viewport-fit=cover iOS reports
  // every safe-area inset as zero, so Mobile Safari tests would be laying out a
  // page users never see.
  await page.goto('/');
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
    'content',
    /viewport-fit=cover/,
  );
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1);
  await expect(page.locator('style#mobile-shell')).toHaveCount(1);
});

test('files under node_modules are served as missing, as the deploy drops them', async ({
  request,
}) => {
  // Any real file in the build will do; expo-router's dev-screen images always
  // land under assets/node_modules. If a future build has none, there is
  // nothing for the deploy to drop and nothing to check.
  const found = findUnder(path.join(__dirname, '..', 'dist-e2e', 'assets'), 'node_modules');
  test.skip(!found, 'this build has no files under node_modules');

  const response = await request.get('/' + found!);
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/html');
});

test('a deep link is answered by the single-page-app fallback', async ({ page }) => {
  const response = await page.goto('/reset-password');
  expect(response?.status()).toBe(200);
  expect(response?.headers()['content-type']).toContain('text/html');
});
