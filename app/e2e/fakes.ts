/**
 * Fakes for the two services the app talks to, so end-to-end tests can drive
 * signed-in flows with no real backend. Infrastructure only: which outcomes a
 * test asks for, and what it asserts, belong to the test.
 *
 *   const auth = await fakeSupabase(page, { signIn: 'ok' });
 *   const api = await fakeApi(page, {
 *     'GET /goals/active': { status: 404, json: { detail: 'No active goal' } },
 *   });
 *   ...
 *   expect(api.calls).toContainEqual(expect.objectContaining({ method: 'DELETE' }));
 *   expect(api.unhandled).toEqual([]);
 *
 * Both record every request they answer, so a test can assert what the page
 * sent as well as what it shows. A request to a service with no matching fake
 * gets a 501 and lands in `unhandled`, so a missing fake is easy to spot instead
 * of hiding behind an error screen.
 *
 * The canned auth outcomes are Supabase's real responses (status and error
 * code, as supabase-js parses them), not guesses at what the app expects.
 */
import type { Page, Request, Route } from '@playwright/test';

import { API_URL, SUPABASE_URL } from './fixtures';

export const FAKE_USER = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'e2e@example.invalid',
} as const;

export type Call = {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
};

export type FakeResponse = { status?: number; json?: unknown; headers?: Record<string, string> };
type Handler = FakeResponse | 'network-error' | ((call: Call) => FakeResponse | 'network-error');

// ── Supabase auth ───────────────────────────────────────────────────────────

/**
 * Outcomes Supabase's auth server can give. `network-error` is a request that
 * never reaches a server (supabase-js reports it as AuthRetryableFetchError,
 * status 0); 500 and 503 are a server that is up but broken.
 */
export type AuthOutcome =
  | 'ok'
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'user_already_exists'
  | 'weak_password'
  | 'same_password'
  | 'over_request_rate_limit'
  | 'server_error'
  | 'unavailable'
  | 'network-error';

const AUTH_ERRORS: Record<Exclude<AuthOutcome, 'ok' | 'network-error'>, FakeResponse> = {
  invalid_credentials: authError(400, 'invalid_credentials', 'Invalid login credentials'),
  email_not_confirmed: authError(400, 'email_not_confirmed', 'Email not confirmed'),
  user_already_exists: authError(422, 'user_already_exists', 'User already registered'),
  weak_password: authError(422, 'weak_password', 'Password should be at least 6 characters.'),
  same_password: authError(
    422,
    'same_password',
    'New password should be different from the old password.',
  ),
  over_request_rate_limit: authError(429, 'over_request_rate_limit', 'Request rate limit reached'),
  server_error: authError(500, 'unexpected_failure', 'Internal server error'),
  unavailable: authError(503, 'unexpected_failure', 'Service unavailable'),
};

function authError(status: number, code: string, msg: string): FakeResponse {
  return { status, json: { code: status, error_code: code, msg } };
}

/** An unsigned JWT with the claims supabase-js reads. Nothing verifies it. */
function fakeJwt(expiresAt: number): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return [
    encode({ alg: 'HS256', typ: 'JWT' }),
    encode({
      sub: FAKE_USER.id,
      email: FAKE_USER.email,
      aud: 'authenticated',
      role: 'authenticated',
      exp: expiresAt,
    }),
    'fake-signature',
  ].join('.');
}

function user(confirmed = true) {
  return {
    id: FAKE_USER.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: FAKE_USER.email,
    email_confirmed_at: confirmed ? '2026-09-01T00:00:00Z' : null,
    app_metadata: { provider: 'email', providers: ['email'] },
    user_metadata: {},
    created_at: '2026-09-01T00:00:00Z',
  };
}

/** A session as Supabase returns it, valid for an hour from now. */
export function fakeSession() {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  return {
    access_token: fakeJwt(expiresAt),
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expiresAt,
    refresh_token: 'fake-refresh-token',
    user: user(),
  };
}

export type SupabaseFakes = {
  signIn?: AuthOutcome;
  signUp?: AuthOutcome | 'ok-needs-confirmation';
  recover?: AuthOutcome;
  updateUser?: AuthOutcome;
  resend?: AuthOutcome;
  refresh?: AuthOutcome;
};

