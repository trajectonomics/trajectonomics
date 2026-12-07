# Wallets, balances and investments (net worth): user flows and tap counts

Scope: OpenJot Android app, `apps/openjot`, read-only audit on `main` at b1c0b44e8 (2026-12-06). Every count follows the brief's convention: start in the app, unlocked, on the Wallet tab with no sheet open, unless the row says otherwise. "Typ" is the realistic case (balance or value actually changed, a sheet must be changed). Numbers are from reading the code; nothing was run.

Abbreviations: **WV** = `src/lib/components/WalletView.svelte`, **WS** = `WalletSheet.svelte`, **RS** = `ReconcileSheet.svelte`, **HS** = `HoldingSheet.svelte`, **HP** = `HoldingPicker.svelte`, **RcdS** = `RecordSheet.svelte`, **NP** = `Numpad.svelte`, **TP** = `+page.svelte`. All paths are under `apps/openjot/src/lib/components/` unless shown.

## Wallets, balances and investments

| # | Function | Entry point | Steps (tap by tap) | Taps min/typ | Fields typed | Gestures | App switches | Source (file:line) |
|---|---|---|---|---|---|---|---|---|
| 1 | Open the Wallet tab | Bottom nav "Wallet" | Wallet → (list loads) | 1/1 | 0 | 0 | 0 | TP:4456-4464; WV:131-143 |
| 2 | See total assets and the cash / invested split | Wallet tab hero | read the hero (not tappable) | 0/0 | 0 | 0 | 0 | WV:98-109, 287-371 |
| 3 | See each wallet's balance, pockets and holding values | Wallet card | read the card (rows are inside the card's one button) | 0/0 | 0 | 0 | 0 | WV:391-476 |
| 4 | Open a wallet's sheet | Wallet card | tap card | 1/1 | 0 | 0 | 0 | WV:395-399 |
| 5 | View a wallet's records | none found in these components | the wallet sheet has no records list (WS:1-476). The workaround is Home's account filter (home.md H19): Home → wallet filter → tick → Apply | 3 (via Home) | 0 | 0 | 0 | WS:1-476 (unverified: Home not in scope) |
| 6 | Add a bank, e-wallet or card wallet (first balance) | Wallet tab FAB "Add wallet" | FAB → bank tile → (sheet opens with numpad) → type balance → check key | 3/3 | 1 (balance) | 0 | 0 | WV:523-538 (FAB primary 533-536); WV:568-578 (tile); WV:239-251 (bank branch); RS:66-67 (numpad open when no balance); NP:247-255 (check key) |
| 7 | Add a wallet from the empty list | Empty state "Add wallet" button | button → tile → type balance → check key | 4/4 | 1 | 0 | 0 | WV:382-388; WV:568-578; RS:66-67; NP:247-255 |
| 8 | Add a wallet by searching the list | Add-wallet sheet search | FAB → tap search → type → tile → type balance → check key | 4/4 | 2 (search, balance) | 0 | 0 | WV:554-561; WV:568-578; NP:247-255 |
| 9 | Bring back a hidden bank wallet | Add-wallet sheet tile (a hidden one stays in the list) | FAB → tile → (if balance known, RS opens with numpad hidden) → Save in footer | 3/5 | 0 / 1 | 0 | 0 | WV:237-251; RS:66-67, 818-836 |
| 10 | Add a new investment app (first holding) | FAB → invest tile | FAB → tile → name field → type name → units field → type units → value field → type value → Save | 6/7 | 3 | 0 | 0 | WV:523-538; WV:586-600 (invest section); WV:213-236 (enables, hides again until first holding); WV:630-644; HS:202-307 (form); HS:362-369 (Save); HS:130-176 (submit) |
| 11 | Add a holding to an existing investment app | Wallet card → footer primary "Add holding" | card → footer "Add holding" → name → units → value → Save | 6/7 | 3 | 0 | 0 | WS:420-428 (invest primary = onAddHolding); WV:623; HS:257-369 |
| 12 | Add a holding to a bank / e-wallet wallet | Wallet card → ⋮ menu → "Add holding" (hidden for cash and invest) | card → chevron (menu) → Add holding → name → units → value → Save | 7/8 | 3 | 0 | 0 | WS:370-383 (menu item, not for cash/invest); WS:429-433 (chevron toggles menu, expands sheet); HS:202-229 (class radios; `dime` defaults to stock) |
| 13 | Add a pocket (sub-wallet) | Wallet card → ⋮ menu → "Add pocket" | card → chevron → Add pocket → name field → type name → Save | 5/5 | 1 | 0 | 0 | WS:361-369; WS:98-106 (defaults to wallet colour and icon); WS:304-345; WS:108-127 (submit) |
| 14 | Set a pocket's icon and colour | Add-pocket form, or pocket Edit form | tap colour (1 of 8) and/or icon (1 of 24); untouched = wallet's colour and default icon | 0 extra / +2 | 0 | 0 | 0 | WS:324 (PocketStyleFields); PocketStyleFields:13-58 (8 colours, 24 icons from `styleChoices.ts`: CAT_COLORS, CAT_ICONS) |
| 15 | Rename or restyle a pocket | Wallet card → pocket row → pocket page → Edit | card → pocket row → Edit → name field → type → Save → close wallet sheet | 5/6 | 0 / 1 | 0 | 0 | WS:217-245 (pocket row); RS:732-743 (Edit); RS:758-803 (form); RS:728 (pocket page shown only for sub-wallets); WV:646-657 (close returns to the wallet sheet) |
| 16 | Remove a pocket | Wallet card → pocket row → pocket page → Remove | card → pocket row → Remove → confirm Remove → close wallet sheet | 5/5 | 0 | 0 | 0 | RS:744-755; RS:840-876 (confirm); RS:275-285 (balance moves to main if non-zero); WV:646-657 (onClose) |
| 17 | Remove a holding | Wallet card → holding row → Remove | card → holding row → Remove holding → confirm → close wallet sheet | 5/5 | 0 | 0 | 0 | HS:383-393; HS:397-435; WV:636-640 (returns to wallet sheet, does not close it) |
| 18 | Remove a wallet | Wallet card → ⋮ menu → Remove wallet | card → chevron → Remove wallet → confirm Remove | 4/4 | 0 | 0 | 0 | WS:409-417; WS:440-476; WS:135-149; WS:94 (blocked if scheduled records exist) |
| 19 | Update a bank or e-wallet main balance (balance changed) | Wallet card → footer "Update balance" | card → footer "Update balance" → amount field (opens numpad) → AC (clear prefilled amount) → type new balance → check key → close wallet sheet | 6/6 | 1 | 0 | 1 (to the bank app to read the balance) | WS:190-215 (main row) and WS:420-428 (footer primary = onUpdateBalance(null)); RS:454-457 (amount opens numpad); NP:213 (AC); NP:247-255 (check key); RS:409-424 (save, then onClose); WV:646-657 |
| 19b | Update a bank or e-wallet main balance with the copied amount (chip, #1341) | Wallet card → footer "Update balance" | card → footer "Update balance" → amount field (opens numpad) → copy the balance in the bank app and return → chip "Use ฿…?" (fills the whole amount; replaces AC and typing) → check key → close wallet sheet | 6/6 | 0 | 0 | 1 (to the bank app; the copy taps there are not counted; whether a Thai bank app lets the person copy the balance is still `unverified`) | `NP:171-182` (chip), `NP:111-164` (`$effect`: `visibilitychange` while the pad is mounted), `NP:77-81` (`useOffer`), `NP:247-255` (check key), `RS:454-457` (amount opens numpad), `RS:815-823` (pad and `onInput`); `clipboardOffer.ts` (`offerFromClipboard`) |
| 20 | Update a bank balance, same as the app (mark as checked) | Wallet card → footer "Update balance" | card → footer "Update balance" → footer Save ("mark as checked") → close wallet sheet | 4/4 | 0 | 0 | 1 | RS:220-226 (label), RS:818-836 (footer Save shows when numpad hidden), RS:823-827 (hint) |
| 21 | Update a pocket's balance | Wallet card → pocket row | card → pocket row → amount field → AC → type → check key → close wallet sheet | 6/6 | 1 | 0 | 1 | WS:217-245, WS:223-226; RS:454-457; NP:213; NP:247-255 |
| 22 | Update a pocket balance, same as the app | Wallet card → pocket row | card → pocket row → footer Save → close wallet sheet | 4/4 | 0 | 0 | 1 | RS:818-836 |
| 23 | Update an investment app's cash slot | Wallet card → footer "Update balance" (label "Cash" for invest accounts) | same as row 19 | 6/6 | 1 | 0 | 1 | WS:204 (cash label); WS:420-428 |
| 24 | Explain a difference as a payback (someone paid back a debt) | Update-balance sheet, paybacks card | tap card to open (closed by default) → tick the debt row → (optionally tick more) → check / Save | +2 / +3 | 0 | 0 | 0 | RS:117 (card starts closed), RS:502-516 (toggle), RS:524-533 (checkbox), RS:543-551 |
| 25 | Explain a difference as income or spending | Update-balance sheet, explain chips | none if the default chip is right (preselected from the sign); category is optional and folded | 0 extra / +2 (category) | 0 | 0 | 0 | RS:161-168 (default option from sign), RS:590-643 (chips), RS:645-686 (category row, folded), RS:201-208 (`canSave` does not need a category) |
| 26 | Explain a difference as a transfer (in or out) | Update-balance sheet, Transfer chip | Transfer chip → WalletPicker → choose wallet / pocket / Outside → Save | +3 | 0 | 0 | 0 | RS:609-616 and 638-641 (chip), RS:702-721 (WalletPicker, includeNone) |
| 27 | Update a holding's value (the "price" update) | Wallet card → holding row | card → holding row → value field → delete old value and type new → Save → close wallet sheet | 5/5 | 1 (new total) | 0 | 1 (to the broker app) | WS:251-299 (holding row); HS:309-330 (value field; the only price-like field); HS:362-369 (Save); HS:167 (unchanged value sends null); WV:636-640 |
| 28 | Change a holding's units, name or cost | Wallet card → holding row | card → holding row → field tap → type → Save → close wallet sheet | 5/5 | 1 | 0 | 0 | HS:290-307 (units), HS:264-288 (name), HS:332-356 (cost, optional) |
| 29 | Record a buy into a holding | Holding sheet → "Record a buy" | card → holding row → Record a buy → amount field (numpad opens) → type amount → units field → type units → Save | 6/6 | 2 | 0 | 0 (+1 if the amount comes from a broker confirmation) | HS:372-382 (button); WV:263-271 (`recordBuy`, pay-from = holding's bank, or Outside for invest apps with cash unused); WV:641; RcdS:67, 82, 112 (numpad hidden when opened from a holding); RcdS:1078-1100 (pay-from and holding pickers); RcdS:757 (`investReady` gate) |
| 30 | Pay from a different source in a buy | Record sheet, pay-from picker | tap pay-from → choose wallet / pocket / Outside | +2 | 0 | 0 | 0 | RcdS:1078-1092 (WalletPicker, includeNone, noneLabel Outside) |
| 31 | Choose the holding in the record sheet (new holding) | Record sheet, Buy row (HoldingPicker) | open picker → "+ New holding" → search wallet → class → (stock: market) → name → close picker | 4 to 6 extra | 1 (name) | 0 | 0 | HP:189-240 (toggle), HP:275-282 (new), HP:296-317 (wallet grid), HP:320-337 (classes), HP:339-357 (market), HP:359-381 (name) |
| 32 | Transfer or record from a wallet | Wallet sheet ⋮ menu → Transfer / Add record | card → chevron → Transfer (or Add record) (record opens with this account preselected) | 3/3 | 0 | 0 | 0 | WS:384-407; WS:389 and 401 (`accountId` preset) |
| 33 | Transfer or record from the Wallet tab | Wallet tab FAB chevron → Transfer / Add record | FAB chevron → Transfer (or Add record) | 2/2 | 0 | 0 | 0 | WV:485-523 (FAB menu); WV:494-507; WV:508-521; WV:499 and 513 (`accountId: "cash"`) |
| 34 | Dismiss a sheet without saving | Header X or sheet close | tap X | 1/1 | 0 | 0 | 0 | RS:437-444; WS:165-173 (ThumbSheet close) |
| 35 | Pick a suggested symbol for a holding name | Holding name field, suggestion row | type 1+ letters → tap suggestion (optional) | 1 extra | 0 | 0 | 0 | SymbolSuggest.svelte:79-87 (onValue), HS:264-288; instrumentSearch.ts:81-139 (own holdings first, then catalogue) |

### Monthly session: 4 bank wallets + 3 holdings (one slot each, one pass)

Start: the Wallet tab (row 1), then one pass through the list: rows 19 or 20 for each bank wallet and rows 27 for each holding (the row 27 min case is an unchanged value with Save, then close).

| Step set | Taps min | Taps typ | Fields typed typ | Gestures | App switches |
|---|---|---|---|---|---|
| Open Wallet tab | 1 | 1 | 0 | 0 | 0 |
| 4 bank wallets (rows 19 / 20) | 16 (row 20 each) | 24 (row 19 each) | 4 | 0 | 4 |
| 3 holdings (rows 27; min = unchanged value, Save then close) | 12 (4 each) | 15 (5 each) | 3 | 0 | 3 |
| **Total** | **29** | **40** | **7** | **0** | **7** |

Notes on the session: no batch entry point exists (each slot calls `api.reconcileBalance` once, RS:409, and each holding saves on its own, HS:163-169). The app switch count is one per institution, because the number is read in that institution's app. Paste (`NP:51-61` and `clampPastedAmount` in `src/lib/amountInput.ts:62-71`), or the copied-amount chip (row 19b), can replace the AC tap and the typing, but a copy in the bank app must come first, and it is not measured here.

### Net-worth view

Row 2 only. There is no per-wallet net-worth screen; the wallet card and sheet show values, and the hero shows the total and split. Gain per holding is shown as a percent (WS:279-295, `gainPercent` in `src/lib/holdings.ts:90-93`).

## Friction

- **Row 19, 21, 23: six taps per balance, every time.** Card, "Update balance", amount field, AC, check key, then close. For 4 banks that is 24 taps before any typing. Real case: the person reads 4 bank apps and comes back to type 4 numbers, each costing 6 taps and one app switch (WS:420-428, RS:454-457, NP:213).
- **The prefilled amount is not selected, so AC is required.** RS:66 fills `expr` with the old balance (e.g. "1234.5"), and typing appends to it. Each balance costs an extra tap to clear (NP:213), or a Paste (`NP:51-61`) that the person must prepare first.
- **Every save ends with a close.** `onSaved` and `onClose` in RS:423-424 only clear the reconcile sheet, and WV:646-657 leaves `detailId` set, so the wallet sheet comes back. Each slot therefore needs one more tap to return to the list (rows 19-23, 27). Holdings do the same: WV:636-640 clears `holdingSheet` only.
- **No batch update.** A monthly update of 4 banks and 3 holdings is 29 to 40 taps and 7 app switches (see the session table), and nothing lets the person edit all the numbers in one sheet. Each `api.reconcileBalance` call is per slot (RS:409).
- **The list card is one big button.** Balances and holdings shown on the card (WV:395-476) cannot be tapped on their own; a tap on any part opens the full sheet (WV:395-399), which adds one tap per slot (rows 4, 27).
- **The holding has one total value field, not a price.** The only price-like input is "Value now" in baht (HS:309-330), and the person must do units × price in their head or in a calculator app. `parseBahtInput` only checks the text (`src/lib/holdings.ts:68-82`). No per-unit price field exists.
- **No automatic price feed.** ADR 0014's "The price feed" section (docs/adr/0014:134-150) describes a future client that does not exist yet. The only network fetch in this area loads the symbol catalogue for suggestions (`instrumentSearch.ts:201`), not prices. Every holding is updated by hand, so the price step is always typed.
- **Pay-from defaults to Outside for an investment app whose cash is unused.** WV:263-268 sets `payFrom` to null in that case, so buying with money from a bank needs two more taps to change it (RcdS:1078-1092). A bank-wallet holding is prefilled (WV:266).
- **New holding in an investment app costs 6 taps and 3 typed fields.** The class defaults to the app's first class (HS:49-54; `investAppClasses` in `src/lib/investApps.ts:82-90`). A US stock needs two more taps (class and market, HS:229-247). Add-holding from a bank wallet adds the menu's two taps (WS:361-383).
- **58 investment apps in registry order, not alphabetical.** The add-wallet grid is sorted by the registry index (WV:86-94, `src/lib/investApps.ts:15-80`), so a person looking for one app scrolls a grid of 4-column tiles or types in the search box (WV:554-561).
- **The hero says "N wallets need a balance", but it is not a button.** WV:363-367 renders plain text. The person must then find the card with the "Set balance" chip (WV:409-417) and tap it.
- **Pocket and holding actions sit behind a chevron menu.** Add pocket, Add holding, Transfer, Record and Remove wallet are behind WS:429-433, so every one costs two taps before its own steps.
- **Paybacks card starts closed.** RS:117 and RS:502-516 hide the debt rows behind a tap, which adds two taps when a balance settles a debt (rows 24).

## Ideas to cut taps

- **A batch "Update balances" sheet.** One screen lists every bank, e-wallet, cash slot and holding with its current value in an editable field, and one Save sends them together. Session drops from 40 taps (typ) to about 14 (1 tab, 7 field taps, about 6 scrolls and taps, 1 Save), saving about 25. Needs a batch command in the engine (`reconcile_balance` at `src-tauri/src/wallet.rs:1530`, and the holding update), plus Demo handlers under AGENTS rule 9. App switches stay at 7, because the numbers come from the apps.
- **Balance and value directly on the card.** Tapping the balance figure opens the numpad at once (RS:454-457 path), skipping the sheet and the "Update balance" tap. A balance update falls from 6 taps to 3 (card balance, AC, check), saving 3 per bank or pocket, about 12 in the session. A holding value falls from 5 to 3, saving about 6.
- **Select the prefilled amount on open.** Start `expr` selected (RS:66), so typing replaces it. Removes the AC tap (NP:213): 1 tap per slot, 4 per session.
- **Return to the list after save.** Clear `detailId` when a reconcile or holding save completes (WV:636-640, 646-657), so the stack closes in one step. Saves 1 tap per slot, 7 per session. Pair with "Next wallet" in the reconcile footer to step through slots without going back to the list.
- **Holding price-per-unit field.** Let the person enter units and price, and compute the value from them (one tap and one field more, no calculator app). Saves 1 to 3 app switches across a session if the person otherwise uses a calculator (unverified), and removes the mental arithmetic.
- **Remember the last pay-from for each holding.** Default the Record a buy pay-from to the last wallet used for that holding (WV:263-268). Saves 2 taps when the default is wrong, which is common for invest apps with unused cash.
- **Sort the investment list by use.** Put the apps the person already has, or recently used, first in the add-wallet grid (WV:86-94). Saves scrolling, and about 1 tap when search would be used.
- **Make the "N wallets need a balance" hero line tappable.** Opening the first unset wallet's sheet (WV:363-367) saves the scroll and the find step.
- **Surface Update and Add as a long-press menu on the card.** Moves Add pocket, Add holding and Remove wallet out of the chevron menu (WS:361-417). Saves 1 tap per menu action, 2 for remove.
