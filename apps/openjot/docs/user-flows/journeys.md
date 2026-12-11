# OpenJot journey audit

Read-only, from `apps/openjot` on `main` at b1c0b44e8 (2026-12-06). Nothing was installed or run on a device. Bank, email, broker and Play Store screens are **unverified**. Every OpenJot claim has a `file:line`.

**Counting.** A tap is one touch on a button, row, chip, field, key on the in-app numpad, Save or confirm. Characters typed on the system keyboard are one **field**, plus the tap that focuses it. A swipe, pull or long-press is a **gesture**. An **app switch** is one move from one app to another (each ⇄). Leaving OpenJot and coming back is two switches.

**Worked examples used for the numbers.** Cash expenses are two numpad keys (under ฿100). A balance or a salary is five whole-baht keys, no satang. A dinner is ฿1,200. A buy is ฿5,000 plus a units field. Category is chosen. Payee and note are left empty. App lock is off (`app_lock_enabled: false` at `src-tauri/src/db.rs:273`). A new spending or income record starts on the wallet last saved for one (`src/lib/defaultWallet.ts:17-25`, `src/routes/+page.svelte:676-681`), and on Cash until one is saved (`defaultWallet.ts:9-17`; Cash is seeded enabled at `src-tauri/src/db.rs:766-768`).

Imported slips and statement lines are saved with no confirm step (`src/routes/+page.svelte:2021-2032`, `2346-2365`, `3021-3044`).

---

## J1. Lunch paid by PromptPay

The bank app saves an e-slip. That save, and every tap inside the bank app, is **unverified**. OpenJot then has five routes.

A scan reads bank-album folders whose names match the registry keywords (`src-tauri/src/banks.rs:83` for K PLUS, `src-tauri/gen/android/.../MooJotScanner.kt:38-39`, `126`). `Camera/` and `Screenshots/` are skipped even when shared albums are on (`MooJotScanner.kt:118-123`). A shared album still requires a BOT or TrueMoney slip QR before OCR (`MooJotScanner.kt:163`, `208`). An automatic scan runs on open and on return only when photo permission is already granted and the last successful scan was at least 10 minutes ago (`src/lib/autoScan.ts:8-9`, `38-41`; `src/routes/+page.svelte:1912-1925`, `2429-2431`).

### Auto gallery scan

1. Pay in the bank app. The e-slip lands in that bank's album (**unverified** that every bank uses a folder the keywords match).
2. ⇄ Open OpenJot.
3. The album scan imports the slip. No review sheet.

`Taps: 1 · Fields: 0 · Gestures: 0 · App switches: 1`

The 1 tap is the launcher. If they opened OpenJot less than 10 minutes ago, this route does nothing and they need a route below.

### Manual scan

1. ⇄ Open OpenJot (1 tap).
2. Pull down on Home until the ring passes 68px (`src/routes/+page.svelte:776`, `1203-1210`) — 1 gesture. Or tap the chevron (1) then Scan E-Slips (1) (`src/routes/+page.svelte:3998-4006`).
3. If this month is not in the scanned list, a sheet asks where to start and they tap a month (1) (`src/routes/+page.svelte:2100-2104`, `4353-4370`). After the first successful scan of the month, that sheet stays closed.

Pull, month already scanned: `Taps: 1 · Fields: 0 · Gestures: 1 · App switches: 1`

Chevron, month already scanned: `Taps: 3 · Fields: 0 · Gestures: 0 · App switches: 1`

### Share sheet

The share target exists for `image/*` (`AndroidManifest.xml:25-30`). A shared image is OCR'd with the slip-QR gate off (`MainActivity.kt:195-208`) and imported (`src/routes/+page.svelte:2304-2306`).

1. In the bank app or gallery, open the slip (**unverified** taps).
2. ⇄ Share (1) → tap OpenJot (1).
3. OpenJot imports it. No confirm.

`Taps: 2 · Fields: 0 · Gestures: 0 · App switches: 1`

### Widget

