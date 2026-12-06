# OpenJot: Summary tab, budgets and categories (tap audit)

Read-only audit. Counting convention per the brief. Paths are relative to `apps/openjot/`. "Home" means `src/routes/+page.svelte`. "Sheet" means `src/lib/components/RecordSheet.svelte`. Row numbers are the table's `#` column.

Start state for every row: app open, on Home, current month, no sheet open, unless the row says otherwise.

Legend: "typ" = realistic case. Taps are counted from the start state of the row unless the row says it is a continuation.

## Summary tab

| # | Function | Entry point | Steps (tap by tap) | Taps min/typ | Fields typed | Gestures | App switches | Source (file:line) |
|---|---|---|---|---|---|---|---|---|
| 1 | Open Summary (Overview) | Home hero "Summary" pill | Summary → Summary tab opens with `summaryStartView="overview"` | 1/1 | 0 | 0 | 0 | +page.svelte:3057-3060 |
| 2 | Open Summary (Overview) | Home spending strip (the bar chart) | tap strip → Overview | 1/1 | 0 | 0 | 0 | +page.svelte:3250-3262 (onclick 3256) |
| 3 | Open Summary (Overview) | Home quick action "Summary" | tap Summary tile → Overview | 1/1 | 0 | 0 | 0 | +page.svelte:3372-3382 (onclick 3376) |
| 4 | Open Budgets view | Home quick action "Budget" | tap Budget tile → `openSummaryQuick("budgets")` sets kind to Spending, then Budgets sub-view | 1/1 | 0 | 0 | 0 | +page.svelte:1098-1105, 3383-3390 (onclick 3387) |
| 5 | Back to Home | Summary header back chevron | tap ‹ → `activeTab="home"` | 1/1 | 0 | 0 | 0 | SummaryView.svelte:354-362 (onclick 357) |
| 6 | Previous / next month | Summary header chevrons | tap ‹ or › once per month (one month per tap) | 1 per month | 0 | 0 | 0 | SummaryView.svelte:363-387 (366, 381); +page.svelte:4084-4092 |
| 7 | Jump to a month | Summary header month label | tap month label → month picker sheet → tap the month | 2/2 (more if the month is far away) | 0 | 0 | 0 | SummaryView.svelte:374; +page.svelte:1107-1109, 1066-1072 (picker layout unverified: `$lib/monthPicker` not read) |
| 8 | Switch Spending / Income / Transfers | 3-way pill under the total card | tap Spending, Income or Transfers | 1/1 | 0 | 0 | 0 | SummaryView.svelte:435-452 (onclick 442); +page.svelte:4081-4084 |
| 9 | Include "not in budget" (non-budget) amounts | Header pill (right, "non-budget" chip) | tap pill → totals recompute; saved (`saveIncludeNonBudget`) | 1/1 | 0 | 0 | 0 | SummaryView.svelte:388-408 (onclick 393); +page.svelte:1988-1992 |
| 10 | Open Compare (bar chart) | Icon right of the period total (chart-column) | tap icon → Compare; tap again → Overview | 1/1 | 0 | 0 | 0 | SummaryView.svelte:472-484 (onclick 477) |
| 11 | Open Budgets view | Icon right of the period total (gauge), Spending only | tap gauge icon (Spending already set) | 1/1 | 0 | 0 | 0 | SummaryView.svelte:485-498 (onclick 491) |
| 12 | Open Budgets view while on Income or Transfers | Same icon, hidden on Income/Transfers | tap Spending pill → tap gauge icon | 2/2 | 0 | 0 | 0 | SummaryView.svelte:485 (hidden unless Spending), 438-451 |
| 13 | Open one category's records | Treemap tile (Overview) | tap tile → CategoryRecordsView for the category, current period and kind | 1/1 | 0 | 0 | 0 | SummaryView.svelte:519-548 (onclick 533-534), 285-300 |
| 14 | Open one category's records | Overview "By Category" row | tap row → same list | 1/1 | 0 | 0 | 0 | SummaryView.svelte:576-618 (onclick 583-589) |
| 15 | Open the Uncategorized bucket | Treemap tile or row with `categoryId=null` (`data-category-row="uncategorized"`) | tap tile or row → list with `filter.categoryId=null` | 1/1 | 0 | 0 | 0 | SummaryView.svelte:528, 582, 285-300 |
| 16 | Open a non-budget entry (lent, reimbursement, payback, borrowed, repayment, manual) | Treemap tile or row whose id starts `nonbudget:` | tap row → list with `filter.type="non-budget"` | 1/1 | 0 | 0 | 0 | SummaryView.svelte:278-300; categoryRecords.ts:20-25, 83-107 |
| 17 | Switch to "By Tag" and open a tag | Overview tabs | tap "# By Tag" → tap a tag row → tag list (`includeNonBudget` carried) | 2/2 | 0 | 0 | 0 | SummaryView.svelte:565-573 (onclick 567), 619-640 (onclick 624), 302-310 |
| 18 | Close the category or tag list | List header back chevron | tap ‹ → back to the same Summary sub-view and scroll | 1/1 | 0 | 0 | 0 | CategoryRecordsView.svelte:101-113 (onclick 108); SummaryView.svelte:981; drilldownBack at 115-119 (Android back also works) |
| 19 | Open a budget's records | Budget card (whole card) | tap card → list: category budget → that category, tag budget → tag, total budget → all spending | 1/1 | 0 | 0 | 0 | SummaryView.svelte:887-894 (onclick 892), 314-339 |
| 20 | Compare view | Compare icon | 0 taps beyond opening (bars and the current total are not tappable) | 0/0 | 0 | 0 | 0 | SummaryView.svelte:643-731 |
| 21 | Open the Add budget form | Budgets view: FAB primary button "Add budget" | tap FAB → form (`showBudgetForm`) | 1/1 | 0 | 0 | 0 | SummaryView.svelte:864-872 (onPrimary 869), 270-275 |
| 22 | Choose budget scope "Total" | Budget form, scope chip | default is already Total; tap "Total" to keep or switch | 0/0 (default) | 0 | 0 | 0 | SummaryView.svelte:98, 736-745 (onclick 739) |
| 23 | Choose budget scope "By category" | Budget form, scope chip | tap "By category" → native `<select>` appears | 1/1 | 0 | 0 | 0 | SummaryView.svelte:746-754 (onclick 748), 757-765 |
| 24 | Pick the category for a category budget | Budget form, native `<select>` (spending categories only) | tap select (opens OS picker) → tap category. Default is the hard-coded `cat_food` | 0/2 (min if Food is right) | 0 | 0 | 0 | SummaryView.svelte:99, 757-765 |
| 25 | Enter the budget limit and save | Budget form, amount field then Save | tap field (it is prefilled with `5000`, so the old value must be cleared) → type → tap Save → form closes | 2/2 (+1 field tap if the old value is cleared) | 1 (amount) | 0 | 0 | SummaryView.svelte:100, 768-773 (input), 775-782 (Save, onclick 777), 258-267 |
| 26 | Create a total budget (full sequence from Home) | Home "Budget" quick action | #4 → #21 → #22 (default) → #25 (clear, type, save) | 4/4 (min: 1 + 1 + 1 + 1; the field tap counts once) | 1 | 0 | 0 | +page.svelte:3387; SummaryView.svelte:775-782 |
| 27 | Create a category budget (full sequence from Home) | Home "Budget" quick action | #4 → #21 → #23 → #24 → #25 | 7/7 (1 + 1 + 1 + 2 + 1 + 1) | 1 | 0 | 0 | as #23-25 |
| 28 | Delete a budget | Trash icon, top-right of a budget card | tap trash → budget removed at once (no confirm, no undo) | 1/1 | 0 | 0 | 0 | SummaryView.svelte:956-963 (onclick 958); +page.svelte:4103-4106 |
| 29 | Edit a budget's limit | None in this tab | No edit handler: the card only opens records or deletes. Change = delete then recreate (#28 + #26/#27). Whether `api.upsertBudget` replaces an existing scope is unverified | 5/8 (delete + recreate) | 1 | 0 | 0 | SummaryView.svelte:887-964; +page.svelte:4093-4102 |
| 30 | Create a tag budget | Not available in this form (only Total and By category) | Tag budgets exist in the data and open records (`scopeType === "tag"`), but the form cannot create one | n/a | n/a | n/a | n/a | SummaryView.svelte:97-98, 736-754, 315-322 |
| 31 | Add a record from the Budgets view | Budgets FAB split menu, "Add record" | tap FAB menu toggle → tap "Add record" → record sheet opens | 2/2 | 0 | 0 | 0 | SummaryView.svelte:864-872 (onToggleMenu 870), 817-832 (onclick 820-823); +page.svelte:4024 `openRecordSheet` |
| 32 | Close the Add budget form without saving | Budget form has no cancel button | tap the Budgets icon again (or the FAB menu close overlay) to leave the view. The form stays open in state until it is saved or the view is left | 1/1 | 0 | 0 | 0 | SummaryView.svelte:491, 236-243 (`showFabMenu` only; form not reset) |
| 33 | Open a record from a list and change its category (from a category list) | Category/tag/budget list row | tap row → Sheet opens (edit) → tap category button (Sheet:966-972) → tap chip → tap Save (Sheet:1655-1659). The list itself has no category picker | 4/4 (from inside the list) | 0 | 0 | 0 | CategoryRecordsView.svelte:167-183 (onActivate 183); SummaryView.svelte:4071-4078 (`onOpenRecord`, sets `editingRecord`); Sheet.svelte:1000-1004 |
| 34 | Change a record's category from Summary overview (full path) | Overview treemap or row → list → row | tap category → tap row → tap category button → tap chip → tap Save | 5/5 | 0 | 0 | 0 | as #13/#14, #33 |
| 35 | Change a record's category with the quick picker | Home only: the change-category icon on a Home row (`iconAction`) | Not available in the Summary lists. Home's icon action (`openCategoryPicker`) is wired only on Home rows: `+page.svelte:3644-3650`, `2601-2605`. CategoryRecordsView has no `iconAction` | n/a | n/a | n/a | n/a | CategoryRecordsView.svelte:172-182 (no `iconAction` prop); +page.svelte:2601-2605, 3644-3650 |
| 36 | Exclude one record from budget | Sheet, "not in budget" switch (top-right of the category card) | from a list: row → switch → Save | 3/3 (from the list); 5/5 from Overview (+ treemap, + category row) | 0 | 0 | 0 | Sheet.svelte:918-944 (onclick 930); SummaryView.svelte:4071-4078 |
| 37 | Delete a record from a list | Swipe left on a list row, then tap Delete | swipe → tap Delete → removed; undo queue 4.5 s | 1 tap + 1 gesture | 0 | 1 (swipe left) | 0 | CategoryRecordsView.svelte:172-182 (onDelete 179-182); +page.svelte:2946-2971 (4500 ms timer at ~2956) |
| 38 | Open Auto-Categorize Rules | Settings only (not Summary) | Settings tab → Auto-categorize row (SettingsView.svelte:794) → RulesModal. Settings tab tap counted; exact tab layout unverified | 2/2 (from Home) | 0 | 0 | 0 | +page.svelte:4198-4201; SettingsView.svelte:794; RulesModal.svelte:138-153 |
| 39 | Auto-categorize all uncategorized records | RulesModal top button | #38 → tap "Auto-categorize uncategorized records" → count shown and mascot toast | 3/3 | 0 | 0 | 0 | RulesModal.svelte:111-122, 160-173; +page.svelte:4547-4555 |
| 40 | Add a categorizer rule (keyword → category) | RulesModal "Add rule" form | #38 → tap keyword field → type → tap category `<select>` → pick category → tap Save | 5/5 (min 5 if the field is focused on open: 4) | 1 (keyword) | 0 | 0 | RulesModal.svelte:190-230 (form 190-196; field 197-202; select 205-215; Save 221-228); 95-109; +page.svelte:4539-4542 |
| 41 | Delete a categorizer rule | RulesModal trash icon on a rule row | #38 → tap trash (no confirm) → removed | 2/2 | 0 | 0 | 0 | RulesModal.svelte:271-279 (onclick 273), 124-135; +page.svelte:4543-4546 |
| 42 | Close RulesModal | Header back arrow | tap ← | 1/1 | 0 | 0 | 0 | RulesModal.svelte:144-151 |
| 43 | Read the Overview treemap (no records or budgets) | Empty state | no taps; "No records" text shown when the total is 0 | 0/0 | 0 | 0 | 0 | SummaryView.svelte:507-512 |
| 44 | Read the period label and spending total | Card and header | no taps | 0/0 | 0 | 0 | 0 | SummaryView.svelte:412-433, 461-470 |

