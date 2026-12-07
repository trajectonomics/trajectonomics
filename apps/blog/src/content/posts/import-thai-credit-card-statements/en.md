---
title: Import Thai credit card PDF statements on Android, for free
description: OpenJot imports password-protected PDF statements from KBank, CardX (SCB), KTC, Krungsri, Bangkok Bank, ttb, UOB and AEON locally on your phone, without saving your password or duplicating re-imported lines.
type: guide
products: [openjot]
publishedOn: 2026-12-07
draft: false
cover:
  src: /blog/posts/import-thai-credit-card-statements/cover.webp
  alt: A dark illustration of a credit card with a padlock and a statement sheet of line items behind it, with the title "Credit Card PDF Import" and the kicker "GUIDE · OPENJOT" in the top sky.
  width: 1024
  height: 1024
---

Credit card spending never produces a bank transfer slip for each swipe—you only get a monthly PDF e-statement. [OpenJot](https://trajectonomics.com/openjot/) imports those PDF statements locally on your phone for free, with no account and no subscription.

## Which issuers it reads

The importer knows eight Thai card issuers ([`statement.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/statement.rs), `Issuer::ALL`):

- KBank credit card
- CardX (SCB)
- KTC
- Krungsri credit card
- Bangkok Bank credit card
- ttb credit card
- UOB credit card
- AEON

## Import the PDF

In the app, choose **Import card statement** and pick the PDF with Android's file picker. The picker gives OpenJot only that one file, so the app does not need access to your photos to read it ([privacy policy](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.md)).

## A password on the PDF

Many issuers lock the statement with a password. Enter it in the **Statement password** field. The field's own hint says it is used once to open this PDF and is not saved. The backend makes the same promise: the password is used for that one call and never written to the database, the logs or the import report ([`statement.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/statement.rs)). The PDF is decrypted on the phone, and a wrong password is reported back to you rather than guessed at.

## Deduplicated on re-import

Each imported line gets a fingerprint, so importing the same PDF statement a second time skips lines OpenJot already has instead of writing duplicates ([`statement.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/statement.rs)).

## Avoiding double-counting the bill payment

In **v1.10.0**, statement lines are filed on the issuer's bank account, so if you also import the bank slip that pays the monthly card bill, mark that payment slip as a transfer/non-spending so the bill is not counted on top of individual purchases.

In the **upcoming release after v1.10.0** (`main`), each issuer gets its own dedicated card wallet ([`cards.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/cards.rs), [ADR 0020](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md)): a bank slip paying that card is saved as a transfer to the card wallet and automatically absorbs the statement's payment line so the bill is never counted twice.

## Free, and on your phone

OpenJot's price is "Free, every feature; no ads" in the [comparison with MeowJot](/blog/compare/openjot-vs-meowjot/), which lists credit card statement import among MeowJot's Gold features. The statement is read on the phone, and the database stays there ([privacy policy](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.md)).

Related reading: [Auto-track Thai bank slips](/blog/guides/auto-track-thai-bank-slips/), [Budget from payday](/blog/guides/budget-from-payday/) and [Track wealth and spending](/blog/guides/track-assets-and-expenses/). For the app itself, see [OpenJot](/openjot/).
