# AGENTS.md

Read the root [AGENTS.md](../../AGENTS.md) first. This file holds only what is specific to `apps/openjot`, the OpenJot Android app (formerly MooJot): Tauri 2 with a SvelteKit 2 frontend, Rust for the app engine, and Kotlin for the Android-native parts. Android comes first; the desktop and iOS targets are not shipped.

## Build and test

Run these from `apps/openjot` unless the command says otherwise.

```bash
bun run dev              # SvelteKit dev server for `bun run tauri dev`
bun run check            # svelte-kit sync, svelte-check, the unit tests and the Vite build
bun run test             # node --test tests/unit/**/*.test.mjs
bun run test:e2e         # the month-swipe width regression (needs CHROME_BIN)
bun run test:screenshots # compares tests/screenshots/baseline; never regenerate a baseline to make a change pass
bun run tauri android build --apk --target aarch64   # the Android build; see docs/release/android.md
```

The Rust tests run in the crate, with an empty `build/` in place because `tauri::generate_context!` reads `frontendDist`:

```bash
mkdir -p build
cd src-tauri && cargo test --lib
```

The landing page's tests are Node tests in `site/`: `cd site && node --test`.

## Rules for this app

1. **Versioning.** The app's `version` in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`, and its `openjot-v<version>` tag, are set by its own release process in [docs/release/android.md](docs/release/android.md), not by `tooling/release` (root rule 6). The three versions must agree before a tag is pushed; `openjot-release.yml` checks that.
2. **Biome and file length are not applied yet.** The app predates the monorepo's Biome config, so `bun run check` here is `svelte-check`, the unit tests and the build, with no Biome step and no file-length rule. A later phase adds Biome with a per-file ratchet; do not add either rule ahead of it, and do not reformat the app to match another package.
3. **Rust.** This is the monorepo's first Rust project. `src-tauri/` keeps its own `Cargo.toml` and `Cargo.lock`, and its own `openjot.yml` job; `cargo` is not part of `bun run check`. Do not add shared Rust crates until a second app needs one.
4. **Code split.** Shared logic (the sync client, the sync format, and the mapping from an OpenJot record to a `traj` transaction) is TypeScript in `packages/core`. App-only logic (the slip parser, categorizer, credit-card statement parser, bank list and database) stays in Rust, and the Android-native parts (OCR, gallery scan, widget, reminders) stay in Kotlin. Do not move app-only logic into the core to share it.
5. **CI.** `.github/workflows/openjot.yml` uses Node 24 and Bun 1.4.4, and runs only when `apps/openjot/**`, `packages/language/**`, `bun.lock` or the workflow itself changes. The Android release is `.github/workflows/openjot-release.yml` on `openjot-v*` tags; it runs in the `openjot-release` environment, which holds the `ANDROID_KEYSTORE_*` secrets and only accepts `main` and `openjot-v*` tags, so a dry run from a branch is refused. Pull request CI never builds the Android app, so after changing anything under `src-tauri/gen/android/app/src/main/res/`, compile the resources before merging: `~/Android/Sdk/build-tools/<version>/aapt2 compile --dir src-tauri/gen/android/app/src/main/res -o "$(mktemp -d -p ~/.cache)/res.zip"`. On 2026-11-27 a `--` inside an XML comment in a widget background (#623) passed every PR check and failed the `openjot-v1.6.0` build.
6. **Names that stay `moojot`.** These are stored on people's phones or in outside systems, so they never change with the product name. A new identifier uses `openjot` instead:
   - The package name is `com.trajectonomics.openjot` (the Gradle `applicationId`, the Google Play app id and, later, the iOS bundle id). It changed once, from `app.moojot.android`, in the first release after 1.6.0, and never changes again. The internal app id `app.moojot.android` stays: the Gradle `namespace`, the Tauri `identifier`, the Kotlin package and its folders, the intent actions (`app.moojot.android.DAILY_REMINDER`, `.WIDGET_ADD`, `.WIDGET_SCAN`), the SharedPreferences names and the app's localStorage keys. Tauri's glue and the Kotlin sources are built around it, and changing any of it would lose settings, records or widget and reminder wiring.
   - The database file `moojot.sqlite3`, and the backup JSON marker `"app": "MooJot"` in `export_backup_json`: restore reads the marker, and every backup keeps the same one.
   - The Rust crate `moojot` and lib `moojot_lib` (`libmoojot_lib.so`): Tauri's Android glue loads the library by that name.
   - Android resource and Kotlin class names (`Theme.moojot`, `ic_stat_moojot`, `MooWidget`, `MooJotScanner`, the `MooJotAndroid` JS bridge and the `moojot:*` window events): a home-screen widget is bound to its provider class, and the WebView glue to the bridge name.
   - The PostHog identity (`$lib: "moojot-site-worker"` and the event names) and the Worker name `moojot-site`: renaming the Worker would create a second Worker that cannot take over the custom domain.
   - The signing key's file (`moojot-release.jks`), alias and `CN=MooJot`: the certificate can never change.
   - `ARCHIVED_REPO = "trajectonomics/moojot"` in `site/release.js`: it is the v1.4.0 download fallback.
7. **Themes and the mascot.** The app has two themes, `pink-white` and `orange-black`, and `orange-black` is the default for a new install. Their CSS blocks never change to fit one another. A saved `trajectonomics` (the removed third theme) moves to `orange-black`: `normalizeTheme` in `src/lib/theme.ts` decides, `loadSavedTheme` writes the result back under the saved key, which stays `moojot_theme`, and the inline script in `src/app.html` paints `pink-white` for a saved Pink & White and `orange-black` for everything else.

   The mascot is its own setting, not part of the theme: `robot` or `moo`, under the key `openjot_mascot` in `src/lib/mascot.ts`. **Moo is hidden for now (owner, 2026-12-01):** `loadSavedMascot` and `mascotForTheme` always return the robot, the Mascot picker is not shown, and a saved `openjot_mascot` is kept but ignored; startup hands the robot to Android, so an install that had Moo gets the robot icon and widget. Moo's code, poses and launcher alias stay so it can come back. Every in-app mascot follows `activeMascot`: `MooMascot.svelte` and `EmptyMonthArt.svelte` read `activeMascot` from `src/lib/themeStore.ts`. The robot poses are copied from `apps/site/public/mascot/` into `static/mascot/robot/` so the offline app bundles them; the Moo poses are in `static/mascot/`. The robot also plays two animated WebPs that the Site does not have, `scanning.webp` (a slip scan in progress) and `thinking.webp` (a pull waiting to become a scan); `MooMascot` falls back to the still `open.webp` with `prefers-reduced-motion: reduce`. On Home the robot is a peek from the hero's bottom edge (`PeekRobot variant="home"`): the still `peek-info.webp` at rest, its wave pose, and those two animated WebPs for a pull and a scan, with the lower body behind the edge; reduced motion keeps `peek-info.webp`.

   The Android launcher icon follows that setting. The manifest declares two activity-aliases, `.LauncherRobot` (robot art, enabled in the manifest) and `.LauncherMoo` (Moo art, disabled), and `MascotIcon.kt` switches them. `MainActivity.onStop` applies the icon, because changing the enabled alias of the running task can close the app on some Android versions; the JS bridge's `setMascot` only stores the choice and redraws the widget.

   The home-screen widget draws one picture per state instead of the Mascot setting's art (owner, 2026-12-01): `widget_streak_0`..`widget_streak_5` when the person opened today or has never started, and `widget_away_1`..`widget_away_5` for days away, chosen by `widgetState` in `MooWidget.kt`, with the streak and one short line in the picture's empty top-left corner (`widget_status` is held to 70% of the width so it never runs under the robot's head). It draws the same art whatever the Mascot setting is (`widget_mascot.png` stays only as Moo's art), and the theme no longer changes it: its background is the fixed `widget_frame`.
8. **Never test the live short links with a browser user agent.** A GET to `trajectonomics.com/openjot/go/…` or `/openjot/download…` is counted in PostHog as a real click or download unless `tracking.js` sees a bot: HEAD requests, an empty user agent and the `BOT` pattern (which matches curl's default user agent) are skipped, a phone or browser user agent is not. Test the Worker with `node --test` in `site/` or `npx wrangler@4 dev`, and check a live redirect with plain `curl -I`. On 2026-11-26 an agent's check with an Android user agent counted one fake `/go/ig` click.
9. **A new native call needs a Demo handler.** The Site's `/openjot/demo/` build runs this app with a synthetic in-memory backend (`src/lib/demo/`, [ADR 0007](docs/adr/0007-the-demo-build-runs-the-app-on-synthetic-data.md)). Every command added to `src/lib/api.ts` gets a case in `src/lib/demo/commands.ts` and an entry in `HANDLED_COMMANDS`; `tests/unit/demo.test.mjs` reads `api.ts` and fails when one is missing. A new `MooJotAndroid` method or `moojot:*` window event the app depends on gets a fake in `src/lib/demo/install.ts` under the same rule.

10. **Language.** The app follows `@trajectonomics/language`'s `chooseFromPreferences`: the saved choice, else the first supported device Language (`navigator.languages`, falling back to `navigator.language`), else `DEFAULT_LANGUAGE` (Thai). A brand-new install paints and saves that answer before the welcome tour, even when the tour is skipped or closed at once. An existing install keeps the Language it showed before this rule, including one that never saved settings: `AppSettings::default().language` stays `"en"` and is not changed for the new client rule. The person's saved choice is never overwritten by detection on resume, replay or update. The Site's Demo passes its page Language as `?lang=` and keeps showing it.
