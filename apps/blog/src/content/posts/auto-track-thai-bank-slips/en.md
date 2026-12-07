---
title: Auto-track Thai bank slips on Android, for free
description: OpenJot reads the slips from 20 Thai banking and e-wallet apps, from K PLUS to TrueMoney, and logs each expense for you. Here is which apps it knows, which albums it scans by default, and what, if anything, can leave your phone.
type: guide
products: [openjot]
publishedOn: 2026-12-07
draft: false
cover:
  src: /blog/posts/auto-track-thai-bank-slips/cover.webp
  alt: A dark illustration of a phone showing a list of slip transactions, with payment cards behind it, with the title "Auto-Track Thai Slips" and the kicker "GUIDE · OPENJOT" in the top sky.
  width: 1024
  height: 1024
---

Every time you pay with a Thai banking app, the app saves a slip to your phone. [OpenJot](https://trajectonomics.com/openjot/) reads those slips and writes the expense down, so you do not type it in. It is free and open source, and it needs no account.

## Which apps it reads

OpenJot knows 20 banking and e-wallet apps, listed in its registry with their Bank of Thailand codes and album names ([`banks.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/banks.rs)).

Banks (17): K PLUS (KBank), SCB, Krungthai NEXT, Bualuang mBanking (Bangkok Bank), ttb touch, MyMo (GSB), Krungsri (BAY), CIMB Thai, UOB, CLICX, Kept, DIME, KKP, GHB ALL, BAAC, TISCO and LH Bank.

E-wallets (3): TrueMoney Wallet, MAKE by KBank and Paotang.

Some apps share a Bank of Thailand code. K PLUS and MAKE both use one, for example. Those are told apart by the words each app prints on its slip, and an album name helps unless the album is shared with other apps. Only Krungthai NEXT and MyMo use shared albums ([`banks.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/banks.rs)).

## What it scans, and when

By default OpenJot reads only your banking apps' slip albums. It does not scan your camera photos, screenshots or downloads, and shared albums stay off until you turn them on ([privacy policy](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.md), [Play listing copy](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/release/play-listing.md)).

The first scan covers the last three months ([`firstScan.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/firstScan.ts)). After that, it scans when you open or return to the app, with at least ten minutes between automatic scans ([`autoScan.ts`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src/lib/autoScan.ts)). You can also tap Scan.

## How a slip becomes a record

1. **The QR code.** A slip carries a QR code. OpenJot decodes the Bank of Thailand Slip-Verify QR and the TrueMoney QR, and checks the code's CRC-16 ([`slip_parser.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/slip_parser.rs)).
2. **The text.** Amount, date, sender and receiver come from the English and Thai text. Thai slips use Buddhist-era years, and the parser reads them ([`slip_parser.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/slip_parser.rs)).
3. **The category.** OpenJot ships 279 built-in merchant rules in [`categorizer.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/categorizer.rs), so a 7-Eleven or a BTS top-up gets a category without help. When you fix a category once, OpenJot remembers your fix ([`categorizer.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/categorizer.rs)).
4. **Self-transfers.** When the sender and receiver match your own accounts or name, the slip is marked as a self-transfer, not as spending ([`slip_parser.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/slip_parser.rs), `detect_self_transfer`).

## What stays on the phone

Reading happens on the phone. The QR decoder, the English text read with Google ML Kit and the on-device Thai reader, AksonOCR-Lite, all run on the device, and the slip photo is not sent for those steps ([privacy policy, How information gets there](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.md#how-information-gets-there)).

Here is what can leave the phone during slip reading, and what else the [privacy policy](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.md) lists:

- **ML Kit metrics (always on when online).** ML Kit sends Google its own usage metrics, such as the device model. OpenJot cannot switch that off ([privacy policy](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.md#google-ml-kit-metrics)).
- **Cloud OCR (off unless you enter a key).** If you enter an AksonOCR API key and a slip still needs Thai text, that slip image is sent to AksonOCR. With no key set, the app never calls it ([privacy policy](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.md#optional-aksonocr-upload), [`commands.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/commands.rs)).
- **Other optional actions.** Anonymous usage stats (off by default), optional account sign-in, feedback or masked/blurred slip sharing you explicitly submit, and manual CSV/JSON exports are all covered in the [privacy policy](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.md).

## Credit card bill slips (upcoming after v1.10.0)

In the upcoming release after v1.10.0 (`main`), a slip that pays a credit card bill is saved as a transfer to that card once its card wallet is enabled and the receiver's name matches exactly one card issuer ([ADR 0020, section 7](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md)). That keeps the bill from being counted twice while the card's own purchases come in from its statement. See [Import Thai credit card statements](/blog/guides/import-thai-credit-card-statements/).

Related reading: [Budget from payday](/blog/guides/budget-from-payday/), [Track wealth and spending](/blog/guides/track-assets-and-expenses/) and [OpenJot vs MeowJot](/blog/compare/openjot-vs-meowjot/). For the app itself, see [OpenJot](/openjot/).
