/**
 * RQ1, Section C: edge coverage of the authentication and onboarding graph.
 *
 * Nodes and edges E1–E18 are the facts table in study/rq1-test-requirements.md.
 * Each test is one test path; its name lists the edges it covers. Oracles check
 * three things, as the methodology requires: what the screen shows, the route,
 * and the requests the page sent (recorded by the fakes).
 */
import type { Page } from '@playwright/test';

import { FAKE_USER, fakeApi, fakeSupabase, startSignedIn, type SupabaseFakes } from './fakes';
import { expect, test } from './fixtures';

const GOAL = {
  id: 1,
  start_weight_kg: 90,
  goal_weight_kg: 80,
  start_date: '2026-11-01',
  target_date: null,
  status: 'active',
};
const NO_GOAL = { status: 404, json: { detail: 'No active goal' } };

function localToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function fillSignIn(page: Page, password = 'correct horse') {
  await page.getByPlaceholder('Email').fill(FAKE_USER.email);
  await page.getByPlaceholder('Password').fill(password);
}

async function submitSignIn(page: Page) {
  await page.getByText('Sign in', { exact: true }).click();
}

async function onDashboard(page: Page) {
  await expect(page.getByText('Dashboard', { exact: true })).toBeVisible();
  await expect(page).not.toHaveURL(/sign-in|onboarding|reset-password/);
}

// ── Entry: E1, E2, E3 ───────────────────────────────────────────────────────

test('C1 [E1]: a cold load with no session goes to sign in', async ({ page }) => {
  await fakeSupabase(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByPlaceholder('Email')).toBeVisible();
});

test('C2 [E2]: signed in with no goal, a cold load goes to onboarding', async ({ page }) => {
  await fakeSupabase(page);
  const api = await fakeApi(page, { 'GET /goals/active': NO_GOAL });
  await startSignedIn(page);
  await page.goto('/');
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByText('Two numbers')).toBeVisible();
  expect(api.calls.map((c) => `${c.method} ${c.path}`)).toContain('GET /goals/active');
});

test('C3 [E3]: signed in with a goal, a cold load goes to the dashboard', async ({ page }) => {
  await fakeSupabase(page);
  await fakeApi(page, { 'GET /goals/active': { json: GOAL } });
  await startSignedIn(page);
  await page.goto('/');
  await onDashboard(page);
});

test('C4 [E3]: if the goal request fails, the dashboard opens, not onboarding', async ({
  page,
}) => {
  await fakeSupabase(page);
  await fakeApi(page, { 'GET /goals/active': 'network-error' });
  await startSignedIn(page);
  await page.goto('/');
  await onDashboard(page);
});

// ── Links between the signed-out screens: E4–E7 ─────────────────────────────

