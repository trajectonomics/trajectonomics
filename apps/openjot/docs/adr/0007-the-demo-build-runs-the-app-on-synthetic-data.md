---
status: accepted
---

# The Demo build runs the app on synthetic data in the browser

The OpenJot page on the Site now carries the real app in its hero, behind a click-to-load phone
frame. A visitor must be able to use it as if they were using the app: add a record, change the month,
scan slips, edit settings. A plain screenshot cannot do that, and the Android build cannot run in a
browser because every screen reads its data through Tauri commands and the `MooJotAndroid` bridge.

## Decision

- **`bun run build:demo` builds a second target, not a second app.** It sets `OPENJOT_DEMO=1` and
  runs `vite build --mode demo`. `svelte.config.js` sees the same variable, sets SvelteKit's base to
  `/openjot/demo`, and points `adapter-static` at its own `build-demo/` pages and assets and its own
  `.svelte-kit-demo/` directory. The normal `bun run build` keeps the adapter's defaults, so the
  Android build's output and behaviour are unchanged, and the two builds can run at the same time
  from a clean checkout. `turbo.json` declares the task's outputs (`build-demo/**`).
- **Absolute asset URLs go through the base.** `$app/paths`' `base` names the Demo's mount, and
  `src/lib/assets.ts` adds it. `/mascot/...`, `/app-icon.png` and `/third-party-notices.txt` resolve
  under `/openjot/demo` without changing the Android build, where `base` is empty.
- **The Demo backend is installed in `src/hooks.client.ts` `init`, before the app mounts.** The file
  is `src/lib/demo/`:
  - `data.ts` is the pure seeded data. It builds six periods of synthetic records around the real
    current date, so the Demo always has something to show, and every date is today or earlier (the
    1st of a month works too).
  - `commands.ts` is the pure stateful backend. It handles every command in `src/lib/api.ts` and
    changes the in-memory state, so adding, editing and deleting records, accounts, categories,
    tags, budgets, payee rules, settings, recurring rules, scans and statement imports really change
    what Home, Summary, Compare, Budgets and Search return. Every handler that depends on the date
    takes `now` as an argument, and the month-start-day setting goes through `$lib/period`.
  - `install.ts` swaps `window.localStorage` for an in-memory `Storage`, seeds the first-run keys
    (onboarding done, what's-new seen, the default theme and the robot mascot), parses `?lang=th|en`
    and installs fake `window.__TAURI_INTERNALS__` and `window.MooJotAndroid` objects.
  - The fake Android bridge is the signature feature: "scan slips" answers with the same
    `moojot:scan-batch` window events the Kotlin side sends, importing three synthetic slips the first
    time and reporting duplicates afterwards; picking a photo sends one slip through
    `moojot:scan-candidates`. Share and export download a file; permission requests and the
    notification answer are granted; picking a statement PDF answers with three synthetic records.
- **Reload is reset.** There is no persistence: the state lives in the page's memory, analytics is
  compiled off (`analyticsSupported()` is false in the Demo even though the fake bridge looks like
  Android), and the Demo never calls `/openjot/ingest`, `/openjot/api` or any `/openjot/go|download`
  URL. The built page carries `<meta name="robots" content="noindex">`.
- **A new native call needs a Demo handler.** Any command added to `src/lib/api.ts` must get a case
  in `commands.ts` and an entry in `HANDLED_COMMANDS`; `tests/unit/demo.test.mjs` reads `api.ts` and
  fails when one is missing. A new `MooJotAndroid` method or `moojot:*` event that the app depends on
  gets a fake in `install.ts` under the same rule.

## Consequences

- The Demo build depends on the app's own screens and data model, so it cannot drift from the app
  the way a hand-made prototype would.
- The Demo build is larger than the Android build's HTML because it includes the synthetic backend,
  but it is still static files under the Site's `/openjot/demo/` CSP, and the Site judges it by the
  Demo's build rules rather than its own page rules.
- The synthetic data is generated relative to the visitor's clock. Two visitors on different days
  see different dates, and a refresh moves the current month forward at a month boundary; no record
  is ever dated in the future.

## Inside the Site's phone frame

The app turns overscroll off and takes a downward swipe on Home for pull-to-refresh. Framed on the
Site, that left a phone visitor unable to scroll the page from the app, which fills the screen. So the
framed Demo hands a vertical swipe past either end to the page and has no pull-to-refresh; scanning is
in the add menu. Opened full screen, the Demo behaves as the app does.
