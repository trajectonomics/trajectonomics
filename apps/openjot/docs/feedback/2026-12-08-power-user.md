# Feedback: a budgeting power user, 2026-12-08

A power user of budgeting apps used OpenJot on their own phone while the owner watched. This person is the customer OpenJot is built for. They then sent screenshots of four cases they hit, and 54 slip images. This page holds the findings and where each one went. It has no raw notes or personal details. The real slips stay outside the repository.

## What they hit

| Finding | Kind | Action |
|---|---|---|
| Some number fields show no thousands separator while typing | Missing polish | [#1482](https://github.com/trajectonomics/trajectonomics/issues/1482) |
| Wanted to add Dime! holdings and could not find where; Dime! is listed only as a bank | Can't find it | [#1483](https://github.com/trajectonomics/trajectonomics/issues/1483) |
| Did not know holdings could be added at all, although a guide explains it | Can't find it | [#1484](https://github.com/trajectonomics/trajectonomics/issues/1484), [#1485](https://github.com/trajectonomics/trajectonomics/issues/1485) |
| Did not understand "outside budget"; Home and Summary use two switches with opposite meanings | Can't find it | [#1490](https://github.com/trajectonomics/trajectonomics/issues/1490), [#1485](https://github.com/trajectonomics/trajectonomics/issues/1485) |
| A big purchase should not make one month spike | Missing feature | [#1492](https://github.com/trajectonomics/trajectonomics/issues/1492) (advanced, off by default) |
| Budgets by the year, and limits set ahead for coming months | Missing feature | [#1491](https://github.com/trajectonomics/trajectonomics/issues/1491), [#1493](https://github.com/trajectonomics/trajectonomics/issues/1493) |
| Krungthai and SCB transfers between their own accounts saved as spending | Slip bug | A separate slip-parser PR from the check below, then [#1486](https://github.com/trajectonomics/trajectonomics/issues/1486) |
| Wrong receiver names on some slips | Slip bug | The same slip-parser PR |
| A TrueMoney top-up saved as food spending; banner text used as a note; a payment saved as ฿0; a transaction code used as the payee | Slip bug | [#1487](https://github.com/trajectonomics/trajectonomics/issues/1487) (waiting for the phone's own masked text) |
| Almost every record shows a "Food & drinks?" guess, even a transfer to a person | Noise | [#1488](https://github.com/trajectonomics/trajectonomics/issues/1488) |
| When the app is sure of a category, it should set it; ask only when unsure | Missing feature | [#1489](https://github.com/trajectonomics/trajectonomics/issues/1489) |
| Pays mostly with TrueMoney at 7-Eleven, which makes no slip | Gap | [#1494](https://github.com/trajectonomics/trajectonomics/issues/1494) |
| Read bank notifications, as an option, to record income and double-check slips | Missing feature | [#1494](https://github.com/trajectonomics/trajectonomics/issues/1494), [#1479](https://github.com/trajectonomics/trajectonomics/issues/1479) (alerts sent through LINE) |
| Paying through TrueMoney with a linked card sends two alerts; it should be one spending on the card | Rule | [#1494](https://github.com/trajectonomics/trajectonomics/issues/1494) |
| Import bank and card statements | Missing feature | Card statements already import; bank statements: [#1480](https://github.com/trajectonomics/trajectonomics/issues/1480) |
| Do stock and crypto prices update by themselves? Only crypto does | Gap | [#1336](https://github.com/trajectonomics/trajectonomics/issues/1336) (choosing sources comes first) |
| Dime! order pages could record a buy | Idea | [#1495](https://github.com/trajectonomics/trajectonomics/issues/1495) |

Three patterns run through the table:

- **Features exist but are not found.** Holdings, outside budget and the guides were all there. The answer is a hint at the moment a feature matters (#1485) and guides a person can skim as pictures (#1484). A longer tutorial is not the answer.
- **Own-account transfers decide whether the totals can be trusted.** Most of the slip errors were the person's own money moving between their banks and being counted as spending.
- **Notifications cover what slips cannot.** A shop payment through a wallet makes no slip, so the opt-in notification reader is the only route that records it as it happens.

## Slip check: 54 images

A model read each image for its true values and wrote out its text. The QR codes were decoded, and that text was fed to `parse_slip_text`.

| Result | Slips |
|---|--:|
| Real slips | 32 |
| Not slips: Dime! order pages and screenshots of an expense app | 19 |
| Duplicates (both caught by the existing dedupe) | 3 |
| Amount, date and time correct | 32 of 32 |
| Own-account transfer read as spending, with no owner name set | 23 of 32 |
| Wrong receiver name | 5 of 32 |
| Non-slips that pass the import gate | 10 of 19 |

- **Own transfers.** Thai surname initials never matched, because the code measured the initial in bytes: a Thai letter is 3 bytes, so it never counted as one character. Slips that print the name in English on one side and Thai on the other need matching by account digits (#1486).
- **Receiver names.** On five slips, extra text ended up in the name: a label word ("ไปที่" or "เลขที่อ้างอิง"), the receiving bank's name, or a merchant's product name.
- **Non-slips.** Five screenshots of an expense-app list would each be saved as one very large spending, because the list total was taken as the amount. None of these screenshots has a QR or a date.
- **Limit of the check.** The slip text was written out by a model, not read by the phone's ML Kit. A slip that passes here can still fail on a phone, and one of the tester's own cases (a payment saved as ฿0) did fail there.
