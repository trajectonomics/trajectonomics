#!/bin/bash
# OpenJot iOS testing setup for a Mac: check prerequisites, install what is
# missing (Rust iOS targets, Bun), generate the iOS project and build a
# simulator app. Testing only: no signing, no device build, no upload, and
# nothing here ships (see docs/release/ios-testing.md). The Android app is
# unaffected: `tauri ios init` only adds src-tauri/gen/apple (or gen/ios).
#
# Usage, from a trajectonomics checkout:
#   apps/openjot/scripts/ios-setup.sh          # check only (default)
#   apps/openjot/scripts/ios-setup.sh setup    # check + install missing pieces
#   apps/openjot/scripts/ios-setup.sh build    # setup + tauri ios init + simulator build
#
# Requires the full Xcode app (not only the Command Line Tools): Tauri's iOS
# commands drive xcodebuild and the iOS simulator SDKs. Install Xcode from
# the App Store, then if the simulator runtime is missing:
#   xcodebuild -downloadPlatform iOS
set -u

stage="${1:-check}"
case "$stage" in
  check|setup|build) ;;
  *) echo "usage: ios-setup.sh [check|setup|build]" >&2; exit 2 ;;
esac

missing=0
note() { printf '%s\n' "$*"; }
ok() { printf 'ok      %s\n' "$*"; }
bad() { printf 'MISSING %s\n' "$*"; missing=1; }

host_arch="$(uname -m)"
note "== OpenJot iOS testing setup ($stage) on $(uname -s) $host_arch =="
sw_vers 2>/dev/null || note "(sw_vers not available)"

# --- Xcode -------------------------------------------------------------------
if [ -d /Applications/Xcode.app ]; then
  ok "Xcode app: /Applications/Xcode.app"
else
  bad "Xcode app. Install it from the App Store (the Command Line Tools alone are not enough for iOS builds), then run: sudo xcode-select -s /Applications/Xcode.app/Contents/Developer"
fi
if xcodebuild -version >/dev/null 2>&1; then
  ok "$(xcodebuild -version | head -1)"
else
  bad "xcodebuild. After installing Xcode run: sudo xcodebuild -license accept (accept the license Xcode asks for on first launch)"
fi
if xcrun simctl list devices available 2>/dev/null | grep -q "iPhone"; then
  ok "an iPhone simulator is available"
else
  bad "iOS simulator runtime. Download it with: xcodebuild -downloadPlatform iOS"
fi

# --- Rust ----------------------------------------------------------------------
if command -v rustc >/dev/null 2>&1; then
  ok "$(rustc --version)"
else
  bad "rustc/cargo"
fi
case "$host_arch" in
  arm64) sim_rust_target="aarch64-apple-ios-sim"; tauri_target="aarch64-sim" ;;
  x86_64) sim_rust_target="x86_64-apple-ios"; tauri_target="x86_64" ;;
  *) sim_rust_target=""; tauri_target="" ;;
esac
if [ -n "$sim_rust_target" ] && rustup target list --installed 2>/dev/null | grep -qx "$sim_rust_target"; then
  ok "Rust target $sim_rust_target"
else
  bad "Rust target $sim_rust_target (the setup stage adds it)"
fi

# --- Bun -----------------------------------------------------------------------
if command -v bun >/dev/null 2>&1; then
  ok "bun $(bun --version)"
else
  bad "bun"
fi

# --- Code signing (informational; simulator builds need none) ------------------
signing_count="$(security find-identity -v -p codesigning 2>/dev/null | grep -cE '^[[:space:]]*[0-9]+\)' || true)"
note "codesigning identities visible: $signing_count (not needed for simulator testing; needed later for a real device or TestFlight)"

if [ "$stage" = "check" ]; then
  if [ "$missing" -ne 0 ]; then
    note "Run the setup stage to install the missing pieces: $0 setup"
    exit 1
  fi
  note "All prerequisites present. Build with: $0 build"
  exit 0
fi

# --- Setup stage -----------------------------------------------------------------
if [ ! -d /Applications/Xcode.app ]; then
  note "Stopping: install the full Xcode app first (see MISSING lines above), then re-run."
  exit 1
fi
if ! command -v cargo >/dev/null 2>&1; then
  note "Installing Rust via rustup..."
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y || exit 1
  export PATH="$HOME/.cargo/bin:$PATH"
fi
if ! command -v bun >/dev/null 2>&1; then
  note "Installing Bun..."
  curl -fsSL https://bun.sh/install | bash || exit 1
  export PATH="$HOME/.bun/bin:$PATH"
fi
note "Adding Rust iOS targets..."
rustup target add aarch64-apple-ios aarch64-apple-ios-sim x86_64-apple-ios || exit 1
"$0" check || true

if [ "$stage" = "setup" ]; then
  note "Setup done. Build a simulator app with: $0 build"
  exit 0
fi

# --- Build stage -------------------------------------------------------------------
repo_root="$(cd "$(dirname "$0")/../../.." && pwd)"
if [ ! -d "$repo_root/apps/openjot/src-tauri" ]; then
  note "Stopping: $repo_root does not look like a trajectonomics checkout (apps/openjot/src-tauri missing)."
  exit 1
fi
cd "$repo_root" || exit 1
note "Installing workspace dependencies (bun install --frozen-lockfile)..."
bun install --frozen-lockfile || exit 1
note "Building @trajectonomics/brand (the app imports it)..."
(cd packages/brand && bun run build) || exit 1

cd "$repo_root/apps/openjot" || exit 1
if [ ! -d src-tauri/gen/apple ] && [ ! -d src-tauri/gen/ios ]; then
  note "Generating the iOS project (tauri ios init)..."
  bun run tauri ios init || exit 1
else
  note "iOS project already generated, skipping tauri ios init."
fi

note "Building the simulator app (--debug --target $tauri_target; debug avoids the release profile's LTO on small machines)..."
bun run tauri ios build --debug --target "$tauri_target" || exit 1

app_path="$(find src-tauri/gen -name '*.app' -maxdepth 7 2>/dev/null | head -1)"
project_path="$(find src-tauri/gen -name '*.xcworkspace' -o -name '*.xcodeproj' 2>/dev/null | head -1)"
note ""
note "Built: ${app_path:-<not found under src-tauri/gen; check the build output above>}"
bundle_id="$(grep '"identifier"' src-tauri/tauri.conf.json 2>/dev/null | head -1 | sed -E 's/.*"identifier"[[:space:]]*:[[:space:]]*"([^"]+)".*/\1/')"
if [ -n "${app_path:-}" ]; then
  note "Run it in the booted simulator:"
  note "  xcrun simctl install booted \"$app_path\""
  if [ -n "$bundle_id" ]; then
    note "  xcrun simctl launch booted $bundle_id"
  fi
fi
if [ -n "${project_path:-}" ]; then
  note "Or open the project in Xcode: open \"$project_path\""
fi
note "Note: Android-only features (gallery slip scan, home widget, daily reminder, photo pick) have no iOS bridge yet and stay hidden; see docs/release/ios-testing.md."
