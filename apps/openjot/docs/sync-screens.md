# The Sync screens

This page is the design of the last pull request of #1355 (PR 6): the Sync screens, the Android
`SyncKeystore`, and the two-emulator proof. It sits on top of the adapter
([sync-adapter.md](sync-adapter.md), PR 5b) and builds
[ADR 0024](adr/0024-the-sync-client-is-a-pure-core-a-sans-io-engine-and-a-thin-adapter.md)
decisions 4, 5, 7 and 8. Every choice is made here. Where this page and the code disagree, fix one of
them in the same pull request.

```text
Info ─► Sync ─┬─ off ───────► Turn on:  Server ─► Password ─► Recovery key ─► Check ─┐
              │               Add:      Server ─► Unlock ─────────────────────────────┤
              │                                                                      ▼
              └─ on ────────► Status: Up to date · Syncing · Held · Problem · Add again
```

## Release 1 leaves out

| Left out | Why |
|---|---|
| Platform sign-in and the hosted relay, and the account page's Sync card (auth ADR 0008) | #1478, blocked by #1407 and #956. The issue's "account page" line moves there. |
| The `live` socket and background sync | #1477. Runs happen only while the app is in front. |
| Change password, make a new recovery key, emergency kits, a printable or QR recovery sheet | The adapter has no command for them. |
| Restoring from relay history or from the daily copies | No command and no screen; the copies are kept for a later one. |
| Editing the server address or token | Turn off, then Add this phone. |
| A QR code that carries the address and token to the next phone | Needs a camera. Listed as an idea in `user-flows/settings.md`. |
| Sharing, summary spaces | Release 3 (root ADR 0002, decision 9). |
| Settings sync | `app_settings` is device-only (#1408). The status screen says so. |
| A What's new entry, a how-to guide, analytics events | The release process writes What's new. No sync event is tracked. |

## 0. What the screens need from the adapter

PR 6 starts from a `main` that has PR 5b. Compare the merged `adapter/commands.rs` and `src/lib/api.ts`
with this section first. Where the adapter already does what is written here, use it. Where it does
not, PR 6 changes the adapter to match.

### Wrappers in `src/lib/api.ts`

| Wrapper | Command | Resolves to |
|---|---|---|
| `syncStatus()` | `sync_status` | `SyncStatus` |
| `syncTurnOn(relayUrl, token, password)` | `sync_turn_on` | `{ recoveryKey, keystoreBlob }` |
| `syncAddPhone(relayUrl, token, secret)` where `secret` is `{ password }` or `{ recoveryKey }` | `sync_add_phone` | `{ keystoreBlob }` |
| `syncUnlock(keystoreBlob)` | `sync_unlock` | `SyncStatus` |
| `syncNow()` | `sync_now` | `SyncStatus` |
| `syncDecideHold(approve)` | `sync_decide_hold` | `SyncStatus` |
| `syncTurnOff()` | `sync_turn_off` | `SyncStatus` (`off`) |
| `syncCheckPassword(password)` **(new)** | `sync_check_password` | `{ length, score, ok }` |
| `syncGeneratePassphrase()` **(new)** | `sync_generate_passphrase` | a string of six words |

If a wrapper from PR 5b has another name, keep the merged name.

### `SyncStatus`

Serialised in camelCase (`#[serde(rename_all = "camelCase")]`):

```json
{ "state": "held", "problem": null, "reason": null,
  "held": [{ "author": "local", "count": 52, "deleted": 40 }],
  "waiting": 0, "quarantined": 0, "reviewFlags": 0,
  "lastRunAt": 1765238400000, "relayHost": "10.0.2.2", "notice": null, "warnings": [], "applied": 0 }
```

| Field | Meaning |
|---|---|
| `state` | `off`, `locked`, `idle`, `syncing`, `held`, `problem`, `deleted`, `needs-setup` |
| `ledgerSpace` | the ledger space's id, or `null`; the screens keep a deleted space's seen mark under this id |
| `problem` | the fixed code of the last run's problem, when the state is `problem`; else `null` |
| `reason` | `restored-copy`, with `needs-setup`; else `null` |
| `held` | one entry per author. `count` is every held change; `deleted` is how many of them set the record's `deleted` field to `true` (read from the engine state's `held_changes`) |
| `waiting` | changed records not yet accepted by the relay |
| `quarantined` | changes waiting because their clock is ahead |
| `reviewFlags` | rows flagged in `sync_review` |
| `lastRunAt` | milliseconds, or `null` |
| `relayHost` | the relay's host, without its scheme; `null` when there is none |
| `notice` | a fixed notice: `copy-failed` when today's safety copy failed; else `null` |
| `warnings` | the fixed codes of the last run's warnings, such as `too-large` (a record too big to send). A warning does not stop a run |
| `applied` | records this call wrote into the database; `0` from `sync_status` (new in PR 6a-2, #1509, with `held[].deleted`) |

### Other rules

- **A failed command rejects with one fixed code as a string.** The codes the screens know are in
  [section 8](#error-words). PR 6a-2 (#1509) adds the adapter's side of these:
  - `no-sync-account`: `sync_add_phone` finds no key bundle on the relay;
  - `keys-held`: `GET /v1/me` says `keys_held: true` (root ADR 0002, decision 11);
  - `password-wrong`: a resumed turn-on whose password does not open the account's keys (section 2);
  - `password-check-failed`: the blocking thread of `sync_check_password` failed (the password rule, below);
  - `random-length`: the OS random source gave too few bytes for the passphrase.
- **The relay address.** PR 6a-2 (#1509) also changes the adapter's `origin_of` to the rule in section 2,
  so `http://10.0.2.2:8787` (the emulator proof's address) is accepted. Before it, `origin_of` allows `http`
  only to loopback.
- **Every sync command is async** (`#[tauri::command(async)]` or `async fn`). A plain command runs
  on Android's main thread, and Argon2id or a relay call would freeze the app.
- **`sync_unlock` with `""`** means the keys could not be read. When a `sync_engine` row exists it
  answers `needs-setup` with `reason` `restored-copy`.

### The password rule (`sync/adapter/password.rs`)

zxcvbn runs **in Rust**: the rule is enforced where the keys are made, root ADR 0003 (decision 11)
already approves the crate, and the WebView gets no new dictionary bundle. If PR 5b already added a
check, keep its crate pin and add only what is missing.

- `Cargo.toml`: `zxcvbn = { version = "=3.1.2", default-features = false }` (MIT; the crate download
  is 437 KB, mostly word lists). Put the debug APK's size before and after in the PR.
- `check(password) -> { length, score, ok }`: normalise to NFC; `length` is the count of code points;
  `score` is `u8::from(zxcvbn::zxcvbn(&nfc, &[]).score())`, or `0` when `length > 1024`
  (zxcvbn 3.1.2 reads only the first 100 characters of its input, so a longer password is scored on
  that prefix); `ok = (12..=1024).contains(&length) && score == 4`. Never log the password or zxcvbn's
  warnings.
- `sync_turn_on` calls `check` first and rejects `password-weak` before any relay call.
- `sync_check_password` (the meter) runs the same `check` on a blocking thread. If that thread fails,
  it rejects with `password-check-failed`.
- The app never trims a password. The CLI doesn't either, so both derive the same key.

### The passphrase word list

- File: `src-tauri/src/sync/adapter/eff_large_wordlist.txt`, one word per line, bundled with
  `include_str!`. It is in Rust so the words and the random source never pass through JavaScript
  before they are chosen.
- Make it from `https://www.eff.org/files/2016/07/18/eff_large_wordlist.txt` with `cut -f2`. The
  result has 7,776 lines, 62,144 bytes, the first word `abacus`, the last `zoom`, and SHA-256
  `6d557f0693958fb5e650b68b5bee585eb82cf4da32965505c789e924743bc522`. The download's own SHA-256 is
  `addd35536511597a02fa0a9ff1e5284677b8883b83e986e43f15a3db996b903e`. If either differs, stop and
  report it.
- `generate()`: six times, draw 2 bytes from the adapter's OS random source as a `u16`; redraw while
  it is `>= 62208` (8 × 7776); take `value % 7776`. Join the words with **one space** (four words in
  the list contain `-`).
- Licence: CC BY 4.0 (EFF's copyright policy). Add a `## EFF large word list` section to the root
  `THIRD_PARTY_NOTICES.md` (source URL, "Electronic Frontier Foundation; word list by Joseph
  Bonneau", CC BY 4.0, the file's path, "the dice numbers are removed"), and one component for it in
  `tools/third-party-notices.mjs` with SPDX id `CC-BY-4.0`, so the next release's notices page shows it.

## 1. Where Sync lives

Info tab → group **You** → a new **Sync** row directly under Account (`SettingsView.svelte`, after
the Account button near line 716). It opens the sub-page `"sync"` (add it to `SettingsSubPage`; its
title is `syncTitle`). **2 taps from Home.** The row shows only when the Android bridge has
`syncLoadKeys` (the phone and the Demo), icon `repeat`.

Two more ways in appear only when they matter:

- a **dot** on the bottom navigation's Info button (`+page.svelte`, the button near line 4752) when
  the state is `held` or `needs-setup`, or `problem` with a `problem` other than `relay-unreachable`, or a
  recovery key is not yet confirmed, or the state is `deleted` and its one-time notice has not been seen yet
  (`syncDeleted.ts`). The button's accessible name then adds `syncRowAttention`;
- a **card on Home** for `held` and `needs-setup` (section 5). A hold nobody notices leaves two
  phones different, so a dot alone is not enough.

```text
Info (360px)                              Home, only when held
┌──────────────────────────────────────┐  ┌──────────────────────────────────────┐
│ YOU                                  │  │ ▓▓▓▓▓▓▓▓▓▓▓ month hero ▓▓▓▓▓▓▓▓▓▓▓▓ │
│ ┌──────────────────────────────────┐ │  │ ┌──────────────────────────────────┐ │
│ │ (☺) Account                    › │ │  │ │ (⟳) Sync is waiting for you  Open│ │
│ │     Nok                          │ │  │ └──────────────────────────────────┘ │
│ │ (⟳) Sync                     ● › │ │  │  [Summary] [Budget] [Debts]          │
│ │     Needs you                    │ │  │  12 Mar …                            │
│ │ (◐) Appearance & Theme         › │ │  │                                      │
│ └──────────────────────────────────┘ │  │   ⌂          ▭          ⓘ•           │
└──────────────────────────────────────┘  └──────────────────────────────────────┘
```

Row subtitle, first match wins: recovery key not confirmed `syncRowFinish` · `off` `syncRowOff` ·
`held` and `needs-setup` `syncRowAttention` · `problem`, `deleted` and `locked` `syncRowProblem` · `syncing`
`syncRowSyncing` · else `syncRowOn`.

### Components

| File | Holds |
|---|---|
| `src/lib/components/SyncView.svelte` | the sub-page: which screen shows, the status screen, the hold card, turn off |
| `src/lib/components/SyncSetup.svelte` | the steps `server`, `password`, `working`, `recovery`, `check`, `unlock` |
| `src/lib/components/SyncHomeCard.svelte` | the Home card |
| `src/lib/sync.ts` | pure: types, `parseSyncStatus`, `relayUrl`, recovery-key helpers, `syncErrorKey`, row state, the last-run label |
| `src/lib/syncController.ts` | the store and the actions (boot, turn on, add, confirm, decide, turn off) |
| `src/lib/syncRunner.ts` | the triggers' timers |
| `src/lib/syncWrites.ts` | which commands count as a local write |

The `.ts` files import no Svelte component, take their dependencies as arguments, import each other
with the `.ts` extension, and are added to `tests/unit/coverage-scope.test.mjs`.

`parseSyncStatus` fills a missing number with `0` and a missing array with `[]`. An unknown `state`
becomes `problem` with code `bad-status`.

**Back.** The steps live inside the sub-page, not in sheets. While `SyncSetup` shows a step, it
registers a Back claim (`$lib/backClaims`), so Android's Back follows the steps:

| Step | Back goes to |
|---|---|
| `server` | the screen the person came from (Off, or `needs-setup`) |
| `password`, `unlock` | `server`, fields kept |
| `check` | `recovery` |
| `working` | nowhere: the claim only registers itself again |
| `recovery` | no claim: Back leaves the sub-page, and the key is kept |

A claim is removed when it runs, so register it again on every step change. The header's arrow does
the same: `SettingsView`'s `closeSubPage` first calls `claimBack()` when `subPage === "sync"`, and
stops if it returned `true`. Until the controller has booted, the sub-page shows only the spinner.

## 2. Turn on Sync

### Off

```text
┌──────────────────────────────────────┐
│ ←  Sync                              │
│                                      │
│      ┌──┐        🔒        ┌──┐      │   two `smartphone` icons, a `lock`
│      │▯ │ ◄──────────────► │ ▯│      │   between them
│      └──┘                  └──┘      │
│  Keep the same records on your       │
│  phones. Only your phones can read   │
│  them.                               │
│  You need your own sync server.      │
│                                      │
│  ╔════════════════════════════════╗  │
│  ║         Turn on Sync           ║  │   primary
│  ╚════════════════════════════════╝  │
│  Already syncing another phone?      │
│  ┌────────────────────────────────┐  │
│  │        Add this phone          │  │
│  └────────────────────────────────┘  │
└──────────────────────────────────────┘
```

### Step 1: Server (shared with Add this phone)

```text
┌──────────────────────────────────────┐
│ ←  Sync                        ● ○ ○ │
│  Your server                         │
│  ┌────────────────────────────────┐  │
│  │ Server address                 │  │
│  │ https://sync.example.com       │  │
│  └────────────────────────────────┘  │
│  ┌────────────────────────────────┐  │
│  │ Server token                   │  │
│  │ ••••••••••••••••••••       (👁) │  │
│  └────────────────────────────────┘  │
│  (error line, rose, role="alert")    │
│  ╔════════════════════════════════╗  │
│  ║             Next               ║  │   disabled while a field is empty
│  ╚════════════════════════════════╝  │
└──────────────────────────────────────┘
```

- Address input: `type="url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false"`.
  Token input: `type="password"` with the eye (`eye`, `eye-off`), same last three attributes.
- `relayUrl(input)` in `sync.ts`: trim; add `https://` when there is no scheme; refuse a user name,
  password, query, fragment or a path other than `/` (`syncUrlInvalid`); drop a trailing `/`. The
  adapter's `origin_of` applies the same rule from PR 6a-2 (#1509), so an address the screen takes is
  never refused later. The screens send `relayUrl(x).url`, never the typed text.
- `https:` takes any host. `http:` is accepted only with an explicit port, and only to a loopback host
  (`127.0.0.1`, `localhost`, `[::1]`) or a private IPv4 literal (`10.0.0.0/8`, `172.16.0.0/12`,
  `192.168.0.0/16`). A name such as `nas.local` needs `https:`. Any other `http:` is
  `syncUrlNeedsHttps`. The records are encrypted either way; this keeps the token off the open
  internet (a reversible choice, #1355).
- The token is trimmed (the relay refuses spaces in it).
- The address (never the token) is saved in `localStorage` as `openjot_sync_relay` and prefilled, so
  a person who leaves to copy the token does not retype it.
- Next makes no request. A bad address or token shows after step 2.

### Step 2: Sync password

```text
 Typed                                      Generated ("Make one for me")
┌──────────────────────────────────────┐   ┌──────────────────────────────────────┐
│ ←  Sync                        ● ● ○ │   │ ←  Sync                        ● ● ○ │
│  Sync password                       │   │  Sync password                       │
│  Not your sign-in password. It       │   │  ┌────────────────────────────────┐  │
│  locks your records.                 │   │  │ lantern  copper  unveil        │  │
│  ┌────────────────────────────────┐  │   │  │ drizzle  mosaic  tadpole       │  │
│  │ ••••••••••••••            (👁)  │  │   │  └────────────────────────────────┘  │
│  └────────────────────────────────┘  │   │  Save these six words. You'll type   │
│  ▰▰▰▱  ✓ 12 characters or more       │   │  them on your other phone.           │
│        ○ Hard to guess               │   │  [ ⧉ Copy ]  [ ↺ Another ]           │
│  ┌────────────────────────────────┐  │   │                                      │
│  │ Type it again                  │  │   │  ╔════════════════════════════════╗  │
│  └────────────────────────────────┘  │   │  ║          Turn on Sync          ║  │
│  [ ✦ Make one for me ]               │   │  ╚════════════════════════════════╝  │
│  ╔════════════════════════════════╗  │   │  Type my own                         │
│  ║          Turn on Sync          ║  │   └──────────────────────────────────────┘
│  ╚════════════════════════════════╝  │
└──────────────────────────────────────┘
```

- Both inputs: `autocomplete="new-password" autocapitalize="off" autocorrect="off"
  spellcheck="false"`; one eye shows or hides both.
- The meter is four segments filled to `score`, and two ticks: `length >= 12` and `score == 4`.
  `syncCheckPassword` is called 300 ms after the last key; a late answer for older text is ignored.
- "Turn on Sync" is enabled when `ok` is true and the two fields are equal. Show
  `syncPasswordMismatch` once the second field is as long as the first and differs.
- A generated passphrase shows in clear text and needs no second typing.
- On submit the screen shows `working` (spinner `loader`, `syncWorking`) and Back does nothing.
  The password variables are cleared as soon as the call settles successfully.

### Step 3: Recovery key

The controller saves the blob **and the recovery key** in the Keystore before the key is drawn
(section 9). Until the person passes the check, no sync run starts, and reopening Sync, even after
Android killed the app, comes back to this screen. So "shown once" means "shown until confirmed".

```text
┌──────────────────────────────────────┐   ┌──────────────────────────────────────┐
│ ←  Sync                        ● ● ● │   │ ←  Sync                        ● ● ● │
│  Recovery key                        │   │  Check your key                      │
│  Forget your password and only this  │   │  ┌────────────────┐ ┌──────────────┐ │
│  key gets you in. Keep it outside    │   │  │ Group 3        │ │ Group 11     │ │
│  this phone.                         │   │  │ ____           │ │ ____         │ │
│  ┌────────────────────────────────┐  │   │  └────────────────┘ └──────────────┘ │
│  │  1 7K3M     2 9QXD     3 T4HB  │  │   │  That doesn't match. Look at your    │
│  │  4 2NWV     5 H8RC     6 M5PA  │  │   │  saved key.            (only if so)  │
│  │  7 0ZGE     8 Y6SF     9 B1KT  │  │   │                                      │
│  │ 10 C3VN    11 R7JQ    12 4DXM  │  │   │  ╔════════════════════════════════╗  │
│  │ 13 W9EH    14 G2AP             │  │   │  ║             Finish             ║  │
│  └────────────────────────────────┘  │   │  ╚════════════════════════════════╝  │
│  [ ⧉ Copy ]                          │   │  Show the key again                  │
│  ╔════════════════════════════════╗  │   └──────────────────────────────────────┘
│  ║          I saved it            ║  │
│  ╚════════════════════════════════╝  │
└──────────────────────────────────────┘
```

- The key is a three-column grid in the mono font, each group with its number. Copy writes the whole
  string, dashes included, with `navigator.clipboard.writeText`, then shows `syncCopied`.
- `syncRecoveryReplaces` shows under Copy, above "I saved it", on every recovery key step (section 8 has its words).
- `pickCheckGroups(random)`: `a = floor(random()*14)`, `b = floor(random()*13)`, `if (b >= a) b++`,
  returns `[a, b]` sorted. `Math.random` is enough (it picks what to ask, it protects nothing). The
  pair is picked once each time the check step opens.
- A group input holds 4 characters. `normaliseGroup` upper-cases and reads `O` as `0`, `I` and `L`
  as `1`. The first input takes focus; after its fourth character focus moves to the second.
- Finish checks both. Right: forget the stored recovery key, go to the status screen, run a sync.

### Failures of Turn on Sync

| Code | Screen | Words | Extra |
|---|---|---|---|
| `relay-unreachable` | server | `syncErrNoServer` | |
| `relay-unauthorized` | server | `syncErrToken` | |
| `relay-bad-reply` | server | `syncErrBadReply` | |
| `bad-generation` | server | `syncErrBadGeneration` | |
| `bad-cursor` | server | `syncErrBadCursor` | |
| `account-has-sync` | password | `syncErrHasSync` | button **Add this phone** → `unlock`, address and token kept |
| `password-weak` | password | `syncErrWeak` | |
| `password-wrong` | password | `syncErrPassword` | |
| `keys-held` | password | `syncErrKeysHeld` | the relay holds the keys back after a restore; a phone that already uses Sync puts them back |
| `store-failed` | password | `syncErrStore` | |
| `bad-relay-url` | server | `syncErrBadUrl` | |
| `keys-not-saved` (the controller's own) | off | `syncErrKeys` | |
| `keys-not-forgotten` (the controller's own) | recovery key | `syncErrForget` | the key stays on the check step and no run starts |
| `demo` | password | `syncErrDemo` | |
| anything else | password | `syncErrOther` + `syncErrCode` | |

`password-wrong` is new in this table. A turn-on that finds the account has keys but no space (an earlier
turn-on stopped between its two relay calls) resumes it, in PR 6a-2 (#1509): it opens those keys with the
typed password, makes a new recovery key (the first was never shown), puts bundle version + 1 and creates
the space. The recovery-key step then shows the new key as usual. When the password does not open the
keys, the turn-on stops on the password step with `password-wrong`.

## 3. Add this phone

Step 1 is the Server step. Step 2:

```text
┌──────────────────────────────────────┐
│ ←  Sync                          ● ● │
│  Unlock your records                 │
│  [ Sync password ] [ Recovery key ]  │   two tabs; password first
│  ┌────────────────────────────────┐  │
│  │ ••••••••••••••            (👁)  │  │   recovery: a 3-line textarea, mono
│  └────────────────────────────────┘  │
│  Records already on this phone join  │
│  the others.                         │
│  ╔════════════════════════════════╗  │
│  ║         Add this phone         ║  │
│  ╚════════════════════════════════╝  │
└──────────────────────────────────────┘
```

- Password input: `autocomplete="current-password"` and the same three attributes. No strength check.
- The recovery key is checked before it is sent: after removing spaces and `-` it has 56
  characters, else `syncRecoveryLength` with the count. Spelling and the check digits are Rust's job.
- On success the controller saves the blob, the status screen opens, and a sync runs (the first pull,
  which holds nothing back).

| Code | Screen | Words |
|---|---|---|
| `relay-unreachable`, `relay-unauthorized`, `relay-bad-reply`, `bad-generation`, `bad-cursor`, `bad-relay-url` | server | as for Turn on |
| `no-sync-account` | unlock | `syncErrNoSync` |
| `password-wrong` | unlock | `syncErrPassword` |
| `recovery-wrong` | unlock | `syncErrRecovery` |
| `keys-held` | unlock | `syncErrKeysHeld` |
| `space-missing`, `space-deleted` | unlock | `syncErrSpaceGone` |
| `keys-corrupt`, `bad-log`, `space-not-yours`, `unknown-epoch`, `envelope-not-for-account`, `bad-state` | unlock | `syncErrUntrusted` + `syncErrCode` |
| `store-failed` / `keys-not-saved` / `demo` | unlock | `syncErrStore` / `syncErrKeys` / `syncErrDemo` |
| anything else | unlock | `syncErrOther` + `syncErrCode` |

## 4. The status screen

One shape in the middle says the state; one line under it; one button.

```text
 idle                                       problem
┌──────────────────────────────────────┐   ┌──────────────────────────────────────┐
│ ←  Sync                              │   │ ←  Sync                              │
│               ╭─────╮                │   │               ╭─────╮                │
│               │  ✓  │                │   │               │  !  │                │
│               ╰─────╯                │   │               ╰─────╯                │
│             Up to date               │   │  Can't reach your server. Changes    │
│       Last synced 14:32 · 10.0.2.2   │   │  stay on this phone and sync later.  │
│                                      │   │       Last synced 14:32 · 10.0.2.2   │
│  ◔ 3 changes waiting to send         │   │                                      │
│  ╔════════════════════════════════╗  │   │  ╔════════════════════════════════╗  │
│  ║           Sync now             ║  │   │  ║           Sync now             ║  │
│  ╚════════════════════════════════╝  │   │  ╚════════════════════════════════╝  │
│  Settings stay on each phone.        │   │                                      │
│            Turn off Sync             │   │            Turn off Sync             │
└──────────────────────────────────────┘   └──────────────────────────────────────┘

 needs-setup                                turn off, confirm (replaces the link)
┌──────────────────────────────────────┐   ┌──────────────────────────────────────┐
│               ╭─────╮                │   │  Records stay on this phone and your │
│               │  ↺  │                │   │  server. Your other phones keep      │
│               ╰─────╯                │   │  syncing.                            │
│  This phone was restored from a      │   │  ┌────────────────────────────────┐  │
│  copy. Add it again. Your records    │   │  │     Turn off on this phone     │  │
│  are still here.                     │   │  └────────────────────────────────┘  │
│  ╔════════════════════════════════╗  │   │               Cancel                 │
│  ║         Add this phone         ║  │   └──────────────────────────────────────┘
│  ╚════════════════════════════════╝  │
└──────────────────────────────────────┘
```

| `state` | Shape (icon, colour) | Words | Button | Turn off link |
|---|---|---|---|---|
| `off` | the Off screen (section 2) | | | no |
| `locked` | `lock`, muted | `syncLocked` | `accountTryAgain` → boot again | yes |
| `idle` | `circle-check`, emerald | `syncUpToDate` | `syncNow` | yes |
| `syncing` | `loader` spinning, brand | `syncSyncing` | `syncNow`, disabled | no |
| `held` | the hold card (section 5) | | | yes |
| `deleted` | `info`, muted | `syncDeletedStopped` (below) | none: never `syncNow` | yes |
| `problem` | `info`, amber | by `problem`, below | `syncNow` | yes |
| `needs-setup` | `rotate-ccw`, amber | `syncRestored` | `syncAddPhone` → `server`, then `unlock` | no |

**Deleted:** the owner deleted this synced space and the engine accepted the owner's notice, so Sync has
stopped for it. The screen shows one calm line, `syncDeletedStopped`, whenever it is open, the last-run line,
and Turn off Sync — and no Sync now button, and no run starts in this state (`syncRunEnabled` excludes
`deleted`, so nothing runs on open, on coming to the front, after a write, or every 5 minutes). The person is
also told once, modelled on `copy-failed`: a one-time message, `syncDeletedNotice`, shown the first time the
Sync screen opens in this state (dismissable with its Hide button). Opening the screen or dismissing the
message marks it seen in localStorage (`openjot_sync_deleted_seen`, under the `ledgerSpace` id, or `1` when
the status carries none; `syncDeleted.ts`), and the Info dot then stops. The mark is cleared when the state
returns to `off`, `idle`, `held` or `needs-setup` (not on a transient `problem`), so a later deletion is
told again. The one-time notice reassures the person that their records are still on this phone; a `410`
that the log does not prove with the owner's notice stays `problem` with `space-deleted` (below).

While any call is in flight the controller shows `syncing`. It never calls `sync_status` during a
run, because the run holds the service's lock.

**Last run line:** `syncLastRun` with `HH:mm` when `lastRunAt` is today, else the day and month plus
`HH:mm` (`Intl.DateTimeFormat` with `languageTag(lang)`); `syncNeverRun` for `null`. Add
` · {relayHost}` when there is one.

**Extra lines**, each only when true, in `idle`, `held` and `problem`: `waiting` (`syncWaiting`),
`quarantined` (`syncQuarantined`), `reviewFlags` (`syncReview`), `notice` = `copy-failed` (`syncCopyFailed`).

**Problem words**

| `problem` | Words | Code line |
|---|---|---|
| `relay-unreachable` | `syncErrUnreachable` | no |
| `relay-unauthorized` | `syncErrTokenRun` | yes |
| `relay-bad-reply` | `syncErrBadReply` | yes |
| `bad-generation` | `syncErrBadGeneration` | yes |
| `bad-cursor` | `syncErrBadCursor` | yes |
| `space-missing`, `space-deleted` | `syncErrSpaceGone` | yes |
| `store-failed` | `syncErrStore` | yes |
| `pull-too-large` | `syncErrTooLarge` | yes |
| `devices-disagree` | `syncErrDisagree` | yes |
| anything else | `syncErrOther` | yes |

**Turn off:** the link, then the confirm block, then `syncTurnOff()`, then `syncClearKeys()`, then
the Off screen.

## 5. The held change

A hold means another phone on the account deleted or changed more than 20% of the records this phone
holds, or more than 500, in one sync (root ADR 0002, decision 4). In release 1 every author is the
person, so the screen never shows an author id: it adds the entries of `held` together. No record is
shown. `changed = count − deleted`.

```text
 The Sync screen when held                  after one tap on a choice
┌──────────────────────────────────────┐   ┌──────────────────────────────────────┐
│ ←  Sync                              │   │  │  Apply here too                │  │
│  Check before this phone changes     │   │  ╞════════════════════════════════╡  │
│  Another of your phones sent a big   │   │  │     Tap again to confirm       │  │
│  change.                             │   └──────────────────────────────────────┘
│        40              12            │   Each button has its own confirm; only
│     deleted          changed         │   one is armed at a time.
│  ╔════════════════════════════════╗  │
│  ║    Keep this phone's records   ║  │   primary: it destroys nothing here
│  ╚════════════════════════════════╝  │
│  Your other phones get them back.    │
│  ┌────────────────────────────────┐  │
│  │         Apply here too         │  │
│  └────────────────────────────────┘  │
│  This phone deletes and changes the  │
│  same records.                       │
│            Turn off Sync             │
└──────────────────────────────────────┘
```

- A zero count hides its column.
- First tap arms the button (its label becomes `syncHoldConfirm`); the second calls
  `syncDecideHold(false)` for Keep, `syncDecideHold(true)` for Apply. Tapping the other button
  moves the arm there.
- The result is a normal `SyncStatus`; `applied > 0` refreshes the app (section 6).

**Home card** (`SyncHomeCard.svelte`), above the quick actions (`+page.svelte`, the
"Quick actions" comment near line 3619), not inside the announcements carousel: icon `repeat`,
`syncHomeHeld` for `held` or `syncHomeRestored` for `needs-setup`, and a button `syncHomeOpen` that
sets `activeTab = "settings"` and `settingsSubPage = "sync"`. It has `data-sync-home-card`.

## 6. Triggers

### Boot

In `+page.svelte`, one new `$effect` runs once `appDataReady` is true and
`window.MooJotAndroid?.syncLoadKeys` exists. It calls `controller.boot()` and then `runner.visible()`.

`boot()`:

1. `status = syncStatus()`; `keys = loadSyncKeys()` (the bridge's JSON).
2. `status.state === "off"`: when `keys.state` is `ok` or `unreadable`, `syncClearKeys()`. Stop.
3. `locked` and `keys.state === "ok"`: `status = syncUnlock(keys.blob)`.
4. `locked` and `keys.state` is `none` or `unreadable`: `status = syncUnlock("")`.
5. `locked` and `keys.state === "error"`: stay `locked`. A passing Keystore fault must never drop
   the sync state.
6. `recoveryKey = keys.recoveryKey ?? null`, and `booted = true`.

A rejected call in `boot()` leaves the state `problem`, with that code as its `problem`, and `booted = true`.

### The runner (`syncRunner.ts`)

`createSyncRunner({ run, enabled, blocked, onResult, setTimeout, clearTimeout })`:

| Call | Does |
|---|---|
| `visible()` | `now()`, and arms a 300,000 ms timer that calls `now()` and re-arms |
| `hidden()` | clears both timers |
| `localWrite()` | restarts a 5,000 ms timer that calls `now()` |
| `now(manual = false)` | nothing unless `enabled()`; if a run is in flight, remember to run once more after it; if `blocked()` and not manual, try again in 5,000 ms; else `run()` and pass the result to `onResult` |

- `enabled()`: booted, no unconfirmed recovery key, and the state is `idle`, `syncing`, `held` or
  `problem`. `deleted` never runs, so "Sync now" is not offered in that state either.
- `blocked()`: `document.querySelector('[role="dialog"]') !== null`. Every sheet in the app is a
  dialog, so a pulled change never lands under an open form that would save old values over it.
- A rejected `run()` becomes `{ state: "problem", problem }`, with the rejected string as `problem`.
- After a result with `applied > 0`, call `refreshAll()` (`+page.svelte`, near line 2067). Wallet and
  Debts reload when their tab is next opened.

### The five triggers

| Trigger | Hook |
|---|---|
| App opens | the boot effect → `runner.visible()` |
| App resumes | the same effect listens to `visibilitychange`: visible → `visible()`, hidden → `hidden()` |
| 5 s after a local write | `window` event `openjot:local-write` → `localWrite()` |
| Every 5 min in front | the runner's timer |
| Sync now | `SyncView` → `runner.now(true)` |

**The local-write event** is raised in one place. In `api.ts`, import Tauri's `invoke` as
`tauriInvoke` and define a local `invoke<T>(command, args)` that awaits it and, on success, dispatches
`openjot:local-write` when `isLocalWrite(command)` and `window.dispatchEvent` exists. No component
changes, and `tests/unit/demo.test.mjs` still reads the command names.

`isLocalWrite` (`syncWrites.ts`) is true for every command **except**: names starting `get_`,
`list_`, `export_`, `suggest_` or `sync_`; and `donation_candidates`, `donation_image`,
`intake_receipts`, `intake_receipts_status`, `delete_intake_receipt`, `send_donation`,
`send_feedback`, `price_feed_instruments`, `reconcile_guess`, `search_records`,
`photo_paths_in_use`, `slip_feedback_prompt`, `slip_reread_preview`, `remember_scanned_media`,
`remember_scanned_months`. A new command syncs by default; an extra run costs one empty pull.

## 7. The other-phones banner

`AccountView.svelte` (the banner near line 163) gets two props, `syncOn` and `onOpenSync`.
`syncOn` is true when the state is `locked`, `idle`, `syncing`, `held`, `problem` or `deleted`. The button opens
the in-app Sync sub-page; the link to the platform's `#sync` card goes away until #1478.

| | EN | TH | Button |
|---|---|---|---|
| Sync off | Signed in on {n} phones. Records stay on each phone unless you set up Sync with your own server. | เข้าสู่ระบบอยู่บน {n} เครื่อง รายการจะอยู่แยกแต่ละเครื่อง จนกว่าคุณจะตั้งค่าซิงค์กับเซิร์ฟเวอร์ของคุณเอง | Set up Sync / ตั้งค่าซิงค์ |
| Sync on | Signed in on {n} phones. Sync is on here. Check each other phone too. | เข้าสู่ระบบอยู่บน {n} เครื่อง เครื่องนี้เปิดซิงค์แล้ว ตรวจเครื่องอื่นด้วย | Open Sync / เปิดหน้าซิงค์ |

Keys: `accountOtherPhones`, `accountOtherPhonesOne` (rewritten), `accountOtherPhonesSync`,
`accountOtherPhonesSyncOne` (new; the `One` forms say "1 phone" and are only for `countLabel`),
`accountSetUpSync`, `accountOpenSync`. Delete `accountAboutSync`.

## 8. All words (`src/lib/i18n.ts`)

Existing keys reused: `account…` above, `accountTryAgain`, `cancel`, `back`.

| Key | EN | TH |
|---|---|---|
| `syncTitle` | Sync | ซิงค์ |
| `syncRowOff` | Off | ปิดอยู่ |
| `syncRowOn` | On | เปิดอยู่ |
| `syncRowSyncing` | Syncing… | กำลังซิงค์… |
| `syncRowAttention` | Needs you | รอคุณตัดสินใจ |
| `syncRowProblem` | Not syncing | ยังซิงค์ไม่ได้ |
| `syncRowFinish` | Save your recovery key | เก็บกุญแจกู้คืนก่อน |
| `syncIntro` | Keep the same records on your phones. Only your phones can read them. | ให้ทุกเครื่องมีรายการชุดเดียวกัน และอ่านได้เฉพาะเครื่องของคุณ |
| `syncIntroServer` | You need your own sync server. | ต้องมีเซิร์ฟเวอร์ซิงค์ของคุณเอง |
| `syncTurnOn` | Turn on Sync | เปิดซิงค์ |
| `syncAddPhone` | Add this phone | เพิ่มเครื่องนี้ |
| `syncAddPhoneHint` | Already syncing another phone? | เปิดซิงค์ในอีกเครื่องแล้วใช่ไหม |
| `syncServerTitle` | Your server | เซิร์ฟเวอร์ของคุณ |
| `syncServerUrl` | Server address | ที่อยู่เซิร์ฟเวอร์ |
| `syncServerToken` | Server token | โทเคนของเซิร์ฟเวอร์ |
| `syncNext` | Next | ถัดไป |
| `syncStepOf` | Step {n} of {total} | ขั้นที่ {n} จาก {total} |
| `syncShow` | Show | แสดง |
| `syncHide` | Hide | ซ่อน |
| `syncUrlInvalid` | Check the server address. | ตรวจที่อยู่เซิร์ฟเวอร์อีกครั้ง |
| `syncUrlNeedsHttps` | A plain http address must be an IP address on your home network with a port, for example http://192.168.1.5:8787. Otherwise use https://. | http แบบธรรมดาต้องเป็นที่อยู่ IP ในเครือข่ายที่บ้านและมีพอร์ต เช่น http://192.168.1.5:8787 ไม่เช่นนั้นให้ใช้ https:// |
| `syncPasswordTitle` | Sync password | รหัสผ่านซิงค์ |
| `syncPasswordHint` | Not your sign-in password. It locks your records. | ไม่ใช่รหัสเข้าสู่ระบบ ใช้ล็อกรายการของคุณ |
| `syncPasswordRepeat` | Type it again | พิมพ์อีกครั้ง |
| `syncPasswordLength` | 12 characters or more | อย่างน้อย 12 ตัวอักษร |
| `syncPasswordStrength` | Hard to guess | เดายาก |
| `syncPasswordMismatch` | The two don't match. | สองช่องไม่ตรงกัน |
| `syncMakeOne` | Make one for me | สร้างให้ฉัน |
| `syncPassphraseNote` | Save these six words. You'll type them on your other phone. | เก็บคำทั้งหกนี้ไว้ ต้องพิมพ์ในอีกเครื่อง |
| `syncAnother` | Another | สุ่มใหม่ |
| `syncTypeMyOwn` | Type my own | พิมพ์เอง |
| `syncCopy` | Copy | คัดลอก |
| `syncCopied` | Copied | คัดลอกแล้ว |
| `syncWorking` | Setting up. This takes a few seconds. | กำลังตั้งค่า ใช้เวลาสักครู่ |
| `syncRecoveryTitle` | Recovery key | กุญแจกู้คืน |
| `syncRecoveryNote` | Forget your password and only this key gets you in. Keep it outside this phone. | ถ้าลืมรหัสผ่าน มีแค่กุญแจนี้ที่เปิดได้ เก็บไว้นอกเครื่องนี้ |
| `syncRecoveryReplaces` | If you set up Sync before, this key replaces the old one. | ถ้าเคยตั้งค่าซิงค์มาก่อน กุญแจนี้จะแทนที่กุญแจเดิม |
| `syncRecoverySaved` | I saved it | เก็บแล้ว |
| `syncCheckTitle` | Check your key | ตรวจกุญแจของคุณ |
| `syncCheckGroup` | Group {n} | กลุ่มที่ {n} |
| `syncCheckWrong` | That doesn't match. Look at your saved key. | ไม่ตรง ดูกุญแจที่คุณเก็บไว้ |
| `syncCheckShowAgain` | Show the key again | ดูกุญแจอีกครั้ง |
| `syncFinish` | Finish | เสร็จสิ้น |
| `syncUnlockTitle` | Unlock your records | ปลดล็อกรายการของคุณ |
| `syncAddNote` | Records already on this phone join the others. | รายการในเครื่องนี้จะรวมกับของเครื่องอื่น |
| `syncRecoveryLength` | A recovery key has 56 characters. This has {n}. | กุญแจกู้คืนมี 56 ตัว ที่พิมพ์มี {n} ตัว |
| `syncUpToDate` | Up to date | เป็นข้อมูลล่าสุด |
| `syncSyncing` | Syncing… | กำลังซิงค์… |
| `syncLastRun` | Last synced {time} | ซิงค์ล่าสุด {time} |
| `syncNeverRun` | Not synced yet | ยังไม่เคยซิงค์ |
| `syncNow` | Sync now | ซิงค์ตอนนี้ |
| `syncWaitingOne` | 1 change waiting to send | รอส่ง 1 การเปลี่ยนแปลง |
| `syncWaiting` | {n} changes waiting to send | รอส่ง {n} การเปลี่ยนแปลง |
| `syncQuarantinedOne` | 1 change waits because a phone's clock is ahead. | 1 การเปลี่ยนแปลงรออยู่ เพราะนาฬิกาของอีกเครื่องเดินเร็ว |
| `syncQuarantined` | {n} changes wait because a phone's clock is ahead. | {n} การเปลี่ยนแปลงรออยู่ เพราะนาฬิกาของอีกเครื่องเดินเร็ว |
| `syncReviewOne` | 1 item couldn't sync. It is still where it was made. | 1 รายการซิงค์ไม่ได้ ยังอยู่ในเครื่องที่สร้าง |
| `syncReview` | {n} items couldn't sync. They are still where they were made. | {n} รายการซิงค์ไม่ได้ ยังอยู่ในเครื่องที่สร้าง |
| `syncCopyFailed` | Today's safety copy failed. Free some space. | สำรองข้อมูลของวันนี้ไม่สำเร็จ ลองเพิ่มพื้นที่ว่าง |
| `syncDeletedStopped` | Sync has stopped: the owner deleted this synced space. | การซิงค์หยุดแล้ว: เจ้าของลบพื้นที่ซิงค์นี้ |
| `syncDeletedNotice` | Your records are still on this phone. | รายการของคุณยังอยู่ในเครื่องนี้ |
| `syncSettingsStay` | Settings stay on each phone. | การตั้งค่าแยกกันในแต่ละเครื่อง |
| `syncLocked` | Sync is locked | ซิงค์ถูกล็อกอยู่ |
| `syncRestored` | This phone was restored from a copy. Add it again. Your records are still here. | เครื่องนี้กู้คืนมาจากสำเนา ให้เพิ่มเครื่องอีกครั้ง รายการยังอยู่ครบ |
| `syncTurnOff` | Turn off Sync | ปิดซิงค์ |
| `syncTurnOffNote` | Records stay on this phone and your server. Your other phones keep syncing. | รายการยังอยู่ในเครื่องนี้และบนเซิร์ฟเวอร์ เครื่องอื่นยังซิงค์ต่อ |
| `syncTurnOffConfirm` | Turn off on this phone | ปิดในเครื่องนี้ |
| `syncHoldTitle` | Check before this phone changes | ตรวจก่อนที่เครื่องนี้จะเปลี่ยน |
| `syncHoldBody` | Another of your phones sent a big change. | อีกเครื่องของคุณส่งการเปลี่ยนแปลงจำนวนมากมา |
| `syncHoldDeleted` | deleted | ถูกลบ |
| `syncHoldChanged` | changed | ถูกแก้ |
| `syncHoldDeny` | Keep this phone's records | เก็บรายการของเครื่องนี้ไว้ |
| `syncHoldDenyNote` | Your other phones get them back. | เครื่องอื่นจะได้รายการเหล่านี้คืน |
| `syncHoldApprove` | Apply here too | ใช้กับเครื่องนี้ด้วย |
| `syncHoldApproveNote` | This phone deletes and changes the same records. | เครื่องนี้จะลบและแก้รายการเดียวกัน |
| `syncHoldConfirm` | Tap again to confirm | แตะอีกครั้งเพื่อยืนยัน |
| `syncHomeHeld` | Sync is waiting for you | ซิงค์รอคุณตัดสินใจ |
| `syncHomeRestored` | Sync stopped on this phone | ซิงค์หยุดทำงานในเครื่องนี้ |
| `syncHomeOpen` | Open | เปิด |

<a id="error-words"></a>

### Error words

| Key | EN | TH |
|---|---|---|
| `syncErrBadUrl` | That address doesn't work for Sync. Use https://, or http:// with a port on your home network. | ที่อยู่นี้ใช้กับซิงค์ไม่ได้ ใช้ https:// หรือ http:// พร้อมพอร์ตในเครือข่ายบ้าน |
| `syncErrForget` | Couldn't update the keys on this phone. Try again. | อัปเดตกุญแจในเครื่องนี้ไม่ได้ ลองใหม่ |
| `syncErrNoServer` | Can't reach your server. Check the address and your connection. | ติดต่อเซิร์ฟเวอร์ไม่ได้ ตรวจที่อยู่และอินเทอร์เน็ต |
| `syncErrUnreachable` | Can't reach your server. Changes stay on this phone and sync later. | ติดต่อเซิร์ฟเวอร์ไม่ได้ การเปลี่ยนแปลงยังอยู่ในเครื่องและจะซิงค์ภายหลัง |
| `syncErrToken` | Your server refused the token. | เซิร์ฟเวอร์ไม่รับโทเคนนี้ |
| `syncErrTokenRun` | Your server refused the token. Turn off Sync, then add this phone with the new one. | เซิร์ฟเวอร์ไม่รับโทเคนแล้ว ปิดซิงค์ แล้วเพิ่มเครื่องนี้ด้วยโทเคนใหม่ |
| `syncErrBadReply` | That server didn't answer like a sync server. | เซิร์ฟเวอร์นี้ตอบไม่เหมือนเซิร์ฟเวอร์ซิงค์ |
| `syncErrBadCursor` | That server answered with a cursor that does not match the changes it sent. Nothing was changed. | เซิร์ฟเวอร์ตอบด้วยเคอร์เซอร์ที่ไม่ตรงกับรายการที่ส่งมา ไม่มีการเปลี่ยนแปลงใด ๆ |
| `syncErrHasSync` | This server already has your Sync. Add this phone instead. | เซิร์ฟเวอร์นี้เปิดซิงค์ของคุณแล้ว ให้เพิ่มเครื่องนี้แทน |
| `syncErrNoSync` | Nothing to join yet. Turn on Sync on your first phone. | ยังไม่มีข้อมูลให้เข้าร่วม ให้เปิดซิงค์ในเครื่องแรกก่อน |
| `syncErrKeysHeld` | Your server was restored. Open Sync on a phone you already use, then try again. | เซิร์ฟเวอร์ถูกกู้คืน เปิดหน้าซิงค์ในเครื่องที่ใช้อยู่ก่อน แล้วลองใหม่ |
| `syncErrPassword` | Wrong sync password. Check spaces and capital letters. | รหัสผ่านซิงค์ไม่ถูก ตรวจช่องว่างและตัวพิมพ์ใหญ่ |
| `syncErrRecovery` | That key doesn't open your records. Check each group. | กุญแจนี้เปิดรายการของคุณไม่ได้ ตรวจทีละกลุ่ม |
| `syncErrWeak` | Make it longer or harder to guess. | ทำให้ยาวขึ้นหรือเดายากขึ้น |
| `syncErrKeys` | Couldn't keep the keys on this phone. Use Add this phone to try again. | เก็บกุญแจในเครื่องนี้ไม่ได้ ลองใหม่ด้วย "เพิ่มเครื่องนี้" |
| `syncErrUntrusted` | The server's data doesn't match your account. Nothing was changed. | ข้อมูลบนเซิร์ฟเวอร์ไม่ตรงกับบัญชีของคุณ ไม่มีอะไรถูกแก้ |
| `syncErrSpaceGone` | Your server no longer has your synced data. Your records are still on your phones. | เซิร์ฟเวอร์ไม่มีข้อมูลซิงค์ของคุณแล้ว รายการยังอยู่ในเครื่องของคุณ |
| `syncErrStore` | Couldn't save on this phone. Free some space, then try again. | บันทึกในเครื่องนี้ไม่ได้ เพิ่มพื้นที่ว่างแล้วลองใหม่ |
| `syncErrTooLarge` | Too many changes at once for this version. | มีการเปลี่ยนแปลงพร้อมกันมากเกินกว่าเวอร์ชันนี้รับได้ |
| `syncErrDisagree` | Your phones don't match. Send us feedback with the code below. | ข้อมูลในเครื่องของคุณไม่ตรงกัน ส่งความคิดเห็นพร้อมรหัสด้านล่าง |
| `syncErrDemo` | Sync isn't available in this demo. | เดโมนี้ยังใช้ซิงค์ไม่ได้ |
| `syncErrOther` | Sync stopped. Your records are safe on this phone. | ซิงค์หยุดทำงาน รายการในเครื่องนี้ยังปลอดภัย |
| `syncErrCode` | Code: {code} | รหัส: {code} |

### Privacy policy (`docs/privacy-policy.md` and `.th.md`)

The policy says the ledger stays on the phone, so it changes in the same PR. Set "Last updated" to
the PR's date. After the first sentence of "The short version", add the short sentence; after
"Optional Trajectonomics account", add the section; in "When information leaves the phone", add one
bullet or row, in the section's own form, that says the short sentence.

- EN short: `If you turn on Sync, your records also go, encrypted, to a sync server that you run.`
- TH short: `หากคุณเปิดซิงค์ รายการของคุณจะถูกส่งแบบเข้ารหัสไปยังเซิร์ฟเวอร์ซิงค์ที่คุณดูแลเองด้วย`
- EN section `## Optional Sync`: `Sync is off until you turn it on in Info → Sync. It keeps your phones' records the same through a sync server that you run. Records are encrypted on your phone before they are sent, and only your sync password or recovery key opens them, so the server cannot read them. The server can see an id for your Sync and one for each phone, which phone sent each item, how many items there are, their sizes, and when they change. Trajectonomics receives nothing. Your settings, your gallery and your slip and person photos stay on each phone.`
- TH section `## ซิงค์ (ไม่บังคับ)`: `ซิงค์ปิดอยู่จนกว่าคุณจะเปิดในข้อมูล → ซิงค์ ซิงค์ทำให้รายการในเครื่องของคุณตรงกันผ่านเซิร์ฟเวอร์ซิงค์ที่คุณดูแลเอง รายการถูกเข้ารหัสในเครื่องก่อนส่ง และเปิดได้ด้วยรหัสผ่านซิงค์หรือกุญแจกู้คืนของคุณเท่านั้น เซิร์ฟเวอร์จึงอ่านไม่ได้ แต่เห็นรหัสประจำซิงค์ของคุณและรหัสประจำแต่ละเครื่อง เห็นว่าเครื่องใดส่งข้อมูลแต่ละชิ้น เห็นจำนวนข้อมูล ขนาด และเวลาที่เปลี่ยน Trajectonomics ไม่ได้รับข้อมูลใด การตั้งค่า แกลเลอรี รูปสลิป และรูปบุคคลอยู่ในแต่ละเครื่องเท่านั้น`

## 9. Keys: `SyncKeystore` and the bridge

New file `src-tauri/gen/android/app/src/main/java/app/moojot/android/SyncKeystore.kt`, written like
`PlatformAuth`'s key code.

```kotlin
object SyncKeystore {
    private const val KEYSTORE = "AndroidKeyStore"
    private const val KEY_ALIAS = "openjot_sync"
    private const val PREFS = "openjot_sync"
    private const val KEY_BLOB = "blob"         // sealed keystore blob
    private const val KEY_RECOVERY = "recovery" // sealed recovery key, until confirmed

    fun save(context: Context, blob: String, recoveryKey: String): Boolean
    fun load(context: Context): String
    fun forgetRecovery(context: Context): Boolean
    fun clear(context: Context): Boolean
}
```

- **Key:** AES, `PURPOSE_ENCRYPT or PURPOSE_DECRYPT`, `BLOCK_MODE_GCM`,
  `ENCRYPTION_PADDING_NONE`, `setKeySize(256)`, non-exportable by being made in the Android
  Keystore, no user authentication (timers need it). Cipher `AES/GCM/NoPadding`, 128-bit tag, the
  IV from the cipher.
- **Stored value:** one string per secret, `base64(iv) + ":" + base64(ciphertext)`
  (`Base64.NO_WRAP`), so the two can't be swapped.
- **All four functions are `@Synchronized`.** Never log a value.
- `save`: make the key if missing; seal `blob`; open it again and compare; when `recoveryKey` is not
  empty do the same for it, else remove `KEY_RECOVERY`; write with `commit()`. If sealing fails,
  delete the alias and try once more. Return `commit()`'s result, or `false`.
- `load`, always one JSON object, never creating a key:

| Case | Result |
|---|---|
| no `blob` stored | `{"state":"none"}` |
| the alias is gone, the value is not `iv:cipher`, `AEADBadTagException`, or `KeyPermanentlyInvalidatedException` | `{"state":"unreadable"}` |
| any other `Throwable` | `{"state":"error"}` |
| opened | `{"state":"ok","blob":"…","recoveryKey":"…"}` (`recoveryKey` left out when none, or when only it fails to open) |

- `clear`: remove both values with `commit()` and delete the alias.

### Bridge methods (`MainActivity.kt`, inside `MooJotJsBridge`)

| JavaScript | Calls | Returns |
|---|---|---|
| `syncSaveKeys(blob: String, recoveryKey: String)` | `save` (`""` = no recovery key) | `Boolean` |
| `syncLoadKeys()` | `load` | the JSON string above |
| `syncForgetRecoveryKey()` | `forgetRecovery` | `Boolean` |
| `syncClearKeys()` | `clear` | `Boolean` |

Declare them as optional methods on `Window.MooJotAndroid` in `api.ts`. None throws into
JavaScript; a missing method, a throw or unparseable JSON is read as `{"state":"error"}` (load) or
`false`.

### The controller's actions (`syncController.ts`)

The store holds `{ booted, status, recoveryKey, busy }`.

- **Turn on:** `syncTurnOn` → `syncSaveKeys(keystoreBlob, recoveryKey)`. On `false`: `syncTurnOff()`
  and fail with `keys-not-saved`. Else keep `recoveryKey` and read `syncStatus()`.
- **Add:** `syncAddPhone` → `syncSaveKeys(keystoreBlob, "")`, the same failure rule →
  `syncStatus()` → `runner.now(true)`.
- **Confirm the recovery key:** `syncForgetRecoveryKey()` → drop it from the store →
  `runner.now(true)`.
- **Decide:** `syncDecideHold`.
- **Turn off:** `syncTurnOff()` → `syncClearKeys()` → state `off`.

### Demo (`src/lib/demo/install.ts` and `commands.ts`)

- Bridge fakes, in memory: `syncSaveKeys` keeps the two strings and returns `true`; `syncLoadKeys`
  returns `{"state":"none"}` until then; `syncForgetRecoveryKey` and `syncClearKeys` return `true`.
- Commands: PR 5b answers `sync_status` with `off` and the rest with the code `demo`. Add
  `sync_check_password` → `{ length, score: length >= 12 ? 4 : 1, ok: length >= 12 }` and
  `sync_generate_passphrase` → `"lantern copper unveil drizzle mosaic tadpole"`, both in
  `HANDLED_COMMANDS`.

## 10. User flows (`docs/user-flows/`)

Add to `settings.md`, citing the `file:line` of the finished code (rule 11), and raise the README's
count for `settings.md` from 42 to 50 with "Sync" in what it covers. No journey total moves. Add the
idea "A QR code that carries the server address and token to the next phone: 2 taps and 2 fields" to
`settings.md`'s ideas and the README's quick wins.

| # | Function | Steps | Taps min/typ | Fields | App switches | Cite |
|---|---|---|---|---|---|---|
| 43 | See Sync's state | Info → Sync | 2 / 2 | 0 | 0 | `SettingsView.svelte`, `SyncView.svelte` |
| 44 | Turn on Sync | Info → Sync → Turn on → address → token → Next → password → repeat → Turn on → I saved it → (type 2 groups) → Finish. With a generated passphrase, Make one for me replaces the two password taps and fields | 10 (generated) / 12 (typed, with Copy) | 4 / 6 | 0 / 2 (copying the token) | `SyncSetup.svelte` |
| 45 | Add this phone | Info → Sync → Add this phone → address → token → Next → password → Add this phone. Recovery key: +1 tab | 8 / 8 | 3 | 0 / 2 | `SyncSetup.svelte` |
| 46 | Sync now (it also runs by itself: 0 taps) | Info → Sync → Sync now | 3 / 3 | 0 | 0 | `SyncView.svelte`, `syncRunner.ts` |
| 47 | Decide a held change | Home card Open → a choice → confirm | 3 / 3 | 0 | 0 | `SyncHomeCard.svelte`, `SyncView.svelte` |
| 48 | Turn off Sync | Info → Sync → Turn off Sync → Turn off on this phone | 4 / 4 | 0 | 0 | `SyncView.svelte` |
| 49 | Add a restored phone again | Home card Open → Add this phone → address (often prefilled) → token → Next → password → Add this phone | 6 / 7 | 2 / 3 | 0 / 2 | `SyncView.svelte` |
| 50 | Set up Sync from the other-phones banner | Info → Account → Set up Sync | 3 / 3 | 0 | 0 | `AccountView.svelte` |

## 11. Tests and screenshots

### Unit tests (`tests/unit/`)

- `sync.test.mjs`: `parseSyncStatus` defaults and `bad-status`; a `relayUrl` table (no scheme,
  trailing slash, public `http`, `http://10.0.2.2:8787`, user info); the two check groups are
  distinct and sorted; `normaliseGroup`; every code in the tables above maps to its key.
- `sync-controller.test.mjs`: the six boot rules; the blob is saved before the recovery key is
  published; a failed save turns Sync off; confirm forgets the key.
- `sync-runner.test.mjs` with fake timers: 5 s debounce; 5 min repeat; one extra run when asked
  during a run; hidden clears; blocked retries; manual ignores blocked; disabled does nothing.
- `sync-writes.test.mjs`: `save_record` and `delete_record` count; `get_home_data` and `sync_now`
  do not.
- `demo-install.test.mjs`: the four bridge fakes.
- Rust (`cargo test --lib sync::adapter`): 11 characters, `password1234`, a generated passphrase and
  a 1,025-character string against `check`; the list has 7,776 distinct words; `generate` redraws a
  value of 62208 and returns six words of the list; `held[].deleted` counts only deletes.

### Screenshot fixture (`tests/screenshots/fixture.mjs`)

New option `sync`: `"off"` (default), `"idle"`, `"held"`, `"problem"`, `"restored"`, `"recovery"`.

- `handlers`: `sync_status`, `sync_now`, `sync_unlock`, `sync_decide_hold` return the option's
  status; `sync_turn_on` returns the fixed recovery key above and `keystoreBlob: "fixture"`;
  `sync_add_phone` returns `{ keystoreBlob: "fixture" }`; `sync_turn_off` returns the `off` status;
  `sync_check_password` and `sync_generate_passphrase` answer like the Demo.
- Statuses: `lastRunAt` is the fixed now minus two minutes, `relayHost` `"sync.example.com"`;
  `held` is `[{ author: "local", count: 52, deleted: 40 }]`; `problem` is `relay-unreachable` with
  `waiting: 3`; `restored` is `needs-setup` with `reason` `restored-copy`; `recovery` is `idle`.
- Bridge: `syncLoadKeys` returns `none` for `off`, else `ok` with `blob: "fixture"` (and
  `recoveryKey` for `recovery`); the other three return `true`.

### Scenes (`scenes.mjs`, all with `android: "granted"`)

| Scene | Fixture | Stops on |
|---|---|---|
| `sync-off`, `sync-off-thai` | off | the Off screen |
| `sync-server` | off | step 1 with the address filled |
| `sync-password` | off | a typed password, meter full |
| `sync-password-generated` | off | the six words |
| `sync-recovery-key`, `sync-recovery-key-dark` | recovery | the grid |
| `sync-recovery-check` | recovery | `Math.random = () => 0`, groups 1 and 2 |
| `sync-add-unlock` | off | step 2 of Add |
| `sync-idle`, `sync-idle-dark` | idle | Up to date |
| `sync-held`, `sync-held-thai` | held | the two counts |
| `sync-problem` | problem | unreachable |
| `sync-restored` | restored | Add this phone |
| `sync-turn-off` | idle | the confirm block |
| `home-sync-held` | held | the Home card |
| `settings-account-other-phones-sync` | idle, `platform: "signed-in-phones"` | Open Sync |

Update `settings-account-other-phones` and `-th` to wait for the new button. The other Android
scenes of the Info hub gain the Sync row: look at each changed baseline before committing it.
New `data-*` hooks all start `data-sync-` (rule 9's clash warning).

## 12. The two-emulator proof

Run by the lead on the linked machine, from the repository root of a scratch clone of the PR branch.
The memo, amounts and password are test data. Driving is by T3's device tools or `adb` with
coordinates from screenshots (the WebView has no accessibility tree).

### 12.1 Build and start

```bash
d=$(mktemp -d -p ~/.cache sync-proof.XXXXXX)          # clone the PR branch into $d/repo
cd "$d/repo" && bun install
bunx turbo run build --filter=@trajectonomics/relay --concurrency=2
(cd apps/openjot && systemd-run --user --scope -q -p MemoryMax=10G \
   bun run tauri android build --debug --apk --target x86_64)
APK=$(ls "$d"/repo/apps/openjot/src-tauri/gen/android/app/build/outputs/apk/universal/debug/*.apk)

export RELAY_DATA="$d/relay-data" RELAY_HOST=0.0.0.0 RELAY_PORT=8787
export RELAY_TOKEN="$(openssl rand -hex 32)"          # 64 characters
bun apps/relay/src/bun/cli.ts serve > "$d/relay.log" 2>&1 & RELAY_PID=$!
sleep 2
curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $RELAY_TOKEN" http://127.0.0.1:8787/v1/me   # 200

EMU=~/Android/Sdk/emulator/emulator
$EMU -avd Pixel_API_34 -read-only -no-snapshot -port 5554 &
$EMU -avd Pixel_API_34 -read-only -no-snapshot -port 5556 &
A=emulator-5554 B=emulator-5556 PKG=com.trajectonomics.openjot
for s in $A $B; do
  adb -s $s wait-for-device
  until [ "$(adb -s $s shell getprop sys.boot_completed | tr -d '\r')" = 1 ]; do sleep 2; done
  adb -s $s uninstall $PKG || true; adb -s $s install "$APK"
done
```

Each install must be fresh: a copied app data folder would give both phones one device id. The app
reaches the relay at `http://10.0.2.2:8787`.

### 12.2 The journey

"Sync both" means: Sync now on A, then B, then A. Take a screenshot at each **✔**.

1. **A:** skip the tour. Add **R1** (expense 7391.43, payee `SYNCPROOF-PAYEE`, note
   `SYNCPROOF-MEMO-7Q`), **R2** (120), **R3** (55).
2. **A:** Info → Sync → Turn on; address `http://10.0.2.2:8787`; token (`adb -s $A shell input text
   "$RELAY_TOKEN"`); password `Proof-lantern-8841-zebra`. Save the shown recovery key in
   `$d/recovery.txt`, pass the check (it picks two new groups each time it opens, so read their labels
   just before typing). ✔ Up to date.
3. **B:** skip the tour, add **R4** (40) before Sync. Info → Sync → Add this phone, same address,
   token and password. ✔ Up to date, and B's Home shows R1–R4.
4. Sync both. ✔ A's Home shows R4.
5. **Add, edit and delete on each:** on A add R5 (11), change R2 to 130, delete R3. On B add R6
   (22) and set R4's note to `edited on B`. Sync both. ✔ Both Homes list R1, R2 (130), R4
   (`edited on B`), R5, R6. Then delete R6 on A and R5 on B, and Sync both. ✔ Both list R1, R2, R4.
6. **One record, two fields:** `adb -s $B shell cmd connectivity airplane-mode enable`. On A change
   R1's note to `SYNCPROOF-MEMO-7Q plus`, Sync now. On B change R1's amount to 7391.44. ✔ B's Sync
   screen says it can't reach the server. `airplane-mode disable`, Sync both. ✔ Both show the new
   note **and** 7391.44.
7. **Offline for a while:** airplane mode on B for at least 10 minutes. On A add three records, edit
   one, delete one. On B add two. Re-enable, bring B to the front (do not tap Sync now; the resume
   trigger must do it), wait 15 s, then Sync both. ✔ Both show all of it.
8. **Keys survive a restart:** `adb -s $B shell am force-stop $PKG`, open the app, Info → Sync.
   ✔ Up to date without a password. `adb -s $B shell run-as $PKG cat shared_prefs/openjot_sync.xml`
   shows one `blob` entry of two base64 parts, no `recovery` entry and no `"ark"` text.

### 12.3 Both phones hold the same records

```bash
pull() { # serial, folder
  adb -s "$1" shell am force-stop $PKG; mkdir -p "$2"
  for f in $(adb -s "$1" shell run-as $PKG find . -name 'moojot.sqlite3*' | tr -d '\r'); do
    adb -s "$1" exec-out run-as $PKG cat "$f" > "$2/$(basename "$f")"
  done
}
pull $A "$d/a"; pull $B "$d/b"
cat > "$d/compare.py" <<'PY'
import sqlite3, sys
SKIP = {"accounts": {"uses_shared_album"}, "people": {"contact_key", "photo_path"},
        "debts": {"photo_path"}, "slips": {"media_store_id", "image_path"}}
TABLES = """accounts categories pockets tags records recurring_rules budgets payee_rules
 balance_anchors holdings holding_checks people debts debt_payments slips slip_corrections
 own_bank_accounts record_tags record_claims record_legs""".split()
a, b = (sqlite3.connect(p) for p in sys.argv[1:3])
bad = 0
for t in TABLES:
    cols = [r[1] for r in a.execute(f'PRAGMA table_info("{t}")') if r[1] not in SKIP.get(t, set())]
    q = "SELECT " + ",".join(f'"{c}"' for c in cols) + f' FROM "{t}"'
    x, y = ({repr(r) for r in db.execute(q)} for db in (a, b))
    print(f"{t}: A {len(x)} B {len(y)} differ {len(x ^ y)}")
    for r in sorted(x - y): print("  only A", r)
    for r in sorted(y - x): print("  only B", r)
    bad += len(x ^ y)
for name, db in (("A", a), ("B", b)):
    for t in ("sync_held_records", "sync_review"):
        print(name, t, db.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0])
print("SAME" if not bad else f"DIFFERENT ({bad})")
sys.exit(1 if bad else 0)
PY
python3 -I "$d/compare.py" "$d/a/moojot.sqlite3" "$d/b/moojot.sqlite3"
```

Pass: `SAME`, and every `sync_held_records` and `sync_review` count is `0`. A difference is a finding
to report with its column, never a column to add to `SKIP`.

### 12.4 The relay holds no plaintext

```bash
kill -TERM $RELAY_PID; wait $RELAY_PID
python3 -I -c 'import sqlite3,sys; print(sqlite3.connect(sys.argv[1]).execute("SELECT COUNT(*) FROM changes").fetchone()[0], "changes")' \
  "$RELAY_DATA/relay.sqlite"                                   # more than 0
count() { printf '%s -> ' "$1"; cat "$RELAY_DATA"/relay.sqlite* | grep -a -c -F -- "$2"; }
for needle in SYNCPROOF-MEMO-7Q SYNCPROOF-PAYEE 7391.43 7391.44 739143 739144 Proof-lantern-8841-zebra; do
  count "$needle" "$needle"
done
count '<recovery key>' "$(head -c 19 "$d/recovery.txt")"      # labels, so the output can be pasted
count '<token>' "$RELAY_TOKEN"                                  # every count is 0
cat "$d"/a/moojot.sqlite3* | grep -a -c -F SYNCPROOF-MEMO-7Q    # control: 1 or more
```

The file is `$RELAY_DATA/relay.sqlite` (with `-wal` and `-shm` if present). The control proves the
same grep finds the memo where it is in clear.

### 12.5 Optional: the hold on a real phone

Not in the issue's "Done when"; the adapter test and the `sync-held` scene cover it. To see it:
restart the relay, count `changes` (N), add more than N/5 records on A (the widget's Add intent,
`adb -s $A shell am start -n $PKG/app.moojot.android.MainActivity -a app.moojot.android.WIDGET_ADD`,
in a loop), Sync both, delete them all on A, Sync now on A then B. B shows the Home card; **Keep this
phone's records**, then Sync both: the records are back on A.

### 12.6 Clean up

`adb -s $A emu kill; adb -s $B emu kill; rm -rf "$d"`. Put in the PR's `## Verification`: the ✔
screenshots, the compare output, and the grep output (not the token or recovery key).

## 13. Build order

1. Rust additions (section 0) and their tests.
2. `SyncKeystore`, the bridge, `sync.ts`, `syncController.ts`, `syncRunner.ts`, `syncWrites.ts`, the
   `api.ts` hook, Demo fakes, unit tests.
3. Components, `+page.svelte` and `SettingsView` wiring, words, banner.
4. Fixture, scenes, user flows, privacy policy, notices.
5. The emulator proof.

`bun run check`, `bun run test:coverage`, `bun run test:screenshots` and `cargo test --lib` pass
before the proof.

## 14. The sharing screens

Sharing (#1357) is the household and summary spaces, their members, the join requests and the summaries other people share. It sits under the Sync status, on the same sub-page.

### Where it shows

- `SyncSharing.svelte` renders under the status section, in the status branch of `SyncView.svelte` only (idle, syncing and problem). The off, setup, locked, held and deleted screens do not change.
- It renders nothing until `hasSharing` (`syncSharing.ts`) is true: a household, an owned summary, a pending join, or a summary shared with this account. A phone with only its personal space keeps its status screen as it was, pixel for pixel, so the Sync scenes in `tests/screenshots` stay as they are.
- **Open decision (owner):** because of that gate, a phone with only the personal space has no entry point, so the first space cannot be created from the screens. The fix needs an entry point that the Sync scenes can absorb, or new baselines the owner approves. Nothing regenerated the baselines for this change.

### Who may do what (`syncSharing.ts`)

These follow the rules the log enforces (ADR 0004, `core/log_plan.rs`).

| Action | Owner | Admin | Writer or reader |
|---|---|---|---|
| Invite | admin, writer or reader | writer or reader | none |
| Remove | anyone but the owner | a writer or a reader | none |
| Change a role | admin, writer or reader; never the owner's own role | a writer or a reader; never an admin | none |
| Leave | no (hand over first) | yes | yes |
| Choose summaries | the owner of a summary space | no | no |
| Check join requests | yes, for a space it keeps | yes, for a space it keeps | no |

### Safety codes

- A safety code is five groups of eight digits (`core/bundle.rs`). The screens show it in groups of four, and compare the digits a person types with the requester's code (`codeMatches`). Admit stays disabled until they match. Accept needs all 40 digits. The code goes to the adapter in its own form (`canonicalCode`).

### Removing a member

- `sync_remove` with `dryRun: true` posts nothing. It lists the records the re-sign would vouch for, with the skipped and unreadable counts. The screen shows the count and the second tap runs the real remove. The dry run has no date window: the backend gives a count, not a range of days.

### Words and failures

- Every sharing word is a `share*` key in `i18n.ts`, in English and Thai. A failed sharing command reads through `sharingErrorWord`, which maps the fixed codes the adapter returns. A code the screens do not list reads as `shareErrOther`, with the code printed under it.

### Summary toggles are not shown yet

- `SpaceView` does not carry a space's summary types, so the screen cannot show the current choice, and a toggle that showed a guess could switch a summary off by mistake. `SyncMembers` takes the types as a `summaries` prop and shows a note until they are passed. The fix is a `summaries` field on `SpaceView`, read from the `sync.space` record, and on its TypeScript type. That change touches `src-tauri/`, so it is outside this one.

### Demo and fixture

- Sync is off in the Demo, so no sharing screen shows there. The Demo answers the reads with empty lists and the changes with the fixed code `demo`. The screenshot fixture does the same (`tests/screenshots/fixture.mjs`).

### Tests

- `tests/unit/sync-sharing.test.mjs` covers every role matrix, the grouping, the gate, the codes and the words in both languages. `syncSharing.ts` has 100% line coverage.
- `tests/unit/api.test.mjs` checks each of the 14 wrappers' command name and argument keys against `src-tauri/src/sync/adapter/share/commands.rs`.
- `tests/unit/demo.test.mjs` checks that the change commands reject with `demo` and that the reads are empty.