test('C5 [E4, E5]: sign in → sign up → sign in', async ({ page }) => {
  await fakeSupabase(page);
  await page.goto('/sign-in');
  await page.getByText('Create one').click();
  await expect(page).toHaveURL(/\/sign-up$/);
  await expect(page.getByText('Six characters minimum.')).toBeVisible();
  await page.getByRole('link', { name: /Sign in/ }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('C6 [E6, E7]: sign in → forgot password → sign in', async ({ page }) => {
  await fakeSupabase(page);
  await page.goto('/sign-in');
  await page.getByText('Forgotten your password?').click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await expect(page.getByText('Reset your password')).toBeVisible();
  await page.getByText('Back to sign in').click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

// ── Signing in: E8, E9 and the three branches of the failure handler ────────

test('C7 [E8]: correct details with a goal reach the dashboard', async ({ page }) => {
  const auth = await fakeSupabase(page, { signIn: 'ok' });
  await fakeApi(page, { 'GET /goals/active': { json: GOAL } });
  await page.goto('/sign-in');
  await fillSignIn(page);
  await submitSignIn(page);
  await onDashboard(page);
  const token = auth.calls.find((c) => c.path === '/auth/v1/token');
  expect(token?.query.grant_type).toBe('password');
  expect(token?.body).toMatchObject({ email: FAKE_USER.email, password: 'correct horse' });
});

test('C8 [E8]: correct details with no goal reach onboarding (spec §2.6)', async ({ page }) => {
  // Known defect, found while building this graph: after signing in on the
  // sign-in screen the app opens the dashboard without asking for the goal,
  // so a new account skips onboarding. A cold load (C2) does check. Marked as
  // an expected failure so the suite stays green; it is reported in Findings.
  test.fail();
  await fakeSupabase(page, { signIn: 'ok' });
  await fakeApi(page, { 'GET /goals/active': NO_GOAL });
  await page.goto('/sign-in');
  await fillSignIn(page);
  await submitSignIn(page);
  await expect(page).toHaveURL(/\/onboarding$/, { timeout: 5_000 });
});

test('C9 [E9]: a wrong password shows Supabase’s message and stays on sign in', async ({
  page,
}) => {
  await fakeSupabase(page, { signIn: 'invalid_credentials' });
  await page.goto('/sign-in');
  await fillSignIn(page, 'wrong');
  await submitSignIn(page);
  await expect(page.getByText('Invalid login credentials')).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in$/);
});

async function failRepeatedly(page: Page, fakes: SupabaseFakes, times: number) {
  const auth = await fakeSupabase(page, fakes);
  await page.goto('/sign-in');
  await fillSignIn(page, 'whatever');
  for (let i = 0; i < times; i += 1) {
    await submitSignIn(page);
    await expect
      .poll(() => auth.calls.filter((c) => c.path === '/auth/v1/token').length)
      .toBe(i + 1);
  }
  return auth;
}

test('C10 [E9]: the 5th wrong password locks the form for 30 seconds', async ({ page }) => {
  await failRepeatedly(page, { signIn: 'invalid_credentials' }, 5);
  await expect(page.getByText('Too many attempts. Try again in 30 seconds.')).toBeVisible();
  await expect(page.getByText(/^Wait \d+ seconds?$/)).toBeVisible();
});

test('C11 [E9]: an unconfirmed address explains itself, offers a resend, and is never locked out', async ({
  page,
}) => {
  const auth = await failRepeatedly(page, { signIn: 'email_not_confirmed' }, 5);
  await expect(page.getByText(/This address has not been confirmed yet/)).toBeVisible();
  await expect(page.getByText(/Too many attempts/)).toHaveCount(0);

  await page.getByText('Resend confirmation email').click();
  await expect(page.getByText(/Sent\. If it does not arrive/)).toBeVisible();
  const resend = auth.calls.find((c) => c.path === '/auth/v1/resend');
  expect(resend?.body).toMatchObject({ email: FAKE_USER.email, type: 'signup' });
});

test('C12 [E9]: an unreachable server is not a wrong password, and is never locked out', async ({
  page,
}) => {
  await failRepeatedly(page, { signIn: 'network-error' }, 5);
  await expect(page.getByText(/Could not reach the server\. Nothing is wrong/)).toBeVisible();
  await expect(page.getByText(/Too many attempts/)).toHaveCount(0);
});

test('C13 [E9]: a broken server (503) is treated the same way', async ({ page }) => {
  await failRepeatedly(page, { signIn: 'unavailable' }, 5);
  await expect(page.getByText(/Could not reach the server/)).toBeVisible();
  await expect(page.getByText(/Too many attempts/)).toHaveCount(0);
});

// ── Signing up and resetting: E10–E13, E18 ──────────────────────────────────

test('C14 [E10]: sign up needs six characters, then asks for confirmation', async ({ page }) => {
  const auth = await fakeSupabase(page);
  await page.goto('/sign-up');
  await page.getByPlaceholder('Email').fill(FAKE_USER.email);
  const create = page.getByText('Create account', { exact: true }).last();

  await page.getByPlaceholder('Password').fill('12345');
  await create.click({ force: true });
  expect(auth.calls.filter((c) => c.path === '/auth/v1/signup')).toHaveLength(0);

  await page.getByPlaceholder('Password').fill('123456');
  await create.click();
  await expect(
    page.getByText('Check your email to confirm the address, then sign in.'),
  ).toBeVisible();
  const signup = auth.calls.find((c) => c.path === '/auth/v1/signup');
  expect(signup?.body).toMatchObject({ email: FAKE_USER.email, password: '123456' });
});

test('C15 [E10]: signing up with an address already registered shows why', async ({ page }) => {
  await fakeSupabase(page, { signUp: 'user_already_exists' });
  await page.goto('/sign-up');
  await page.getByPlaceholder('Email').fill(FAKE_USER.email);
  await page.getByPlaceholder('Password').fill('123456');
  await page.getByText('Create account', { exact: true }).last().click();
  await expect(page.getByText('User already registered')).toBeVisible();
});

test('C16 [E11]: forgot password sends the link, and "Send it again" returns to the form', async ({
  page,
}) => {
  const auth = await fakeSupabase(page);
  await page.goto('/forgot-password');
  await page.getByPlaceholder('Email').fill(FAKE_USER.email);
  await page.getByText('Send reset link').click();
  await expect(page.getByText(/The link is good for one use/)).toBeVisible();
  expect(auth.calls.find((c) => c.path === '/auth/v1/recover')?.body).toMatchObject({
    email: FAKE_USER.email,
  });

  await page.getByText('Send it again').click();
  await expect(page.getByText('Send reset link')).toBeVisible();
});

test('C17 [E12]: a recovery link opens the form; matching passwords save and open the dashboard', async ({
  page,
}) => {
  const auth = await fakeSupabase(page);
  await fakeApi(page, { 'GET /goals/active': { json: GOAL } });
  // The emailed link lands with the session in the URL fragment.
  const session = new URLSearchParams({
    access_token: fakeAccessToken(),
    refresh_token: 'fake-refresh-token',
    expires_in: '3600',
    expires_at: String(Math.floor(Date.now() / 1000) + 3600),
    token_type: 'bearer',
    type: 'recovery',
  });
  await page.goto(`/reset-password#${session}`);
  await expect(page.getByText('Choose a new password')).toBeVisible();

  await page.getByPlaceholder('New password').fill('new-secret');
  await page.getByPlaceholder('Repeat it').fill('new-secre');
  await expect(page.getByText('Those do not match yet.')).toBeVisible();

  await page.getByPlaceholder('Repeat it').fill('new-secret');
  await expect(page.getByText('Those do not match yet.')).toHaveCount(0);
  await page.getByText('Save new password').click();

  await onDashboard(page);
  const update = auth.calls.find((c) => c.method === 'PUT' && c.path === '/auth/v1/user');
  expect(update?.body).toMatchObject({ password: 'new-secret' });
});

test('C18 [E13]: an expired or used link offers a new link, or a way back to sign in', async ({
  page,
}) => {
  await fakeSupabase(page);
  await page.goto('/reset-password');
  await page.getByText('Request a new link').click();
  await expect(page).toHaveURL(/\/forgot-password$/);

  await page.goto('/reset-password');
  await page.getByText('Back to sign in').click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('C19 [E18]: an ordinary session visiting reset password is sent to the dashboard', async ({
  page,
}) => {
  await fakeSupabase(page);
  await fakeApi(page, { 'GET /goals/active': { json: GOAL } });
  await startSignedIn(page);
  await page.goto('/reset-password');
  await onDashboard(page);
});

// ── Onboarding and settings: E14–E17 ────────────────────────────────────────

test('C20 [E14]: onboarding rejects a bad weight, then saves weight and goal and opens the dashboard', async ({
  page,
}) => {
  // The default unit is lb (lib/profile.ts), so 90 and 80 are pounds:
  // 90 / 2.2046226 = 40.823 kg and 80 / 2.2046226 = 36.287 kg, to 3 decimals.
  await fakeSupabase(page);
  let goal: unknown = null;
  const api = await fakeApi(page, {
    'GET /goals/active': () => (goal ? { json: goal } : NO_GOAL),
    'PUT /daily-logs/*': (call) => ({
      json: { date: call.path.split('/').pop(), ...(call.body as object) },
    }),
    'POST /goals': () => {
      goal = { ...GOAL, goal_weight_kg: 80 };
      return { status: 201, json: goal };
    },
  });
  await startSignedIn(page);
  await page.goto('/');
  await expect(page.getByText('Two numbers')).toBeVisible();

  const [current, target] = await page.getByPlaceholder('—').all();
  await current.fill('abc');
  await target.fill('80');
  await page.getByText('Start', { exact: true }).click();
  await expect(page.getByText('Enter your current weight')).toBeVisible();

  await current.fill('90');
  await page.getByText('Start', { exact: true }).click();
  await onDashboard(page);

  const log = api.calls.find((c) => c.method === 'PUT' && c.path.startsWith('/daily-logs/'));
  expect(log?.path).toBe(`/daily-logs/${localToday()}`);
  expect(log?.body).toEqual({ weight_kg: 40.823 });
  expect(api.calls.find((c) => c.method === 'POST' && c.path === '/goals')?.body).toEqual({
    goal_weight_kg: 36.287,
  });
  // The weight is saved before the goal, which reads its start weight from it.
  const order = api.calls.map((c) => `${c.method} ${c.path.split('/')[1]}`);
  expect(order.indexOf('PUT daily-logs')).toBeLessThan(order.indexOf('POST goals'));
});

async function openSettings(page: Page) {
  await fakeApi(page, {
    'GET /goals/active': { json: GOAL },
    'POST /account/delete': { json: { deleted_photos: 0, supabase_user_pending: true } },
  });
  await startSignedIn(page);
  await page.goto('/');
  await onDashboard(page);
  await page.getByText('Settings', { exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
}

test('C21 [E15]: dashboard → settings → back to the dashboard', async ({ page }) => {
  await fakeSupabase(page);
  await openSettings(page);
  await page.getByText('Done', { exact: true }).click();
  await onDashboard(page);
});

test('C22 [E16]: signing out returns to sign in', async ({ page }) => {
  // Known defect, found by this test: signing out lands on /reset-password,
  // which says "This link has expired or has already been used". With no
  // session, the router falls back to the first screen outside the guards,
  // and reset-password is listed first in app/_layout.tsx. Marked as an
  // expected failure so the suite stays green; it is reported in Findings.
  test.fail();
  const auth = await fakeSupabase(page);
  await openSettings(page);
  await page.getByText('Sign out', { exact: true }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  expect(auth.calls.some((c) => c.path === '/auth/v1/logout')).toBe(true);
});

test('C23 [E17]: deleting the account needs DELETE typed, then signs out with a notice', async ({
  page,
}) => {
  const auth = await fakeSupabase(page);
  await openSettings(page);
  await page.getByText('Delete my account', { exact: true }).click();
  await page.getByPlaceholder('DELETE').fill('delete');
  await page.getByText('Delete everything', { exact: true }).click({ force: true });
  await page.getByPlaceholder('DELETE').fill('DELETE');
  await page.getByText('Delete everything', { exact: true }).click();

  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByText(/Your account and its data have been removed/)).toBeVisible();
  expect(auth.calls.some((c) => c.path === '/auth/v1/logout')).toBe(true);
});

/** The access token a recovery link carries. */
function fakeAccessToken(): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return [
    encode({ alg: 'HS256', typ: 'JWT' }),
    encode({ sub: FAKE_USER.id, email: FAKE_USER.email, aud: 'authenticated', exp }),
    'fake-signature',
  ].join('.');
}
