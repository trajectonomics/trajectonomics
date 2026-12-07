# OpenJot user flows and tap counts

This folder lists every user-facing function in OpenJot, the number of taps each one costs, and the real-life journeys that move between OpenJot and other apps. It exists so the team can see where taps go and cut them. The app's [AGENTS.md](../../AGENTS.md) (rule 11) requires a change that affects a user flow to update this folder in the same pull request.

Counted from the code on `main` at b1c0b44e8 (2026-12-06), not on a phone. Each row cites the `file:line` that makes it happen. Rows that could not be confirmed from the code are marked `unverified`.

| File | What it covers | Functions |
|---|---|---|
| [home.md](home.md) | Home tab, month, search, rows, FAB and scan entry, guides, widget, reminder, lock | 56 |
| [records.md](records.md) | Add and edit expense, income, transfer and investment buy; slip scanning and review | 47 (2 are gaps: no duplicate, no photo) |
| [wallets.md](wallets.md) | Wallets, pockets, balance checks, holdings, net worth, and the monthly update session | 35 |
| [summary.md](summary.md) | Summary tab, category lists, budgets, categorizer rules | 50 |
| [debts.md](debts.md) | Owed and owing, paybacks, people | 33 |
| [settings.md](settings.md) | Welcome tour, Info and settings, account, backup and export, feedback, slip donation | 41 |
| [journeys.md](journeys.md) | Seven real-life journeys across apps (J1 to J7), step by step | 7 |

## How taps are counted

Every file uses the same rules, so the numbers compare across areas.

- **Start:** the app is open and unlocked, on Home, on the current month, with no sheet open, unless the row says otherwise.
- **Tap:** one discrete touch on a button, chip, row, tab, field focus, Save, confirm, or the numpad's confirm key. A back or close counts only when the task needs it.
- **Fields typed:** each keyboard field is one field. Digits on the in-app numpad are typing, not taps (journeys.md counts numpad keys as taps, and says so).
- **Gestures:** swipes, pulls, long-presses and drags, counted separately.
- **App switches:** in the area files, each time the person must leave OpenJot for another app (a bank, broker, gallery or browser) and come back. [journeys.md](journeys.md) and the journey table below count **each move between apps**, so one round trip is 2 there. Each one is a chance to lose the number or the half-typed sheet.
- **Min / typ:** the best case (every default is right) and the usual case (for example, the wallet must be changed).

## The picture: journeys today, and after the quick wins

```mermaid
xychart-beta
    title "Taps per journey: today (bars) and with the ideas below (line)"
    x-axis ["J1 PromptPay lunch typed", "J2 Five expenses", "J3 Monthly balances", "J4 First week", "J5 Dinner split", "J6 Card statement", "J7 Payday"]
    y-axis "Taps" 0 --> 50
    bar [9, 35, 43, 46, 28, 4, 36]
    line [7, 29, 14, 38, 18, 4, 28]
```

| Journey | Today: taps · fields · moves between apps | With the ideas (taps) | Ideas that do it |
|---|---|---|---|
| J1 Lunch paid by PromptPay, typed by hand | 9 · 0 · 1 | 7 | I1 remember the wallet. Most days the auto scan imports the e-slip with 0 taps after the launcher, unless the 10-minute cooldown blocks it (I9). |
| J2 Five expenses from memory, end of day | 35 · 0 · 0 | ~29 | I1, I12 save and add another. I8 saves 2 more per item only when the person types a payee, which costs 1 tap and 1 field. |
| J3 Monthly update: 3 banks, 1 card, 3 holdings | 43 · 3 · **14** (7 round trips) | ~19 with I11 alone; ~14 with I13 too; 12 moves | I11 balance session (with I2 and I3 inside it), I13 balance screenshot, I20 copied amount; I21 gives the card a slot |
| J4 Install, tour, wallets, first expense | 46 · 2 · 1 | ~38 | I16 wallets from scanned slips, I17 guides as cards |
| J5 Dinner split 4 ways, two PromptPay paybacks | 28 · 6 · 3 | ~18 | I6 split equally, I14 match a payback slip to the debt |
| J6 Credit card statement PDF | 4 · 1 · 1 | 4 | Already short through the share sheet |
| J7 Salary in, move to savings, buy a fund | 36 · 1 · 4 | ~28 | I1, I15 remember the transfer pair and pay-from |

