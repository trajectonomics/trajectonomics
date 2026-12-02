---
status: superseded by 0011
---

# Wallet badges are our own drawings

> The icon choice below is superseded by
> [ADR 0011](0011-wallet-badges-show-the-real-app-icons.md): the real app icon is drawn first and
> these marks are its fallback. The drawing and test rules still apply.

The owner decided on 2026-12-01 that each bank or wallet app in OpenJot gets a badge people
recognise at a glance. A Wallet badge is drawn by us: the brand colour as its background, and
the name people actually use for the app in Slab Cut letterforms. It is a drawing of a name, not
a reproduction of a bank's logo.

## Decision

- **No real bank logo.** A trademark owner can have a Play listing taken down over its mark, so
  OpenJot does not ship one. The marks must never trace or imitate a bank's symbol either; the
  letters and the colour are ours.
- **One source of truth.** `src/lib/walletMarks.ts` holds a mark for every id in
  `src-tauri/src/banks.rs`, keyed by that id. `WalletBadge.svelte` draws a mark in place of the
  coloured square and short text label; cash and custom Wallets keep that fallback, because
  `walletBadge.ts` still supplies their label and text colour.
- **The drawing is checked like code.** `tests/unit/wallet-marks.test.mjs` reads the bank ids from
  the Rust registry and fails when one has no mark, when a mark is not a self-contained 48×48
  drawing, or when it carries a script, event handler, link or outside image.

## Consequences

- The design board is `apps/openjot/docs/design/wallet-marks/board.html`, with its rendered
  `board.png` and the source `marks.ts` it was drawn from.
- A new bank app added to `banks.rs` needs a mark in `walletMarks.ts` before the unit tests pass.
- The screenshot scenes that show Wallet badges change with the marks.
