---
status: accepted
---

# Wallet badges show each app's real icon

The owner decided on 2026-12-02 that a Wallet badge shows the bank or wallet app's real Google Play
icon, because recognising the app at a glance matters more than avoiding its trademark. Our drawn
marks stay as the fallback. This supersedes the icon choice in
[ADR 0010](0010-wallet-badges-are-our-own-drawings.md).

## Decision

- **The real icon comes first.** `src/lib/bankIcons.ts` lists the 20 bank ids and serves
  `/bank-icons/<id>.webp` when `USE_BANK_ICONS` is true. `WalletBadge.svelte` draws that image
  first, falls back to our own mark if it fails to load or the id is unknown, and keeps today's
  coloured square and label for cash and custom Wallets.
- **Every icon is masked the same way.** The image sits in an `overflow-hidden rounded-xl` box with
  a hairline `ring-1 ring-black/5`, so white icons do not vanish on a white card.
- **The source of each icon is recorded.** The files are 144×144 WebP in
  `apps/openjot/static/bank-icons/`, copied from each app's Play listing. The package, developer
  and listing URL of every icon are in `docs/design/bank-icons/manifest.json`, outside the app
  bundle.
- **The icons are trademarks, not AGPL code.** The root `THIRD_PARTY_NOTICES.md` and the generated
  OpenJot notices name each icon's owner and say the icons are used only to identify the person's
  own accounts.

## Risk and mitigation

A bank can file a trademark complaint with Google Play over its icon. `USE_BANK_ICONS` in
`src/lib/bankIcons.ts` is the single switch: setting it to `false` returns every badge to our drawn
marks in one change, with no asset deletion needed.

## Consequences

- `tests/unit/bank-icons.test.mjs` checks that every bank in `src-tauri/src/banks.rs` has its file
  in `static/bank-icons/` and still has a drawn mark as the fallback.
- A new bank app in `banks.rs` needs both an icon in `static/bank-icons/` and a mark in
  `walletMarks.ts` before the unit tests pass.
- The screenshot scenes that show Wallet badges change; their baselines are not regenerated here.