The "with the ideas" numbers are estimates from the step lists in [journeys.md](journeys.md), not measurements. Unlike the area files, the journeys count each in-app numpad key as a tap, so J1's 9 includes two amount keys and is not directly comparable with [records.md](records.md) rows 1 to 3. The journeys leave the payee empty.

## Where the taps go

Ranked by taps lost per month for a typical person, not per action.

1. **Every new record starts on Cash with no category.** `defaultWallet.ts:7-11` and `RecordSheet.svelte:91` reset both on every new record. A person who pays by PromptPay or card spends 2 taps on the wallet and 2 on the category, 10 to 20 times a day. ([records.md](records.md) rows 1 to 3)
2. **The monthly wealth update is 43 taps and 7 round trips to other apps (14 moves).** Each balance costs: the card, Update balance, the amount, AC, check, then close. The old balance is prefilled and new digits append to it, so typing 13800 over 12450 gives 1245013800 until AC is tapped (`ReconcileSheet.svelte:66`). There is no way to step from one wallet to the next. ([wallets.md](wallets.md) rows 19 to 27 and the session table; [journeys.md](journeys.md) J3)
3. **Scanned slips cost 2 taps each to clear.** A slip counts as reviewed only after a full sheet Save (`db.rs:1602`). Accepting a category guess does not clear it (`db.rs:1157`). Twenty slips cost about 40 taps. ([records.md](records.md) rows 37 to 40)
4. **No fast way in from outside the app.** The widget opens Home only (`MooWidget.kt:99`), although `WIDGET_ADD` and `WIDGET_SCAN` are still handled (`MainActivity.kt:150-151`, `+page.svelte:1844`). The reminder notification also lands on Home, not on a new record (`DailyReminder.kt`). ([home.md](home.md) H50 to H54)
5. **A payback is entered twice.** A friend's PromptPay e-slip imports as ordinary income, and the debt is then marked paid by hand. Marking it from Debts as well writes a second money-in. ([debts.md](debts.md) rows 13, 32 and 33; [journeys.md](journeys.md) J5)
6. **Splitting 3 or more ways means typing each share.** The owed-back row has only All and Half (`RecordSheet.svelte:1278-1292`). ([journeys.md](journeys.md) J5)
7. **Changing a category from Summary takes 5 taps, against 2 on Home.** The category list has no quick picker, and Uncategorized has no bulk action. ([summary.md](summary.md) rows 15 and 34)
8. **Search needs an extra tap.** The search field is not focused when search opens (`SearchOverlay.svelte:47-54`). ([home.md](home.md) H21)
9. **Budgets can't be edited.** Changing a limit means delete and recreate (about 8 taps), and delete has no undo. The new-budget field starts filled with `5000`, not empty (`SummaryView.svelte:100`). ([summary.md](summary.md) rows 25, 28 and 29)
10. **Shortcuts sit behind other screens.** Categorizer rules are only in Settings. Statement import is under Info → Bank Slips. Language and theme are under Info → Appearance. ([summary.md](summary.md) rows 38 to 40; [settings.md](settings.md) rows 6, 7 and 30)

## Ideas to cut taps

The principle behind most of these: **make the return trip cheap.** A person leaves OpenJot to read a number in a bank or broker app. When they come back, OpenJot should already know why they left: the sheet is still open, the old value is selected, the copied amount is offered, and the next wallet is queued.

### Quick wins (small changes, low risk)

