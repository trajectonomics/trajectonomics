---
title: Import Thai credit card statements from a PDF, without counting the bill twice
description: OpenJot imports the PDF statement from KBank, CardX (SCB), KTC, Krungsri, Bangkok Bank, ttb, UOB or AEON, opens a password-protected file on your phone, and keeps the bill payment from counting twice. Here is how it works.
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

A credit card statement lists every purchase on the card, and your bank slip shows the payment that clears the bill. Put both into a budget by hand and the bill counts twice. [OpenJot](https://trajectonomics.com/openjot/) imports the PDF statement and makes sure it does not.

## Which issuers it reads

The importer knows eight card issuers, one card wallet for each ([`statement.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/statement.rs), `Issuer::ALL`; [`cards.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/cards.rs)):

- KBank credit card
- CardX (SCB)
- KTC
- Krungsri credit card
- Bangkok Bank credit card
- ttb credit card
- UOB credit card
- AEON

Each card wallet starts disabled. Importing a statement from that issuer turns its wallet on ([ADR 0020, section 6](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md)).

## Import the PDF

In the app, choose **Import card statement** and pick the PDF with Android's file picker. The picker gives OpenJot only that one file, so the app does not need access to your photos to read it ([privacy policy](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.md)).

## A password on the PDF

Many issuers lock the statement with a password. Enter it in the **Statement password** field. The field's own hint says it is used once to open this PDF and is not saved. The backend makes the same promise: the password is used for that one call and never written to the database, the logs or the import report ([`statement.rs`](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/src-tauri/src/statement.rs)). The PDF is decrypted on the phone, and a wrong password is reported back to you rather than guessed at.

## Every line lands on the card

Each purchase line is filed on that issuer's card wallet as spending. Each line gets a fingerprint, so importing the same statement again finds the lines it already has, and it does not write them twice ([ADR 0020, section 6](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md)).

## Why the bill is not counted twice

Your statement has two kinds of line. Purchases are spending. The payment line is the bill being paid, and it is already counted by the transfer from your bank.

OpenJot matches the two. A bank slip that pays the card is saved as a transfer to the card, once the card wallet is enabled and the receiver's name matches exactly one issuer ([ADR 0020, section 7](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md)). When the statement's payment line arrives, it is absorbed by that transfer instead of being written again ([ADR 0020, section 6](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md)). If the bank slip is not there yet, the payment is recorded as a placeholder, and the slip that pays it is matched to that placeholder rather than written again ([ADR 0020, section 7](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/adr/0020-a-credit-card-is-a-wallet-with-a-negative-balance.md)).

The result: purchases count once, as spending, and the bill payment moves money to the card rather than adding a second cost.

## Free, and on your phone

OpenJot's price is "Free, every feature; no ads" in the [comparison with MeowJot](/blog/compare/openjot-vs-meowjot/), which lists credit card statement import among MeowJot's Gold features. The statement is read on the phone, and the database stays there ([privacy policy](https://github.com/trajectonomics/trajectonomics/blob/main/apps/openjot/docs/privacy-policy.md)).

Related reading: [Auto-track Thai bank slips](/blog/guides/auto-track-thai-bank-slips/), [Budget from payday](/blog/guides/budget-from-payday/) and [Track wealth and spending](/blog/guides/track-assets-and-expenses/). For the app itself, see [OpenJot](/openjot/).