## Category records list (CategoryRecordsView)

| # | Function | Entry point | Steps | Taps min/typ | Fields typed | Gestures | App switches | Source (file:line) |
|---|---|---|---|---|---|---|---|---|
| 45 | Open a record for editing | Row (whole row) | tap row → Sheet | 1/1 | 0 | 0 | 0 | CategoryRecordsView.svelte:171-183; SummaryView.svelte:4071-4078 |
| 46 | Delete a record | Swipe a row, tap Delete | see #37 | 1/1 + 1 gesture | 0 | 1 | 0 | CategoryRecordsView.svelte:172-182 |
| 47 | Open the record's receipt (lightbox) | Sheet, not the list | not reachable from the list | n/a | n/a | n/a | n/a | CategoryRecordsView.svelte (no handler) |
| 48 | Totals and day grouping | List header | no taps | 0/0 | 0 | 0 | 0 | CategoryRecordsView.svelte:124-126; categoryRecords.ts:146-190 |

## Other reachable items

| # | Function | Entry point | Steps | Taps min/typ | Fields typed | Gestures | App switches | Source (file:line) |
|---|---|---|---|---|---|---|---|---|
| 49 | Open a total (all spending) list | Total budget card (#19); the budget card opens `all-spending` | tap card | 1/1 | 0 | 0 | 0 | SummaryView.svelte:333-338 |
| 50 | Open the Spending tag list from the Budgets header | Not available | No such control | n/a | n/a | n/a | n/a | n/a |

Note on the table: rows 1-44 are the Summary tab, budgets and categories. Rows 45-49 cover the list screen and budgets reached from the list. Row 50 is listed only so the gap is visible.

## Records, budget and category rules in code (verified)

- `spendingByDay` skips transfers and income, and subtracts `nonBudgetSatang` (`spendingStrip.ts:56-89`, line 69).
- The category list counts a record by `budgetAmountSatang` for spending and income; a non-budget filter counts only the owed part (`categoryRecords.ts:83-126`).
- A hand-set "not in budget" mark owns the whole amount (`categoryRecords.ts:86-88`).
- `period.ts` (`monthPeriod` 44-47, `periodKeysSince` 57-70) sets the period. Summary's chevrons move one period per tap.
- `summaryRobot.ts` only places the decorative robots (6-15). It has no tap behaviour.
- `CategoryIcon.svelte:1-40` draws the icon disc only.
- Unverified: `treemap.ts` (`squarify`, 160 lines) and `categoryIcons.ts` were not read in detail. Only their use was confirmed (SummaryView.svelte:19, CategoryIcon.svelte:3).

## Friction

- **Row 34 (changing a record's category from Summary) costs 5 taps.** The Home row has a one-icon quick picker (`+page.svelte:3644-3650`, `openCategoryPicker` at 2601), and the Summary list has none. Real case: a person reviewing "Uncategorized" for the month has to open the full sheet for each of 20 records, about 100 taps.
- **Row 15 (Uncategorized) has no bulk action.** The bucket is a plain list, so nothing batches fixes. Real case: end-of-day logging, where several slips have no category and each needs a full sheet.
- **Row 25 (amount) starts prefilled with `5000`** (`SummaryView.svelte:100`, not a placeholder). A person who taps the field and types `800` gets `5000800` unless they clear it first. This is a wrong-value risk and an extra step.
- **Row 24 (category budget select) is a native `<select>`** with 2 taps to choose, and it lists every spending category, archived ones included (`SummaryView.svelte:762`). RulesModal filters archived out (`RulesModal.svelte:40`), so the two lists disagree. Real case: a person with an old archived "Holiday" category sees it in the budget picker.
- **Row 27 (creating a category budget from Home) takes 7 taps**, the longest common path in this tab. Home "Budget" (1) lands on the Budgets list, and the form still needs another tap on the FAB (`SummaryView.svelte:869`). Real case: a person setting a food budget every month.
- **Row 29 (changing a budget's limit) has no edit.** The only control is delete (`SummaryView.svelte:956-963`), which removes the budget at once with no confirm and no undo. Real case: a person who wants 6000 instead of 5000 deletes, then rebuilds, about 8 taps and a risk of losing the history.
- **Row 28 (budget delete) has no confirm or undo.** A tap on the trash button at the card's top-right (`SummaryView.svelte:958`) is immediate. Real case: a thumb grazes the 44px button while scrolling.
- **Row 38-40 (rules) are not reachable from Summary.** `RulesModal` opens only from Settings (`+page.svelte:4198-4201`, `SettingsView.svelte:794`). Real case: a person looking at "Uncategorized" in Summary who wants "Starbucks → Coffee" must leave for Settings (2 taps, unverified tab layout), add the rule (5 taps), come back, and then reopen the list.
- **Row 39 ("Auto-categorize uncategorized") is buried.** It is 3 taps away from Summary's list (38, then 39), though the uncategorized bucket is already on screen (row 15). Real case: a person sees 15 uncategorized records in Summary and does not know the fix is in Settings.
- **Row 6 (month change) is one tap per month, with no swipe on Summary.** Home has a month swipe (named in the test script `test:e2e`, package.json; the Home gesture code was not read). The Summary body has no gesture handler (`SummaryView.svelte` has no swipe code). Real case: comparing 3 months back is 3 taps plus 3 header taps.
- **Row 12 (Budgets on Income or Transfers) takes 2 taps** because the gauge icon is hidden off Spending (`SummaryView.svelte:485`). Real case: a person on Income who wants to check budgets.
- **Row 32 (cancel the form) has no cancel.** The form stays in state until saved or the view is left (`SummaryView.svelte:97, 236-243`, `showBudgetForm` is only reset in `submitBudget`). Real case: a person who opens the form by mistake must leave Budgets and come back, and the form is still open.
- **Row 23 (scope) default is Total, but the category default is `cat_food`** (`SummaryView.svelte:99`, a fixed id). Whether that id exists for a user is unverified. If it does not, the form saves a broken scope.
- **The budget alert threshold is fixed at 80%** (`+page.svelte:4093-4102`, `alertThresholdPct: 80`), so a person cannot change when the card turns amber. Not a tap problem, but it removes a setting the form could hold.
- **Row 36 (not in budget) is 3-5 taps.** The switch lives in the Sheet (`Sheet.svelte:918-944`). Real case: a person who lends a friend money and wants to take it out of the budget does it record by record.

## Ideas to cut taps

1. **Put the quick category picker on the list rows.** Reuse Home's `openCategoryPicker` / `iconAction` (`+page.svelte:2601-2605`, `3644-3650`) in `CategoryRecordsView.svelte:172-182`. Saves 3 taps per change (row 34: 5 → 2). Affects rows 33, 34, 45. For 20 uncategorized records that is about 60 taps.
2. **A bulk "set category for these N" action on the Uncategorized list** (drilldown `categoryId=null`, `SummaryView.svelte:285-300`). A one-tap pick for the whole list saves about 3 taps per record after the first. Affects rows 15, 34. Real case: end of day, a list of 12 slips becomes about 3 taps instead of about 48.
3. **Show "Auto-categorize uncategorized" inside the Uncategorized list header** (`RulesModal.svelte:111-122` logic, mounted from Summary). Saves 2-3 taps (rows 38, 39) and makes it visible where the problem is.
4. **"Always put this payee here" in the Sheet after a category change.** The payee rule is taught on the guess path (`+page.svelte` `chooseCategory`, about 2663-2690). Offering the same rule from the Sheet saves the Settings trip: rows 38-40 (about 8 taps) become 1-2 taps. Unverified whether a rule is created when the Sheet saves a category today.
5. **Open the budget form straight from Home "Budget"** (`openSummaryQuick`, `+page.svelte:1098-1105`, pass a flag to show the form). Saves 1 tap on row 4/26/27 (rows 26: 4 → 3, 27: 7 → 6).
6. **Remember the last scope and category for the budget form.** Default to the last used scope and category (replacing `cat_food`, `SummaryView.svelte:99`). Saves 1-2 taps on each new budget. Affects rows 23-27.
7. **Empty amount with a placeholder, and a `form` wrapper** (`SummaryView.svelte:768-773`). Removing the `5000` value avoids the extra clear step and the `5000800` mistake, and a `<form>` lets the keyboard's Go key save: saves 1 tap (row 25).
8. **Replace the native `<select>` with a chip grid** (as the Sheet does, `RecordSheet.svelte:1000-1009`). A category becomes 1 tap, not 2 (row 24, saves 1). Filter archived categories out, as RulesModal does (`RulesModal.svelte:40`).
9. **Inline edit of a budget's limit** (tap the amount on the card to edit it, as an in-place field). Replaces delete + recreate: row 29 goes from about 8 taps to 2 (tap, type, Enter). Also removes the risk in row 28.
10. **Undo for budget delete**, using the same 4.5 s undo queue as records (`+page.svelte:2946-2971`). Makes row 28 safe without a confirm tap.
11. **Swipe between months on the Summary body**, like Home's month swipe. Saves 1 tap per month (row 6). Real case: checking the last three months goes from about 6 taps to 2 swipes.
12. **Keep the Budgets icon reachable on Income** by showing it and switching kind on tap, instead of hiding it (`SummaryView.svelte:485`). Saves 1 tap (row 12).
13. **Add a Cancel to the budget form** (or reset `showBudgetForm` on view change, `SummaryView.svelte:236-243`). Saves the trip out of Budgets and back (row 32, about 2 taps).
14. **Tag budgets in the form** (a third scope chip, using the existing tag budget path, `SummaryView.svelte:315-322`). Makes a tag budget possible without a Settings trip (row 30, currently not possible).

Top three friction points:
1. Changing one record's category from Summary costs 5 taps (row 34), against 2 taps on Home (rows 33, 35).
2. Budgets cannot be edited, and deleting one is immediate with no undo (rows 28, 29).
3. Categorizer rules and "Auto-categorize" are reachable only from Settings, 2-3 taps away from the Uncategorized list that needs them (rows 38-40).