| # | Idea | Saves | Helps | Where |
|---|---|---|---|---|
| I1 | Start a new record on the last wallet used (or the payee's last wallet), not Cash | ~2 taps per non-cash record | J1, J2, J7 | `defaultWallet.ts`, `+page.svelte:4514` |
| I2 | Select the prefilled value so typing replaces it: balance check, holding value, budget limit. Drop the `5000` budget default for a placeholder | 1 tap per balance; prevents appended digits | J3 | `ReconcileSheet.svelte:66`, `HoldingSheet.svelte:309-330`, `SummaryView.svelte:100` |
| I3 | After saving a balance, go back to the wallet list, or show a "Next wallet" button | 1 tap per wallet | J3 | `WalletView.svelte:636-657` |
| I4 | Give the widget its add and scan buttons back, and add launcher shortcuts (long-press the icon → Add, Scan) using the same intents | 1 to 2 taps per entry from the home screen | J1, J2 | `MooWidget.kt:99`; the handlers already exist |
| I5 | Focus the search field when search opens | 1 tap per search | — | `SearchOverlay.svelte:47-54` |
| I6 | Add "Split equally" next to Half on the owed-back row | 3 fields and 3 taps on a 4-way split | J5 | `RecordSheet.svelte:1278-1292` |
| I7 | Payback sheet: add All and Half; start on the wallet this person last paid back into | 2 to 3 taps per payback | J5 | `PaybackSheet.svelte:46-55` |
| I9 | Auto scan on return when the person was away more than about a minute, instead of the 10-minute cooldown | 1 pull or 3 taps after paying in the bank app | J1 | `autoScan.ts:9` |
| I10 | Summary list rows get Home's quick category picker; budgets get inline edit and an undo on delete | 3 taps per category change; about 6 per budget edit | — | `CategoryRecordsView.svelte:172-182`, `SummaryView.svelte:956-963` |
| I20 | Offer a copied amount: while an amount or balance pad is open and the person comes back to the app with an amount copied, show "Use ฿13,800?"; one tap fills it, ignoring it changes nothing | All typing for that amount (about 5 keys per balance) | J3, J1, J7 | `Numpad.svelte:38-44` already parses a paste. **Owner decided (2026-12-07): yes, #1341.** Read the clipboard only while the pad is open, never on every resume: Android shows a "pasted from your clipboard" notice on each read. Whether Thai bank apps let a person copy the amount is `unverified` |

### Bigger changes (medium effort)

| # | Idea | Saves | Helps | Notes |
|---|---|---|---|---|
| I8 | Show the payee's category guess on the category bar while the person types | 2 taps when the rule matches, net ~1 after the payee field's own tap | J1, J2 | Not built: the sheet has no live guess today; `classify_local` (`categorizer.rs:444`) runs only on slip import and save. Needs a new command and a Demo handler (AGENTS.md rule 9). |
| I11 | **Balance update session.** One sheet on the Wallet tab walks every wallet and holding with the old value selected: type it or Paste, check, then the next one comes up | ~24 taps and 6 gestures a month (43 → ~19); ~14 with I13 | J3 | The biggest single win. Needs a batch reconcile in the engine (`wallet.rs:1530`). Pairs with I13. |
| I12 | **Save and add another.** Keep the sheet open with the same date and wallet after Save | ~1 to 3 taps per extra record | J2 | Also add "Duplicate" on a record for repeat spending (records.md row 29) |
| I13 | **Share a balance screenshot.** Share one screenshot from a bank or broker app; on-device OCR reads the balance and fills the check | All typing per wallet; removes the need to remember the number across the switch | J3 | OCR is already on the phone (`AksonLocalOcr.kt`). Today shared images go through the slip parser only. Also accept several images in one share (`ACTION_SEND_MULTIPLE`). |
| I14 | **Match a payback slip to the debt.** When an imported income matches one person's open debt, ask once on the scan banner: "Mark Ploy's ฿300 paid?" | 3 taps per payback; no double entry | J5 | Must be dismissible, so a salary is never marked as a payback |
| I15 | Remember the last transfer pair and the last pay-from wallet for each holding | ~2 to 4 taps per transfer or buy | J7 | `RecordSheet.svelte:1044-1092` |
| I16 | Create wallets from the banks the first scan found, each marked as needing a balance | ~2 taps per bank | J4 | Today the wallet list starts empty even though 20 banks are enabled in the database |
| I17 | Show first-visit guides as dismissible Home cards instead of full sheets | 1 tap per guide | J4 | `guides.ts:189-198` |
| I18 | Bulk review: "Accept all N guesses" on a day, and one "Mark all reviewed" after a scan | ~2 taps per slip | J1 | **Owner decided (2026-12-07): accepting a category guess marks the slip reviewed** (#1344), so a single accepted guess also clears it (records.md idea 11) |
| I19 | Keep a half-typed sheet as a draft, so Android closing the WebView during a long stay in the bank app does not lose it | Re-entry after a lost sheet | J3, J7 | `unverified` on a device; the code has nowhere to restore it from |
| I21 | **Credit card accounts.** A card is a liability wallet: its outstanding balance has a slot in the balance update, statement lines file on the card instead of the bank, and paying the bill is a transfer from the bank to the card | Makes J3's card round trip record something; J6 lands on the card | J3, J6 | **Owner decided (2026-12-07): yes, #1345**, which takes over item 1 of #1133. Card accounts are left out on purpose today (`wallet.rs:2788-2793` tests it), so it starts with an ADR: the liability model, statement lines, paying the bill, and moving existing statement records |

### Needs a product decision first

The owner decided the credit card account, the clipboard offer and what an accepted guess means on 2026-12-07 (#1350); they are now I21, I20 and I18.

- **Reading bank notifications.** A notification listener could pick up amounts from bank push notifications. It needs a special permission, Google Play treats it as sensitive, and a bad parse files the wrong amount. Not recommended now.
- **Opening the bank's app from its wallet.** Store each bank's and invest app's Android package id and add an Open button on the wallet sheet. It saves finding the icon but not the switch itself, and package ids can change.

## Making it easier beyond taps

- **Undo where a tap destroys something.** Budget delete, category delete, "Let it go" on a debt and archiving a person have no confirm and no undo. Records have a 4.5-second undo. Reuse it.
- **Restore a backup.** The app exports a JSON backup but cannot load one (`api.ts` has `exportBackupJson` only). A person who loses their phone holds a file the app cannot read.
- **Say how screenshots get in.** The auto scan never reads `Screenshots/` or `Camera/` (`MooJotScanner.kt:118-123`). The share sheet does, but the tour only mentions pull-to-scan and the + button.
- **Keep one route per payback.** "Mark all paid" on Debts after the slip has already imported counts the money twice. Either match automatically (I14) or warn when a matching income already exists.
- **Statement lines that need a category** are stored as `needs_review` but no screen lists them. KTC lines are filed on Krungthai, and then the Wallet tab and Home disagree about that account ([journeys.md](journeys.md) J6).
- **Wallet history.** A wallet's sheet has no list of its records. Today the only way is Home's account filter, which takes 3 taps and resets on restart (`+page.svelte:571`). A "Records" link on the wallet sheet that opens Home filtered would cover it.
- **The month picker** reaches back 12 months only and has no "this month" chip when the person is several months back ([home.md](home.md) H8 and H9).

## How this was made

Six Claude Haiku 5.5 subagents (on OpenCode, through the Anthropic platform) each read one area of the code and counted taps under the rules above. One Grok 4.7 subagent (on Grok Build) walked the seven journeys across apps. The lead session then checked their boldest claims against the code and corrected the area files where they were wrong. For example, three reports said a first scan needs a second Scan tap after the permission prompt. It does not: granting the permission re-runs the scan (`+page.svelte:2281-2286`). The widget's add action, which one report counted as reachable, is not: the current widget layout only opens Home. Corrections in the area files are marked "corrected on review".

## Keeping this current

The rule is in [AGENTS.md](../../AGENTS.md), rule 11. In short:

- A change that adds, removes or moves a user-facing function, or changes how many taps, fields, gestures or app switches it takes, updates its row in the area file in the same pull request. Use the counting rules above and cite `file:line`.
- When a change moves a journey's totals, update [journeys.md](journeys.md) and the table and chart on this page.
- When an idea ships, delete it from every ideas list: this README, the area file's "Ideas to cut taps", and the "Ideas" in [journeys.md](journeys.md). Then update the rows it changed. The area lists hold more detail than the README; when they disagree on a saving, the README's figure is the one to use.
- Line numbers drift. Fix a row's citation when you touch that row; a full recount is not needed for unrelated edits.