The widget has three targets (#1339). The picture opens the app with `ACTION_MAIN` (`MooWidget.kt:86`, `107`). Its Add and Scan buttons send `WIDGET_ADD` and `WIDGET_SCAN` (`MooWidget.kt:87-88`, `106-109`, `MainActivity.kt:148-158`, `src/routes/+page.svelte:1843-1915`).

1. ⇄ Tap the widget (1).
2. The same auto-scan rules as above. A scan that is not due still needs the pull or the chevron.

Due: `Taps: 1 · Fields: 0 · Gestures: 0 · App switches: 1`

Not due: add the manual-scan taps or the pull.

Or tap the widget's Scan button (1): the app opens and scans, with the Scan from sheet first if this month is not scanned yet (`src/routes/+page.svelte:2127-2130`). `Taps: 1 · Fields: 0 · Gestures: 0 · App switches: 1`, or `Taps: 2` for an unscanned month.

### Type it

1. ⇄ Open OpenJot (1).
2. Add record (1). The spending tab is already selected and the numpad is already open (`RecordSheet.svelte:101-104`, `166`).
3. Two amount keys.
4. Category row (1) and Food (1) (`RecordSheet.svelte:985-1022`).
5. Wallet row (1) and the bank (1), unless the bank was the last wallet saved on a record: the sheet then starts on it (`+page.svelte:676-681`, `defaultWallet.ts:20-28`). Without that, the sheet files the lunch under Cash.
6. Save (1). Save stays on screen while the pad is open (`RecordSheet.svelte:1637-1683`).

`Taps: 7 · Fields: 0 · Gestures: 0 · App switches: 1` when the bank was the last wallet saved; `Taps: 9` when it was not.

A payee is one more focus tap and one field (`RecordSheet.svelte:1554`).

The widget's Add button, or the launcher's Add shortcut (long-press the icon, #1339), opens the record sheet with the pad already open, so the open tap and the Add record tap become one. With the bank as the last wallet saved, the widget costs `Taps: 6 · Fields: 0 · Gestures: 0 · App switches: 1`, and `Taps: 8` when it was not; the shortcut is the same plus one long-press (`Gestures: 1`). The table above keeps the icon route at 7 (9 when the bank was not the last wallet saved).

---

## J2. Five expenses from memory

Already set up. Three cash, two from a bank wallet (a debit card has no card account; see J3). No other app.

1. Open OpenJot (1).
2. Cash item one: Add record (1), two amount keys, category (2), Save and add another (1, `RecordSheet.svelte:1880-1885`). Six taps. Cash items two and three: the same without Add record, so five taps each. The sheet keeps the date and the wallet (`RecordSheet.svelte:903-928`).
3. Bank item one: the wallet row and the bank (2, since the last wallet saved was Cash), two keys, category (2), Save and add another (1). Seven taps. Bank item two starts on the bank (`+page.svelte:676-681`): two keys, category (2), Save (1). Five taps.

`Taps: 29 · Fields: 0 · Gestures: 0 · App switches: 0`

If the first item starts from the widget's Add button (#1339), it replaces the open tap and the Add record tap: `Taps: 28 · Fields: 0 · Gestures: 0 · App switches: 1`.

A one-word payee on each adds 5 focus taps and 5 fields.

---

## J3. Monthly balances and investments

Wallets already exist, each with a balance. Three source apps for the money (KBank, SCB, TrueMoney) and three for the holdings (a Thai-fund app, a US-stock app, a gold app). `investApps.ts` names those apps and their asset classes (`src/lib/investApps.ts:20-78`). It stores no Android package id and nothing in the app launches them.

Each statement issuer's credit card is a wallet of its own, seeded disabled (`src-tauri/src/cards.rs:30`, `ALL_CARD_ISSUERS`). Its amount owed is checked like a bank's balance (ADR 0020 section 5), so the card has a slot, and the Demo's KTC card owes 9,850 ฿ at the start.

1. Wallet tab (1) (`+page.svelte:4493-4501`).
2. Update balances (1) (`WalletView.svelte:514-520`, the hero button). The balance session (`balanceSession.ts:48`) walks the card first, then each bank, then each holding, with the pad up on the old value and that value selected, so the first digit replaces it (`ReconcileSheet.svelte:116-130`, `amountInput.ts:62-78`).
3. Credit card (the first step): ⇄ open the card app, read the amount owed, ⇄ come back to the open step. Five digit keys, which are taps on the pad, then the check key (1) (`Numpad.svelte:253-261`). The save moves on, and the session never closes between steps.
4. For each of KBank, SCB, TrueMoney: ⇄ leave OpenJot, read the number, ⇄ come back to the open step. Five digit keys, then the check key (6). A difference is already classed as spending or income (`ReconcileSheet.svelte:231`, `defaultKind`), and the category can stay empty, so no extra tap. A transfer explanation into a wallet already confirmed in the session shrinks the spending that wallet's own step wrote (`wallet.rs:1657`, `shrink_counterpart_adjustments`), so nothing is booked twice.
5. For each holding: ⇄ the broker, read the value, ⇄ come back. Five digit keys, then the check key (6) (`SessionHoldingStep.svelte:118-138`). An equal value is a check that keeps the value deriving. Units are never asked in a session: a changed unit count is the Units changed? link, which opens the holding sheet and is not on this route.
6. The last save closes the session and shows a notice on the Wallet tab (`BalanceSession.svelte:77-87`, `finish`). Nothing was skipped, so there is no summary and no Done. No Back is spent anywhere, because the sheet stays up between steps.

`Taps: 44 · Fields: 0 · Gestures: 0 · App switches: 14`

The 44 is Wallet (1) + Update balances (1) + six taps for each of the seven items (card, three banks, three holdings: 42). Before the session the same route was `Taps: 45 · Fields: 3 · Gestures: 3 · App switches: 14`: each holding's value was a keyboard field, and each balance or holding needed its own card or row tap and its own sheet close. The 14 switches are the same: one per institution's app, the credit-card round trip included.

With the copied-amount chip (#1341, `Numpad.svelte:177-188`) filling every number, each step is the chip and the check key, two taps, so the route is `Taps: 16 · Fields: 0 · Gestures: 0 · App switches: 14` (Wallet 1, Update balances 1, seven items at 2). The chip needs each app to let the person copy its number and the pad to be open when the person returns (`records.md` row 10b, `wallets.md` row 19b). Whether a Thai bank app lets the person copy the balance is still **unverified**.

---

## J4. First week

Play Store taps are **unverified**. A new database enables all 20 banks and Cash (`db.rs:917-936`) and leaves the 59 investment apps disabled (`db.rs:1020-1035`). The Wallet tab lists an account only after a record, a balance, a pocket or a holding (`wallet.rs:878-902`). A fresh install shows an empty wallet list.

1. ⇄ Open the new app (1).
2. Eight-step tour (`Onboarding.svelte:84`): Next on welcome, private, scan, setup and habits (5); Not now on the stats step (1) (`Onboarding.svelte:873-878`); focus the name and type it (1 tap, 1 field); Allow photo access (1) (`Onboarding.svelte:824-829`); the system Allow (1); Let's go (1) (`Onboarding.svelte:855-862`). Theme and month-start can stay on their defaults.
3. With permission granted, Let's go scans the last 3 months (`src/lib/firstScan.ts:7`, `+page.svelte:1251-1256`). No extra tap.
4. Wallet tab. The first visit opens the wallet guide; Got it is 1 tap (`GuideSheet.svelte:174-178`, `src/lib/guides.ts:165`).
5. For KBank, SCB and TrueMoney: Add wallet (1) (`WalletView.svelte:600-606`), tap the bank (1), five digit keys on the already-open first-balance pad, check (1). Eight taps each. `chooseAvailable` opens that pad when the slot has never been checked (`WalletView.svelte:288-301`).
6. Add wallet again, search for a credit card (1 tap to focus, 1 field). The Credit cards group lists the matching cards (`WalletView.svelte:846-869`). Close (1).
7. Home (1), then one cash expense: Add record (1), two amount keys, category (2), Save (1).

`Taps: 46 · Fields: 2 · Gestures: 0 · App switches: 1`

The 46 is open (1) + tour including the system Allow (10) + Wallet tab (1) + guide (1) + three wallets (24) + the card search's open and close (2) + the first expense (7). The name and the search are the two fields.

---

## J5. Dinner with three friends, then two paybacks

The dinner was paid from a bank wallet. Friends are new. Each owes ฿300 of ฿1,200. The owed-back editor has All, Half and Split equally on each row (`RecordSheet.svelte:1486-1503`, `src/lib/debtSplit.ts:6-9`). Split equally gives every row the same share, so no amount is typed row by row.

1. ⇄ Open OpenJot after paying (1).
2. Add record (1), four amount keys, category (2), wallet row and bank (2; 0 when the bank was the last wallet saved, `+page.svelte:676-681`).
3. Someone pays this back (1) (`RecordSheet.svelte:1567`). That adds one row whose amount is the whole bill (`RecordSheet.svelte:586`, `603`).
4. For each friend: the add-person button (1) and type the name (1 field; blur saves it, `RecordSheet.svelte:1389`). Friends 2 and 3 also need Add another person (1 each) (`RecordSheet.svelte:1583-1590`). Then Split equally (1) on any row: each row takes ฿1,200 ÷ 4 = ฿300, and the payer keeps the rest (`RecordSheet.svelte:666-673`, `debtSplit.ts:6-9`).
5. Save (1).

Two later days, one friend each. An incoming PromptPay slip imports as ordinary income. Nothing in the slip path settles a debt (no debt handling under `src-tauri/src` slip import). The income sheet shows Paid back by once that friend has an open debt (`RecordSheet.svelte:1689-1711`).

6. Day two: ⇄ OpenJot (1). Tap the imported row (1), the friend's chip (1), Save (1).
7. Day three: the same (1 switch, 3 taps).

`Taps: 24 · Fields: 3 · Gestures: 0 · App switches: 3` (26 when the bank was not the last wallet saved; 28 before Split equally).

The 24 is the dinner (16, including the open, with the bank remembered) plus two payback days (4 each, including each open). The three fields are the names; the shares come from Split equally. Contacts can fill a name (`RecordSheet.svelte:1405-1415`); the contact picker's taps are **unverified**.

Mark all paid on Debts (`DebtsView.svelte:721-728`) writes a second money-in on top of a slip that already imported. The chip on the imported row is the path that keeps one record.

---

## J6. Credit-card statement

Share target for `application/pdf` exists (`AndroidManifest.xml:32-37`). Import parses on device, asks for a password when the PDF needs one, and does not keep the password (`src-tauri/src/statement.rs:3`, `421-427`; `+page.svelte:4414-4451`). Lines become records. There is no per-line review screen (`+page.svelte:3021-3044`). A duplicate of an existing slip is skipped (`statement.rs:595-602`). Each line moves the card it is filed on, and no bank (`wallet.rs:27-30`, ADR 0020 section 3).

Each issuer's statement is filed on its own card wallet: KBank, SCB, KTC, Krungsri, BBL, ttb, UOB and AEON. The import enables a card that receives lines (`statement.rs:60`, `:574`). KTC is no longer filed on Krungthai, and AEON is no longer filed on no account.

### Share the PDF

1. In mail or the bank app, share the PDF (1) ⇄ tap OpenJot (1). Finding the attachment is **unverified**.
2. Focus the password (1), type it (1 field), Confirm (1).

`Taps: 4 · Fields: 1 · Gestures: 0 · App switches: 1`

An unlocked PDF drops the focus tap, the field and Confirm: `Taps: 2 · Fields: 0 · Gestures: 0 · App switches: 1`.

### From Info

1. ⇄ Open OpenJot (1). Info tab (1), Bank Slips & Auto-Scan (1) (`SettingsView.svelte:768-770`), Import card statement (1) (`SettingsView.svelte:1216-1228`).
2. Pick the file (1). The picker UI is **unverified**.
3. Password focus, the field, Confirm, as above.

`Taps: 7 · Fields: 1 · Gestures: 0 · App switches: 1`

---

## J7. Salary in, then savings and a buy

Wallets and one holding already exist. The real transfer in the bank app and the real buy in the broker are **unverified** taps. A salary credit or a self-transfer can arrive as an e-slip. Self-transfer detection exists (`src-tauri/src/slip_parser.rs:1520`, `1830`). Whether this salary and this savings move produce album images is **unverified**, so the count is the hand path, which always works.

1. ⇄ Bank app, see the salary and send part to savings, ⇄ back.
2. Income: Add record (1), Income tab (1) (`RecordSheet.svelte:1021-1031`), five amount keys, category (2), wallet row and the salary bank (2), Save (1).
3. Transfer: Add record (1), Transfer tab (1), five amount keys, From (2), To (2), Save (1) (`RecordSheet.svelte:1243-1278`). From and To are skipped when the last transfer's pair still exists: the sheet starts on it (`src/lib/rememberedSlots.ts` `usableTransfer`, `RecordSheet.svelte:138-150`). That leaves 8 taps.
4. ⇄ Broker, buy, ⇄ back.
5. Invest: Add record (1), Invest tab (1), four amount keys, Pay from (2), open the holding picker and tap the holding (2), focus units (1) and type them (1 field), Save (1). Save stays disabled until the holding and the units are set (`RecordSheet.svelte:489-506`, `1894`). When the holding's last buy was paid from a wallet that still exists, tapping the holding sets Pay from, so its two taps go: 10 taps (`RecordSheet.svelte:144-149`, `1305`).

`Taps: 30 · Fields: 1 · Gestures: 0 · App switches: 4` (36 in the first month, before the transfer pair and the holding's pay-from are remembered)

The 36 is income (12) + transfer (12) + invest (12) in the first month, before any pair or pay-from is remembered. (Corrected on review from 37.) The income's wallet row is 2 taps unless the salary bank was the last wallet saved on a record, which makes it 0 (`+page.svelte:676-681`).

If both bank slips scan in and the savings slip is recognised as a self-transfer, the income and transfer sheets drop out and the remaining work is the buy: 12 taps, 1 field, and the same 4 switches.

---

## Where the app switches hurt

1. **J3 (14 switches).** Every number is read in another app and typed after the return. The reconcile field selects the old balance, so a typed number replaces it, and a holding's value field selects its text too. A mis-remembered digit is still easy to miss. Nothing brings them back to the bank or the broker: `investApps.ts` has names and colours only. The credit card now has a slot, so its round trip records the amount owed. An unsaved sheet lives in component state. There is no `onSaveInstanceState` in `MainActivity.kt` and no draft store for these sheets. A WebView process kill while the other app is open drops the number typed on the open step. The session itself comes back: when the app returns within 30 minutes of the last action, it reopens on the Wallet tab at the same step (`balanceSession.ts` `shouldReopen`; [wallets.md](wallets.md) row 41), so the saved steps survive and only that number is typed again. Past 30 minutes the hero offers Continue. That kill was not reproduced on a device (**unverified**).
2. **J7 (4 switches).** The bank visit and the broker visit are real, and the buy has no slip. Units have to be copied by eye. A salary slip and a self-transfer slip can remove the two OpenJot forms, and they cannot remove the broker visit.
3. **J5 (3 switches).** The dinner can be typed in one sitting. Each payback day is another arrival, and the imported income does not offer the friend until the row is opened. Recording the payback from Debts as well counts the money twice.
4. **J1 (1 switch).** The cheap path is real: a slip in the bank album, permission on, last scan at least 10 minutes ago, zero taps after the launcher. The same switch hurts when the picture is a screenshot (never scanned), the album name misses the keywords, or the cooldown has not elapsed. The share target is the reliable one-switch fallback.
5. **J6 (1 switch).** Share-to-OpenJot is the short path, password included. The import moves the card's amount owed by each line, so the statement's purchases count without typing them. A card's first amount owed still needs the J3 check.
6. **J4 (1 switch).** After Play, the rest is inside OpenJot. The length is taps, not switches.
7. **J2 (0 switches).** Five expenses are twenty-nine taps on one screen. Nothing is remembered across an app.

---

## Ideas


1. **Share a balance screenshot into the OCR they already have.** Slip OCR is on-device (`AksonLocalOcr.kt`, `MooJotScanner.kt`). It refuses screenshots and non-slip images. A share of one image, chosen by the person, that looks for a balance rather than a slip QR, would fill the reconcile field. Helps J3, and J1 when the bank saved a screenshot. Saves the five digit taps per item, and makes the credit-card round trip record something. Effort M. Privacy: low. The person sends one picture. This is the Play-safe shape. A standing read of `Screenshots/` is the one to avoid.

2. **Attach an imported credit to the open debt.** When a new income's amount matches one friend's outstanding, ask once, on the scan banner, instead of opening the row. Helps J5. Saves the row, the chip and Save: 3 taps per payback day, 6 taps across the two days. Effort M. Privacy: low. The match stays on the phone. The question has to be dismissible so a salary is not marked as a payback.

3. **A quick-settings tile for Add.** `WIDGET_ADD` already opens a new record (`+page.svelte:1873-1915`), and the widget's Add button sends it (#1339). A tile with the same intent would give the same one-tap entry from the notification shade. There is no `TileService` in the manifest. Helps J2. Saves the launcher and the Add record tap: 2 taps per expense, 10 across five. Effort M. No privacy risk.

4. **Notification access for bank pushes.** A listener could read a balance or a slip total off a bank notification and offer it. Helps J1, J3 and J7, and could remove the open-the-bank half of a round trip when the notification already contains the number. Effort L. Risk: high. Notification access is a special permission, the text is financial, and Play treats it as sensitive. A bad parse files the wrong amount. Ship it off by default, with the notification text shown before anything is saved, or leave it.

5. **Open this wallet's app.** Store a package id next to each `investApps.ts` entry and each bank, and add an Open button on the wallet sheet. Helps J3 and J7. Saves finding the icon, which is one tap outside OpenJot, and does not remove the switch. Effort S. No privacy risk. Package ids go stale when an app changes id.

---

## UX notes

- The first-run wallet list is empty while twenty banks sit enabled in the database. Add wallet is how KBank appears, even though the account row already exists. That is easy to read as "the app lost my banks."
- A new expense starts on Cash until a wallet has been saved for a record, then on the last one used. A PromptPay lunch typed by hand is filed as cash on the first record, and on another wallet's record after a switch, unless they change it.
- Category can be skipped. Five end-of-day expenses can all land uncategorised, and the summary then has nothing to show.
- Reconcile selects the old balance when the sheet opens, so typing 1, 3, 8, 0, 0 gives 13800. A + or − after it adds to the old value (12450 + 500). Any other key ends the selection.
- Holding value and units are text fields prefilled with the current number. They select their text on focus, so typing replaces it.
- Half of a three-friend bill is the wrong share. Split equally gives every row the same satang, and any remainder stays with the payer.
- A statement import finishes on a banner. Lines that still need a category are `needs_review` in the database (`statement.rs:626-644`) with no review queue on screen. Each line moves the card's amount owed (ADR 0020 section 3).
- Screenshot slips never enter the auto scan. The share target is the way in, and it is easy to miss because the tour only mentions pull-to-scan and the + button (`src/lib/i18n.ts:427-428`).
- The 10-minute cooldown means paying for lunch and coming straight back imports nothing until they pull.
- Debts → Mark all paid, after the slip has already imported, records the payback twice.
- Sheet state is memory only. A long stay in the bank app can destroy an half-typed balance. **Unverified** on a device. The code has nowhere to restore it from.
- The wallet guide on the first Wallet visit, and the debts guide on the first Debts visit, each take a Got it before the screen is usable (`src/lib/guides.ts:161-168`).
