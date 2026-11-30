/**
 * Fixed, unresolvable service settings for unit tests, matching the end-to-end
 * build (see e2e/fixtures.ts). lib/auth.ts and lib/http.ts refuse to load
 * without them, and a developer's own .env must never leak into a test run, so
 * these override whatever the shell has.
 */
process.env.EXPO_PUBLIC_API_URL = 'http://api.e2e.invalid';
process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://e2e.supabase.invalid';
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'e2e-anon-key';

/**
 * supabase-js builds a realtime client when lib/auth.ts is imported, and that
 * needs a WebSocket constructor to exist. Jest's jsdom has one; the environment
 * StrykerJS wraps around it does not. No unit test opens a socket, so a stand-in
 * that refuses to connect keeps both runs identical.
 */
if (typeof globalThis.WebSocket === 'undefined') {
  globalThis.WebSocket = class WebSocketUnavailableInTests {
    constructor() {
      throw new Error('Unit tests must not open WebSockets');
    }
  };
}
