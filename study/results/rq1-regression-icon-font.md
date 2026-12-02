# Post-freeze Ionicons regression test

I ran the same Playwright test against the fixed build from `main` and the
historical fault build at commit `86e7729`. The test opens the sign-in screen
and attempts to load the Ionicons font face registered by the app.

| Build | Mobile Safari (WebKit) | Desktop Chrome (Chromium) |
| --- | --- | --- |
| Fixed build | Passed | Passed |
| Historical fault (`86e7729`) | Failed at the font assertion | Failed at the font assertion |

On the fixed build, both browsers loaded the font. On the historical fault
build, both reported `status: 'error'` and a `NetworkError` instead of the
expected `status: 'loaded'`.

The test was added after the study suite was frozen, so these results are
reported separately from the frozen-suite results.