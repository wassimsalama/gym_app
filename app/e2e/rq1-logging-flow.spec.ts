/**
 * RQ1, Section C: edge coverage of the logging flows (weight, nutrition,
 * photos). Edges L1–L8 are in study/rq1-test-requirements.md. Oracles check
 * the screen, and the request the page sends, since a flow that looks right
 * but sends nothing is exactly the kind of fault these tests exist to catch.
 *
 * The default unit is lb (lib/profile.ts); weights below are typed in lb and
 * checked in kg: 180.5 / 2.2046226 = 81.873 kg to 3 decimals.
 */
import type { Page } from '@playwright/test';

import { fakeApi, fakeSupabase, startSignedIn } from './fakes';
import { expect, test } from './fixtures';

const GOAL = {
  id: 1,
  start_weight_kg: 90,
  goal_weight_kg: 80,
  start_date: '2026-11-01',
  target_date: null,
  status: 'active',
};
// A 1×1 PNG, so photo tiles render without any network request.
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function localToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function signedInAt(page: Page, path: string, extra: Parameters<typeof fakeApi>[1] = {}) {
  await fakeSupabase(page);
  const api = await fakeApi(page, {
    'GET /goals/active': { json: GOAL },
    'PUT /daily-logs/*': (call) => ({
      json: { date: call.path.split('/').pop(), ...(call.body as object) },
    }),
    ...extra,
  });
  await startSignedIn(page);
  await page.goto(path);
  return api;
}

const logWrites = (api: Awaited<ReturnType<typeof fakeApi>>) =>
  api.calls.filter((c) => c.method === 'PUT' && c.path.startsWith('/daily-logs/'));

// ── Weight: L1, L2 ──────────────────────────────────────────────────────────

test('L1 [Weight → saved]: a typed weight is saved for today in kg', async ({ page }) => {
  const api = await signedInAt(page, '/weight');
  await page.getByPlaceholder('—').fill('180.5');
  await page.getByText('Save', { exact: true }).click();

  await expect.poll(() => logWrites(api).length).toBe(1);
  const [write] = logWrites(api);
  expect(write.path).toBe(`/daily-logs/${localToday()}`);
  expect(write.body).toEqual({ weight_kg: 81.873 });
});

test('L2 [Weight → error]: an unreadable weight is refused and nothing is sent', async ({
  page,
}) => {
  const api = await signedInAt(page, '/weight');
  await page.getByPlaceholder('—').fill('abc');
  await page.getByText('Save', { exact: true }).click();
  await expect(page.getByText('Enter a weight first')).toBeVisible();
  expect(logWrites(api)).toHaveLength(0);
});

// ── Nutrition: L3, L4 ───────────────────────────────────────────────────────

// Nutrition reloads the dashboard after saving; it only reads the TDEE block.
const NUTRITION_READS = {
  'GET /daily-logs': { json: [] },
  'GET /dashboard': {
    json: {
      streaks: { logged_14: 0, trained_14: 0 },
      weight: { current_smoothed_kg: null, delta_since_start_kg: null, series: [] },
      goal: null,
      steps: { today: null, average: null, days_logged: 0, reliable: false },
      tdee: { estimate_kcal: null, days_of_data: 0, reliable: false },
      volume: [],
      prs_recent: [],
    },
  },
};

async function fillNutrition(page: Page, values: [string, string, string, string]) {
  await expect(page.getByText('Nutrition', { exact: true }).first()).toBeVisible();
  const fields = page.getByRole('textbox');
  for (const [i, value] of values.entries()) await fields.nth(i).fill(value);
}

