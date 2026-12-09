# iOS testing builds

Testing only. iOS is not shipped (see `apps/openjot/AGENTS.md`); Android remains the release target ([android.md](android.md)). A testing build proves the Rust engine and the SvelteKit frontend compile for iOS and lets a person open the app in a simulator. It is not signed for a device, TestFlight or the App Store, and it needs no Apple Developer account.

## Two ways to build

**CI (no Mac setup).** `.github/workflows/openjot-ios.yml` runs `tauri ios init` and a debug simulator build (`--target aarch64-sim`) on a macOS runner, uploads the `.app` as the `openjot-ios-simulator-app` artifact, and runs on pull requests that touch the app. Run it by hand from the Actions tab (`workflow_dispatch`). To try the artifact, unzip it on a Mac and install it into a booted simulator:

```bash
xcrun simctl install booted OpenJot.app
xcrun simctl launch booted app.moojot.android
```

**A Mac.** Install the full Xcode app from the App Store (the Command Line Tools alone cannot build for iOS), download the simulator runtime if Xcode asks (`xcodebuild -downloadPlatform iOS`), clone the repo, then use the setup script from the checkout root:

```bash
apps/openjot/scripts/ios-setup.sh          # report what is present or missing
apps/openjot/scripts/ios-setup.sh setup    # install Rust iOS targets and Bun if missing
apps/openjot/scripts/ios-setup.sh build    # bun install, brand build, tauri ios init, simulator build
```

The script picks the simulator target for the Mac's architecture (`aarch64-sim` on Apple Silicon, `x86_64` on Intel) and builds `--debug`: the release profile's LTO (`codegen-units = 1` in `src-tauri/Cargo.toml`) is slow and memory-hungry on a small machine. It prints the `.app` path and the Xcode project path (`src-tauri/gen/apple/…` in Tauri 2.12) when done.

## What a testing build does not have yet

Everything that talks to Android through the `MooJotAndroid` bridge (`src/lib/api.ts`) stays hidden or inert on iOS, because `hasAndroidBridge()` is false there: gallery slip scanning and photo picking, the home-screen widget, the daily reminder, recents hiding and status-bar/splash theming, and the Android Keystore copy of the sync keys. The app's own records, accounts, budgets, slip parsing from picked files, statements and sync engine are Rust and platform-neutral, so they are the part a testing build proves. The app lock is the exception worth noting: the biometric plugin already supports iOS (`capabilities/mobile.json`), but the settings UI gates it on `hasAndroidBridge()`, so it does not show on iOS yet.

## Before anything ships

Decide these first; a testing build deliberately does not:

- **Bundle identifier.** `tauri ios init` derives it from `tauri.conf.json`'s `identifier` (`app.moojot.android`), which is also the Android internal id and must not change. The planned iOS bundle id is `com.trajectonomics.openjot` (AGENTS.md rule 6). Set it in the generated Xcode project (`PRODUCT_BUNDLE_IDENTIFIER`) — or decide a Tauri-side split — before device builds, and never change it afterwards.
- **Signing.** A real device, TestFlight or App Store build needs an Apple Developer Program membership, a development team (`bundle.iOS.developmentTeam` in `tauri.conf.json`) and signing identities in the release environment, the way `openjot-release.yml` holds the Android keystore secrets.
- **Native bridges.** Swift equivalents for the `MooJotAndroid` surface the product needs on iOS (photo picker and Vision OCR for scans, WidgetKit, `UNUserNotifications`, Keychain for sync keys, share sheet), each following the Android feature's behaviour and the user-flows docs.