/**
 * Fake Supabase's auth endpoints. Anything not listed answers `ok`; sign-up
 * defaults to `ok-needs-confirmation`, because this project requires email
 * confirmation, so a real sign-up returns a user and no session.
 */
export async function fakeSupabase(page: Page, fakes: SupabaseFakes = {}) {
  const outcome = (
    o: AuthOutcome | undefined,
    ok: () => FakeResponse,
  ): FakeResponse | 'network-error' =>
    o === undefined || o === 'ok' ? ok() : o === 'network-error' ? 'network-error' : AUTH_ERRORS[o];

  return serve(page, SUPABASE_URL, {
    'POST /auth/v1/token': (call) =>
      call.query.grant_type === 'refresh_token'
        ? outcome(fakes.refresh, () => ({ json: fakeSession() }))
        : outcome(fakes.signIn, () => ({ json: fakeSession() })),
    'POST /auth/v1/signup': () =>
      fakes.signUp === 'ok-needs-confirmation' || fakes.signUp === undefined
        ? { json: user(false) }
        : outcome(fakes.signUp, () => ({ json: fakeSession() })),
    'POST /auth/v1/recover': () => outcome(fakes.recover, () => ({ json: {} })),
    'PUT /auth/v1/user': () => outcome(fakes.updateUser, () => ({ json: user() })),
    'GET /auth/v1/user': () => ({ json: user() }),
    'POST /auth/v1/resend': () => outcome(fakes.resend, () => ({ json: {} })),
    'POST /auth/v1/logout': () => ({ status: 204 }),
  });
}

/**
 * Start the page already signed in, as if a session had been saved on an
 * earlier visit. Call before `page.goto`. Pair it with `fakeSupabase` so a
 * token refresh, if one happens, is answered.
 */
export async function startSignedIn(page: Page): Promise<void> {
  const key = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;
  await page.addInitScript(
    ([storageKey, session]) => {
      window.localStorage.setItem(storageKey, JSON.stringify(session));
    },
    [key, fakeSession()] as const,
  );
}

// ── The API ─────────────────────────────────────────────────────────────────

/**
 * Fake the API. Keys are `"METHOD /path"`, without the query string; use `*`
 * for one path segment (`'DELETE /photos/*'`). A handler is a response, a
 * function of the call, or `'network-error'` for a request that never arrives.
 */
export async function fakeApi(page: Page, handlers: Record<string, Handler>) {
  return serve(page, API_URL, handlers);
}

// ── Shared ──────────────────────────────────────────────────────────────────

function resolve(handler: Handler, call: Call): FakeResponse | 'network-error' {
  return typeof handler === 'function' ? handler(call) : handler;
}

function matches(pattern: string, method: string, path: string): boolean {
  const [want, wantPath] = pattern.split(' ');
  if (want !== method) return false;
  const a = wantPath.split('/');
  const b = path.split('/');
  return a.length === b.length && a.every((part, i) => part === '*' || part === b[i]);
}

function toCall(request: Request): Call {
  const url = new URL(request.url());
  let body: unknown = request.postData();
  try {
    body = request.postDataJSON();
  } catch {
    // Not JSON; keep the raw text.
  }
  return {
    method: request.method(),
    path: url.pathname,
    query: Object.fromEntries(url.searchParams),
    body: body ?? null,
  };
}

async function serve(page: Page, origin: string, handlers: Record<string, Handler>) {
  const calls: Call[] = [];
  const unhandled: Call[] = [];

  await page.route(`${origin}/**`, async (route: Route) => {
    const request = route.request();
    const cors = {
      'Access-Control-Allow-Origin': request.headers()['origin'] ?? '*',
      'Access-Control-Allow-Credentials': 'true',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    };

    // The browser's CORS preflight. Not a call the app made, so not recorded.
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }

    const call = toCall(request);
    const key = Object.keys(handlers).find((pattern) => matches(pattern, call.method, call.path));
    if (!key) {
      unhandled.push(call);
      await route.fulfill({
        status: 501,
        headers: cors,
        json: { detail: `No fake for ${call.method} ${call.path}` },
      });
      return;
    }

    calls.push(call);
    const response = resolve(handlers[key], call);
    if (response === 'network-error') {
      await route.abort('failed');
      return;
    }
    await route.fulfill({
      status: response.status ?? 200,
      headers: { ...cors, ...response.headers },
      json: response.json,
    });
  });

  return { calls, unhandled };
}