test('L3 [Nutrition → saved]: calories and macros are saved for today', async ({ page }) => {
  const api = await signedInAt(page, '/nutrition', NUTRITION_READS);
  await fillNutrition(page, ['2000', '150', '200', '67']);
  // 4·150 + 4·200 + 9·67 = 2003 kcal, within 10% of 2000: no note.
  await expect(page.getByText(/Your macros work out to/)).toHaveCount(0);
  await page.getByText('Save', { exact: true }).click();

  await expect(page.getByText('Saved for today.')).toBeVisible();
  const [write] = logWrites(api);
  expect(write.path).toBe(`/daily-logs/${localToday()}`);
  expect(write.body).toEqual({ calories: 2000, protein_g: 150, carbs_g: 200, fat_g: 67 });
});

test('L4 [Nutrition → note → saved]: a macro mismatch is pointed out but never blocks saving', async ({
  page,
}) => {
  const api = await signedInAt(page, '/nutrition', NUTRITION_READS);
  // 2500 against 2003 computed is 24.8% over.
  await fillNutrition(page, ['2500', '150', '200', '67']);
  await expect(
    page.getByText('Your macros work out to 2003 kcal, but you entered 2500.', { exact: false }),
  ).toBeVisible();
  await page.getByText('Save', { exact: true }).click();
  await expect(page.getByText('Saved for today.')).toBeVisible();
  expect(logWrites(api)[0].body).toMatchObject({ calories: 2500 });
});

// ── Photos: L5–L8 ───────────────────────────────────────────────────────────

async function openTodaysPhoto(page: Page) {
  let photos = [{ id: 7, taken_on: localToday(), view_url: PNG, thumb_url: PNG }];
  const api = await signedInAt(page, '/photos', {
    'GET /photos': () => ({ json: photos }),
    'DELETE /photos/*': () => {
      photos = [];
      return { status: 204 };
    },
  });
  await expect(page.locator('img')).toHaveCount(1);
  await page.locator('img').first().click();
  await expect(page.getByText('Delete', { exact: true })).toBeVisible();
  return api;
}

test('L5 [Photos → viewer → confirm → deleted]: deleting asks first, then sends the delete', async ({
  page,
}) => {
  const api = await openTodaysPhoto(page);
  await page.getByText('Delete', { exact: true }).click();
  await expect(page.getByText('Delete this photo?')).toBeVisible();
  await page.getByText('Delete', { exact: true }).last().click();

  await expect
    .poll(() => api.calls.filter((c) => c.method === 'DELETE').map((c) => c.path))
    .toEqual(['/photos/7']);
  await expect(page.locator('img')).toHaveCount(0);
});

test('L6 [Photos → viewer → confirm → kept]: "Keep" closes the question and deletes nothing', async ({
  page,
}) => {
  const api = await openTodaysPhoto(page);
  await page.getByText('Delete', { exact: true }).click();
  await expect(page.getByText('Delete this photo?')).toBeVisible();
  await page.getByText('Keep', { exact: true }).click();

  await expect(page.getByText('Delete this photo?')).toHaveCount(0);
  expect(api.calls.filter((c) => c.method === 'DELETE')).toHaveLength(0);
});

test('L7 [Photos → viewer → closed]: closing the viewer returns to the grid', async ({ page }) => {
  await openTodaysPhoto(page);
  await page.getByText('Close', { exact: true }).click();
  await expect(page.getByText('Delete', { exact: true })).toHaveCount(0);
  await expect(page.locator('img')).toHaveCount(1);
});

test('L8 [Photos → month back]: the previous month is requested', async ({ page }) => {
  const api = await signedInAt(page, '/photos', { 'GET /photos': { json: [] } });
  await expect.poll(() => api.calls.filter((c) => c.path === '/photos').length).toBe(1);
  const first = api.calls.find((c) => c.path === '/photos')!.query;

  await page.getByLabel('Previous month').click();
  await expect.poll(() => api.calls.filter((c) => c.path === '/photos').length).toBe(2);
  const second = api.calls.filter((c) => c.path === '/photos')[1].query;

  const months = (q: Record<string, string>) => Number(q.year) * 12 + Number(q.month) - 1;
  expect(months(second)).toBe(months(first) - 1);
});
