# Design: onboarding v2, PR 12 — step 6 Stop, and Your life (issue #1092)

Author: design sub-agent (`claude-opus-5-5`), 2026-12-02. Base: `origin/main` at `6c94618ea` (#1157, step Tax).
Builder: DeepSeek V4.1 Flash. **Build exactly this.** Where this file names a word, a file, a function or a
behaviour, use it as written. Where it says "mirror X", open X and copy its pattern; do not invent a new one.

PR title: `feat(web): step Stop asks the stop age, and Your life draws the whole plan (#1092)`

---

## 0. What the real `traj` says (evidence this design rests on)

A probe ran the real `save-setup` through `scripts/setup-ledger.test-support.ts` (`openLedger`, `save`) against the
workspace `apps/cli/dist/traj`, on a `makeScratch` ledger with `DO_NOT_TRACK=1`, As-of `2026-12-01`, using
`coupleBody({ accountOwners: [] })` (Ploy born 2003-06 life 90, Ton born 2002-03 life 85, Mai born 2021-06; Salary
30000 + Earnings 28000 earned; costs 8000 + 6000; no Account).

| Read | Result |
|---|---|
| `reads.fi["My plan"]` with horizon `2093-06-30`, no stop age | `fi: { reachable: true, fiDate: "2036-03-01", ages: [{person:"me",age:32},{person:"dep-1",age:14},{person:"partner",age:33}] }` |
| same after saving `stopAge: 55`, then `stopAge: 40` | **identical** `fiDate` and `ages`. `fi` stops earned income itself at each candidate month (cli ADR 0008), so it does not depend on the stop age. |
| `scenario show` document after `stopAge: 55` | `milestones: [{ id: "stop-work", criteria: [{ id: "age", kind: "date", on: "2058-06-30" }], … }]` (end of the holder's birth month in 2003 + 55) |
| `scenario show` household | `anchors[0] = { path: "milestones.stop-work.criteria.age.on", person: "me", age: 55 }`; `lifeEnds: [{me,"2093-06-30"},{dep-1,"2111-06-30"},{partner,"2087-03-31"}]` |
| `fi` with horizon `2115-12-31` | refused: `invalid_input` "The year 2115 is outside 1900-2100" on `--horizon` |
| no income, one cost 20000/mo, no Account | `fi: { reachable: false, binding: "insufficientMoney", bestCase: {…} }` |
| `projection run` | states `runsOut: { date, unmet } | null` and `horizon`; it states no Milestone dates and no per-person ages at a Milestone. |

Note the CLI's age convention: Ton (born 2002-03) is 33 on `2036-03-01`, so a person turns N **at the end of** their
birth month, which is also the date an age Anchor writes.

So:

- **The FI age** is `snapshot.reads.fi["My plan"]` → `.data.fi` (`traj fi --scenario=<plan> --as-of <asOf> --horizon <h> --json`,
  schema `traj schema fi --json`, contract `src/lib/contract/fi-result.ts` `fiLeafResult`): when `reachable` is true,
  `fi.ages.find(a => a.person === "me").age`, at `fi.fiDate`. The Snapshot already reads it for every plan; no new
  read leaf is needed.
- **The stop date after a save** is the `stop-work` Milestone's `criteria[0].on` in `reads.documents["My plan"]`
  (`scenario show`).
- **Life ends** are `reads.documents["My plan"].data.scenario.household.lifeEnds[].on`.
- **Runs out** is `reads.projections["My plan"].data.runsOut` (null when the money lasts to `.horizon`).

---

## 1. Decisions

| Question | Decision |
|---|---|
| How is the age asked? | One `<select id="stop-age">`, styled like step You's selects (`INPUT`, `LABEL` from `components/guided/styles`). Each option reads `"{age} · {Mon YYYY}"`, e.g. `33 · Jun 2036`: the age and the month that age's Anchor falls in. |
| Which ages are offered? | From `minStopAge` (the first age whose stop month is not before the As-of's month, the same test as `passed()` in `src/lib/edit/setup-ages.ts`) to `holder.lifeExpectancy - 1`. A stored age outside that range is added as one more option, marked (see §5). |
| Default | Stored `stopAge` if the plan has one; else `fiStopAge` (below) when it is in range; else 60, clamped into the range. |
| `fiStopAge` | The first stop age at or after the FI date: `a = fi.ages[me].age`; if `stopMonth(born, a) >= fiDate.slice(0, 7)` then `a`, else `a + 1`. For the probe: `a = 32`, stop month of 32 is `2035-06` < `2036-03`, so **33** (`2036-06-30`). This is date-label integer arithmetic on two dates the CLI stated, like `passed()`; it moves no money. |
| FI never reached | `fi.reachable === false` (any `binding`), or `fiStopAge` above the last option → default 60 (clamped), and the hint "No stop age lasts to your plan's end yet. 60 is a place to start." |
| FI unknown | `reads.fi["My plan"]` missing, `ok: false`, or no `ages` entry for `me` → default 60, no FI hint, no FI mark. |
| Couples | **One stop age for the household: the holder's.** `setupHousehold` anchors `stop-work` to `person: "me"`, and `setupDocument` ends every earned income (both partners') at `stop-work`. Do not widen the CLI or the body. The form says the partner stops the same month and at what age. |
| Skip | **No Skip on Stop.** There is always a valid default, and the setup is only complete once `stop-work` exists (ADR 0053's `startRoute`). |
| What Next writes | One `save-setup`: `{ ...startAnswersOf(snapshot), stopAge: chosen }`. Nothing else changes. |
| When Next does not write | When all three hold: the plan already has `stop-work`, the stored `stopAge` equals the chosen one, and `retryBaseLive(snapshot)` is false. Then Next only navigates. |
| Where Next goes | `/start/life/` (`LIFE_PATH` in `steps.ts`). |
| The tax line | **Not on Stop.** Section H puts "Tax in {year}" on Your life only. |
| Heading | Change Stop's heading in `steps.ts` to **"When could you stop working?"** (issue #1092 and the lead's brief; it matches the Overview's "You could stop working in…"). `nextLabel` stays "See my life". |
| Your life's primary | "Open my Dashboard" → `/` (`SiteLink`, so the hosted Demo gets `/demo/`). With `stop-work` written, `startRoute` answers `/`, so the Overview opens and the gate does not send the visit back. |
| Your life sticky strip | **None.** Your life has no form, so nothing needs the picture kept in view; it is one scrolling picture at every width. |
| Resume and entry | Nothing to change in `route.ts` (see §8). |

---

## 2. Files

All paths are under `apps/web/`. Every component is ≤ 100 non-blank lines; every `.ts` file ≤ 250 (Biome
`noExcessiveLinesPerFile`). Logic lives in `src/lib/view/start/`; components only place values.

### Add

| File | Responsibility |
|---|---|
| `src/lib/view/start/stop.ts` | Pure. The ages: `stopMonth`, `minStopAge`, `fiStopAge`, `stopChoices`, `stopDefault`, `ageAtMonthEnd`, `earnsFromWork`. |
| `src/lib/view/start/stop-model.ts` | Pure. `stopModel(body, snapshot, draft)`: the form's model (choices, selected age, hint, warning, couple line, problem). |
| `src/lib/view/start/stop-timeline.ts` | Pure. `stopTimeline(input)`: lanes, marks, sentence, screen-reader summary, strip note. Used by Stop and by Your life. |
| `src/lib/view/start/stop-read.ts` | Pure. Snapshot readers: `fiOf(snapshot)`, `storedStopDate(snapshot)`, `lifeEndsOf(snapshot)`, `runsOutOf(snapshot)`. |
| `src/lib/view/start/stop-words.ts` | Every Stop and Your life string (§4), exported as `STOP_WORDS` plus word functions. |
| `src/lib/view/start/life.ts` | Pure. `lifeModel(snapshot, body)`: which panels Your life draws and each one's scene input, the timeline from the CLI only. |
| `src/lib/view/start/stop.test.ts`, `stop-model.test.ts`, `stop-timeline.test.ts`, `life.test.ts` | Pure view-model tests (§7.1). |
| `src/client/start-stop.svelte.ts` | `StartStopSession` and `export const startStop`: the draft age stamped with the Snapshot's hashes, `refusal`, `problem`, `sheetOpen`, `save`, `reconcile`, `reset`. Mirror `src/client/start-tax.svelte.ts`. |
| `src/client/start-stop-save.svelte.ts` | `saveStop(session, snapshot)`: mirror `src/client/start-tax-save.svelte.ts` (§3.4). |
| `src/client/start-stop.svelte.test.ts` | Client tests (§7.2). |
| `src/components/pages/StartStopPage.svelte` | Mirror `StartTaxPage.svelte`, rendering `StopScreen`. |
| `src/components/start/StopScreen.svelte` | Mirror `TaxScreen.svelte`: builds the model and timeline, passes `picture`, `strip`, the form, `primary={null}` to `StartStepLayout`, and renders `StopPictureSheet`. |
| `src/components/start/StopStep.svelte` | The form: label, select, hint, warning, couple line, problem or refusal, "Next saves this step.", and the Next button (or the Demo's link). |
| `src/components/start/StopScene.svelte` | The left half and the sheet: `StopTimeline`, the sentence under it, the `sr-only` summary list. |
| `src/components/start/StopTimeline.svelte` | The timeline drawing (§3.2). Takes a `StopTimeline` model; draws nothing it computes. |
| `src/components/start/StopPictureSheet.svelte` | Mirror `TaxPictureSheet.svelte` with `startStop.sheetOpen`. |
| `src/components/start/LifePanel.svelte` | One titled card: `title`, `changeHref`, `children` snippet. |
| `src/components/start/LifePanels.svelte` | The grid of the four step panels (§3.5). |
| `src/components/start/start-stop.svelte.test.ts`, `start-life.svelte.test.ts` | Component render tests (§7.3). |
| `scripts/setup-stop.test.ts` | Real-`traj` test (§7.4). |

### Change

| File | Change |
|---|---|
| `src/routes/start/stop/+page.svelte` | Render `StartStopPage` instead of `<StartStepPage step="stop" />`. |
| `src/lib/view/start/steps.ts` | `stop.heading` → `"When could you stop working?"`. |
| `src/lib/view/start/words.ts` | Spread `...STOP_WORDS` into `START_WORDS` and `export * from "./stop-words"`, as the other word files are. |
| `src/components/start/LifeScreen.svelte` | Rewritten (§3.5). Props: `snapshot: Snapshot`, `editable: boolean`. |
| `src/components/pages/StartLifePage.svelte` | Pass `snapshot={state.snapshot}` to `LifeScreen`. |
| `src/components/pages/start-step.svelte.test.ts` | Keep the "Your life" test passing (it must still find "Your life", "Open my Dashboard", `href="/"` and `href="/start/you/"`). |
| `browser/start.e2e.ts` | Extended (§7.5). This is the one browser walk. |
| `docs/adr/0053-the-first-run-is-a-full-page-six-step-setup.md` | Add the amendment in §9. |
| `GLOSSARY.md` | Add **Stop age** (§9). |

`StartStepPage.svelte` stays (no step uses it after this PR; leave it, its test covers the blocked and busy cases).
Do not touch `route.ts`, `setup.ts`, `setup-edit.ts`, `setup-document.ts`, `setup-household.ts` or anything in
`src/lib/edit/` or `scripts/serve-*`.

---

## 3. Behaviour in detail

### 3.1 `stop.ts` (pure)

```ts
/** "YYYY-MM": the month a stop age's Anchor falls in, the end of the birth month in born year + age (cli ADR 0089). */
export function stopMonth(born: string, age: number): string
// `${String(Number(born.slice(0, 4)) + age).padStart(4, "0")}-${born.slice(5, 7)}`

/** The first age whose stop month is not before the As-of's month. Same rule as `passed()` in setup-ages.ts. */
export function minStopAge(born: string, asOf: string): number

/** A person's age at the end of month `month` ("YYYY-MM"): they turn N at the end of their birth month. */
export function ageAtMonthEnd(born: string, month: string): number
// year(month) - year(born) - (month(month) < month(born) ? 1 : 0)

/** The first stop age at or after the FI date, from the CLI's age at that date; null when the CLI states none. */
export function fiStopAge(fi: FiLeafResult, born: string): number | null
// reachable && ages has "me": a = age; stopMonth(born, a) >= fiDate.slice(0, 7) ? a : a + 1; else null

export interface StopChoice {
	readonly age: number
	readonly label: string          // "33 · Jun 2036"  (formatMonth(stopMonth(born, age)))
	readonly out: "passed" | "pastLife" | null   // only a stored age outside the range is marked
}

/** min..lifeExpectancy-1, plus a stored age outside it, in age order. Empty when min > lifeExpectancy - 1 and nothing is stored. */
export function stopChoices(holder: SetupPerson, asOf: string, stored: number | null): readonly StopChoice[]

/** Stored, else fiStopAge in range, else 60 clamped to the range; null when there is no choice at all. */
export function stopDefault(choices: readonly StopChoice[], stored: number | null, fiAge: number | null): number | null

/** Whether a person owns an earned income: one whose `owner` is their id, or "shared". */
export function earnsFromWork(body: SetupBody, person: string): boolean
```

Use `formatMonth` from `src/lib/format/date.ts` for every "Mon YYYY" (it accepts `YYYY-MM` and `YYYY-MM-DD`).

### 3.2 The timeline (`stop-timeline.ts` + `StopTimeline.svelte`)

**Input** (all strings as stated; the builder computes nothing else):

```ts
export interface TimelineInput {
	readonly asOf: string                       // snapshot.params.asOf
	readonly adults: readonly {
		readonly person: ScenePerson            // from scenePeople(...), dependents filtered out
		readonly born: string
		readonly lifeExpectancy: number
		readonly lifeEnd: string | null         // CLI lifeEnds[].on for this id, or null
		readonly earns: boolean                 // earnsFromWork(body, id)
	}[]
	readonly stop: { readonly age: number; readonly month: string; readonly fromCli: boolean } | null
	readonly fi: { readonly month: string } | null       // fiDate.slice(0, 7) when reachable, else null
	readonly runsOut: string | null              // CLI runsOut.date, only when stop.fromCli
	readonly horizonYear: number | null          // Number(run.horizon.slice(0, 4)), only when stop.fromCli
}
```

**x axis.** Months, linear. `monthIndex("YYYY-MM…") = year * 12 + (month - 1)` (a private helper; it places marks
only). Left edge = the As-of's month, labelled **"Today"**. Right edge = the latest adult end month, where each
adult's end month is `lifeEnd.slice(0, 7)` when the CLI stated it, else the echo `stopMonth(born, lifeExpectancy)`.
`x(month) = (monthIndex(month) - left) / (right - left) * 100`, clamped to 0..100 and rounded to one decimal.
A mark whose month falls outside the axis is dropped. No decade ticks, no gridlines.

**Lanes.** One per adult, holder first, partner second. Dependents are not lanes (they do not stop work; they are
on Your life's panels). Each lane:

- a 64px name column: `Avatar small` + name (`ScenePerson.name`);
- a 12px-high track from x = 0 to the person's end x, made of segments:
  - `work` from 0 to the stop x (or to the end x if the person's end comes first): only when `earns` and `stop`
    is not null. Class `bg-muted-foreground/40`. Text "Work" inside it when its width ≥ 15 (%), `text-[10px]`.
  - `free` from the stop x to the end x, when `stop` is not null and the person's end is after it. It is **solid
    accent** (`bg-accent`, orange means "free to stop", brand ADR 0006) only when the figures say so:
    `fromCli && runsOut === null`, or `!fromCli && fi !== null && stop.month >= fi.month`. Otherwise it is
    **open**: `border border-dashed border-muted-foreground bg-transparent`. Text "Free" inside a solid accent
    segment when its width ≥ 15.
  - with `fromCli && runsOut !== null`, the `free` segment is cut at the runs-out x: before it solid accent,
    after it open with `border-foreground`.
  - a person who does not earn, or with no stop: one open segment 0 → end.
- the end label right of the track's end, `text-xs`: `"{lifeExpectancy} · {endYear}"` (e.g. `90 · 2093`).
- on the stop line, a small badge with the person's age at the stop month: the holder's `stop.age`; the partner's
  `ageAtMonthEnd(partner.born, stop.month)`, only when the partner's end month is after the stop month.

**Marks** (vertical hairlines across all lanes, label rows):

| key | when | label | row | style |
|---|---|---|---|---|
| `today` | always | "Today" | below the axis, left-aligned at x 0 | `text-muted-foreground` |
| `stop` | `stop !== null` | "Stop at {age} · {Mon YYYY}" | above the lanes | line `border-accent`, label `font-medium` |
| `fi` | `fi !== null` | "Earliest stop · {Mon YYYY}" | below the axis, own line | dotted `border-muted-foreground` |
| `runsOut` | `stop.fromCli && runsOut !== null` | "Runs out · {Mon YYYY}" | below the axis, own line | line `border-foreground`, label `font-medium` in the page's ink (never red; DESIGN_PRINCIPLES "Ran out in {y}") |

A label is placed at its x, left-aligned when x < 30, right-aligned (`-translate-x-full`) when x > 70, centred
otherwise. Each below-axis mark has its own line, so two never collide.

**Sentence under the timeline** (only when `stop.fromCli`): runs out → `runsOutLine`; else when `horizonYear` →
`lastsLine`. While typing: none.

**Strip note** (phone): `stopShort(age, month)` = "Stop at 33 · Jun 2036", or null with no stop.

**Summary** (`sr-only` list, the text equivalent of the picture): per lane `laneSummary`, then `fiSummary` when
`fi`, then `runsOutSummary` when the runs-out mark is drawn. The drawing itself is `aria-hidden="true"`.

**Markup.** HTML, not SVG: a `relative` box per lane track, each segment and mark an absolutely positioned element
with `style:left="{x}%"` and `style:width="{w}%"`. Root has `data-stop-timeline`. It must not scroll sideways at
360px: labels are `whitespace-nowrap` inside a box with `overflow-hidden`, and the right-aligned rule keeps the
right-hand labels inside.

### 3.3 `stopModel` (pure) and the form

```ts
export interface StopModel {
	readonly holder: { readonly id: "me"; readonly born: string; readonly name: string }
	readonly choices: readonly StopChoice[]
	readonly selected: number | null          // draft ?? stopDefault(...)
	readonly label: string                     // stopLabel(single?) — see words
	readonly hint: string | null               // fiHint / notReachedHint / noWorkHint / null
	readonly early: string | null              // earlyWarning when fi reachable and stopMonth(selected) < fi.month
	readonly couple: string | null             // partnerSameMonth / partnerEndsBefore / null
	readonly problem: string | null            // passedProblem / pastLifeProblem when selected is an out choice
	readonly noChoice: boolean                 // choices empty
	readonly timeline: StopTimeline            // built from this model, stop.fromCli per §3.4
}
export function stopModel(body: SetupBody, snapshot: Snapshot, draft: number | null): StopModel
```

- `hint`: no earned income in the whole body (`!body.incomes.some(i => i.earned)`) → `noWorkHint` (and no FI hint);
  else FI reachable and `fiStopAge` in range → `fiHint(Mon YYYY of fiDate)`; else FI read ok but not reached (or
  `fiStopAge` past the last choice) → `notReachedHint`; else null.
- `couple`: only with a partner who `earnsFromWork`. Partner end month ≤ stop month → `partnerEndsBefore(name)`;
  else `partnerSameMonth(name, ageAtMonthEnd(...))`. Names come from `displayName` (`avatar.ts`).
- `noChoice` → the form shows `noChoiceLine` with a link "Change it on You" → `/start/you/`, and no Next.

**`StopStep.svelte`** renders in this order: `<label for="stop-age">`, the select (`disabled={!editable}`), the
hint (`HINT` class), the early warning (`text-sm`, the page's ink, with the existing warning icon if `TaxStep`'s
siblings use one, else plain), the couple line (`HINT`), the problem (`FieldProblem` component, id
`stop-age-problem`, `aria-describedby` on the select) or the CLI refusal on the stop row (`FormRefusal` under the
select), a refusal for any other row above Next (`FormRefusal`), `"Next saves this step."` (`text-xs
text-muted-foreground`), then the primary:

- editable: `<button type="submit" class={PRIMARY} disabled={busy}>` reading "See my life", or "Saving…" while busy;
- not editable (hosted Demo): `SiteLink href="/start/life/" class="{PRIMARY} inline-block"` reading "See my life".

The `<form onsubmit>` calls `onNext()` after `preventDefault()`, as `TaxStep` does. `StopScreen` passes
`primary={null}` to `StartStepLayout`, so the layout draws only Back (→ `/start/tax/`; it already does).

`StartStepLayout` shows `SavingOff` when not editable; do not add a second one.

### 3.4 The client (`start-stop.svelte.ts`, `start-stop-save.svelte.ts`)

`StartStopSession` mirrors `StartTaxSession`, with drafts = one number:

- `private stamp = $state<{ contentHash; householdHash; age: number } | null>(null)`; `refusal`, `problem:
  string | null`, `sheetOpen` as `$state`.
- `draftOf(snapshot): number | null`: the stamp's age while its hashes equal `startAnswersOf(snapshot).expect`, else null.
- `choose(snapshot, age)`: stamp `{ ...startAnswersOf(snapshot).expect, age }`, clear `problem`.
- `changed(snapshot)`: `draftOf(snapshot) !== null && draftOf(snapshot) !== startAnswersOf(snapshot).stopAge`.
- `modelOf(snapshot)`: `stopModel(startAnswersOf(snapshot), snapshot, this.draftOf(snapshot))`.
- `reconcile(snapshot)`, `reset()`, `save(snapshot)` as in Tax.

`stop.fromCli` for the timeline: true when `!session.changed(snapshot)` **and** the stored plan has `stop-work`
(`storedStopDate(snapshot) !== null`) **and** the selected age equals the stored `stopAge`; then `stop.month =
storedStopDate.slice(0, 7)` (the CLI's date), `runsOut` and `horizonYear` from the projection. Otherwise
`fromCli: false`, `month = stopMonth(born, selected)`, `runsOut: null`, `horizonYear: null`. Put this rule in
`stopModel` (it receives `draft`; `changed` = `draft !== null && draft !== body.stopAge`).

`saveStop(session, snapshot)`, mirroring `saveTax`:

1. Return if `editSession.token === null || editSession.busy`. Clear `session.refusal`.
2. `model = session.modelOf(snapshot)`. If `model.selected === null` return. If `model.problem !== null`, set
   `session.problem = model.problem`, focus `#stop-age`, return.
3. If `hasStopWork(plan.document)` for `setupPlan(snapshot)`, `startAnswersOf(snapshot).stopAge === model.selected`
   and `!retryBaseLive(snapshot)`: `await goto(LIFE_PATH)`; return. (No write.)
4. `body = { ...startAnswersOf(snapshot), stopAge: model.selected }`; `setupEditSchema.safeParse(body)`. On failure:
   an issue whose `path[0] === "stopAge"` → `session.problem = passedProblem` and focus `#stop-age`; any other →
   `session.refusal = localRefusal(...)` (copy Tax's helper).
5. `if (await editSession.run(checked.data, "form", snapshot))`: `if (!editSession.savedUnread) session.reset()`;
   `await goto(LIFE_PATH)`; return.
6. Else `session.refusal = setupRefusal(editSession.failure, editSession.error, writtenOf(checked.data))` (copy
   Tax's `writtenOf`), `reconcile` with the fresh Snapshot, `editSession.clear()`. The view shows it under the select
   when `refusal.row === STOP_ROW` (`src/lib/edit/setup-refusal.ts`), else above Next.

A refused save keeps working through the existing retry rules (#1150): `editSession.run` already calls
`keepRefusedAnswers`, and because the body is built from `startAnswersOf(snapshot)`, a resumable refusal's next
Next sends the refused answers under the re-read hashes. Do not add retry logic of your own.

### 3.5 Your life (`life.ts`, `LifeScreen.svelte`, `LifePanels.svelte`, `LifePanel.svelte`)

`lifeModel(snapshot: Snapshot, body: SetupBody)` returns:

```ts
export interface LifeModel {
	readonly timeline: StopTimeline                 // stopTimeline with stop from the CLI only (fromCli: true) or null
	readonly stopped: boolean                       // storedStopDate(snapshot) !== null
	readonly work: WorkScene                        // workScene(adults, body.incomes, body.pot ?? [], planIncome(snapshot))
	readonly spend: SpendScene | null               // spendScene(allPeople, spendAnswersOf(body), costEndYears(snapshot), planSpending(snapshot)); null with no cost
	readonly have: { scene: HaveScene; people: readonly ScenePerson[] } | null  // haveScene(haveAnswersOf(snapshot, body), accountsView(snapshot).total, false, hasPartner, names); null without an open asset or liability (hasOpenAccount)
	readonly tax: TaxFigure | null                  // taxFigure(snapshot, taxModel(body, taxDraftsOf(body)))
	readonly taxMissing: boolean                    // income exists, tax === null and !isTaxed(plan)
}
```

People use `scenePeople(body.people, body.people, asOf, projectedAges(snapshot))` (the CLI's own ages after a
save). Your life shows **only stored answers and CLI figures**: no drafts, no echo of a stop age. The one echo it
keeps is a life end the CLI did not state (the Demo), per §3.2.

**`LifeScreen.svelte`** (≤ 100 lines):

```
<div class="mx-auto flex min-h-dvh max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
  <header><h1 class="text-3xl font-semibold tracking-tight">Your life</h1></header>
  <section class="rounded-lg border border-border bg-card p-4 sm:p-6" data-life-timeline>
     {#if model.stopped} <StopScene timeline={model.timeline} />  + "Change" link → /start/stop/
     {:else} <StopScene …lanes without stop/> and the line "No stop age yet." + link "Choose when you stop" → /start/stop/
  </section>
  {#if !editable}<SavingOff />{/if}
  <div class="flex flex-wrap items-center gap-x-6 gap-y-3">
     <SiteLink href="/" class="{PRIMARY} inline-block">Open my Dashboard</SiteLink>
     <SiteLink href="/start/you/" class="text-sm underline …focus ring…">Change answers</SiteLink>
  </div>
  <LifePanels {model} />
</div>
```

The timeline band is the focal picture (one focal point); the actions come straight after the answer; the panels are
detail below. The only element above 28px is the `h1`; nothing in the panels may exceed `text-2xl`
(`browser/focus-point.e2e.ts`).

**`LifePanels.svelte`**: `<div class="grid gap-6 lg:grid-cols-2">` with, in this order, each a `LifePanel`
(`rounded-lg border border-border bg-card`, an `h2 text-sm font-semibold` title and a "Change" link to the step, body
`h-72 lg:h-80 overflow-hidden`):

| Panel | Title | Change → | Body (reused, not new art) | Drawn when |
|---|---|---|---|---|
| Work | "Work" | `/start/work/` | `WorkScene` (outfits, jars, shared pot, "Money in {year}" line) | always |
| Spending | "Spending" | `/start/spending/` | `SpendScene` (costs by owner, dependents beside their payer, the CLI's spending line) | `spend !== null` |
| Have & owe | "Have & owe" | `/start/have/` | `HaveScene` (assets above the zero line, debts below, the CLI's net worth) | `have !== null` |
| Tax | "Tax" | `/start/tax/` | `TaxFigure` ("Tax in 2027 · Ploy ฿475 · Ton no tax", one bar per Return, never added) | `tax !== null`; when `taxMissing`, the body is the line `taxMissingLine` instead |

At 1280px: the band spans the width, then a 2 × 2 grid. At 360px: one column, band first, then the actions, then the
panels stacked; no sticky strip and no sheet. No side scroll at 360.

Edge states of Your life:

| State | What it shows |
|---|---|
| Stop not yet saved (URL opened early, or the Demo) | Lanes with no stop, "No stop age yet." and "Choose when you stop" → `/start/stop/`. Panels as answered. |
| No income | Work panel without jars; no Tax panel; lanes with no work segment. |
| Money runs out (CLI) | The runs-out mark and `runsOutLine` under the band. |
| A CLI plan (`startAccess` = `blocked`) | `StartBlocked` (unchanged). |
| Hosted Demo | `startAccess` = `setup`, not editable: the defaults (one holder, life 90, echo life end, no stop), the Work panel, `SavingOff`, and "Open my Dashboard" → `/demo/` through `SiteLink`. |

---

## 4. Words (English only; Thai waits for the translation pass)

Put these in `src/lib/view/start/stop-words.ts`.

| Key / function | Text |
|---|---|
| (steps.ts) `stop.heading` | When could you stop working? |
| (steps.ts) `stop.nextLabel` | See my life *(unchanged)* |
| `stopLabelSingle` | Stop working at |
| `stopLabelCouple(name)` | `${name}'s stop age`; when the holder has no name: "Your stop age" |
| `stopOption(age, month)` | `${age} · ${month}` → "33 · Jun 2036" |
| `stopOptionPassed(age)` | `${age} · passed` |
| `stopOptionPastLife(age)` | `${age} · after your plan ends` |
| `fiHint(month)` | Your money lasts if you stop from ${month}. |
| `notReachedHint` | No stop age lasts to your plan's end yet. 60 is a place to start. |
| `noWorkHint` | Nobody in your plan earns from work, so nothing stops at this age. |
| `earlyWarning(month)` | That's before ${month}. A later age keeps your money lasting. |
| `partnerSameMonth(name, age)` | ${name} stops work the same month, at ${age}. |
| `partnerEndsBefore(name)` | ${name}'s plan ends before then. |
| `passedProblem` | This age has already passed. Pick a later one. |
| `pastLifeProblem` | This is after your plan ends. Pick an earlier age. |
| `noChoiceLine` | Your plan ends before any stop age. |
| `changeOnYou` | Change it on You |
| `stopShort(age, month)` | Stop at ${age} · ${month} |
| timeline `today` | Today |
| timeline `work` / `free` | Work / Free |
| `fiMark(month)` | Earliest stop · ${month} |
| `runsOutMark(month)` | Runs out · ${month} |
| `endLabel(age, year)` | ${age} · ${year} |
| `lastsLine(year)` | Your money lasts to ${year}. |
| `runsOutLine(month)` | Runs out in ${month}. A later stop age is the next thing to try. |
| `laneSummary(name, stopAge, stopMonth, lifeAge, endYear)` | ${name}: work until ${stopAge}, ${stopMonth}; plan to ${lifeAge}, ${endYear}. |
| `laneSummaryNoStop(name, lifeAge, endYear)` | ${name}: plan to ${lifeAge}, ${endYear}. |
| `fiSummary(month)` | Your money lasts if you stop from ${month}. |
| `runsOutSummary(month)` | Runs out in ${month}. |
| `noStopYet` | No stop age yet. |
| `chooseStop` | Choose when you stop |
| `change` | Change |
| `taxMissingLine` | No tax set up yet. |
| `lifePanelWork` / `Spending` / `Have` / `Tax` | Work / Spending / Have & owe / Tax |
| (existing) `lifeHeading`, `openDashboard`, `changeAnswers`, `saving`, `nextSaves` | Your life / Open my Dashboard / Change answers / Saving… / Next saves this step. |

No engine words on any of these screens ("FI", "Milestone", "horizon", "Anchor"): `src/routes/words.svelte.test.ts`
guards the Demo.

---

## 5. Edge cases, each decided

| Case | Behaviour |
|---|---|
| FI never reached (`reachable: false`, any binding) | Default 60 clamped to the choices; `notReachedHint`; no `fi` mark; free segment drawn open (dashed) while typing. After save, the CLI's `runsOut` decides the colour and the sentence. |
| FI reached after the holder's last choice (a partner's later life end set the horizon) | Treated as not reached: default 60 clamped, `notReachedHint`; the `fi` mark still drawn if inside the axis. |
| FI read missing or refused (e.g. a `--horizon` past 2100) | Default 60, no hint, no `fi` mark. No error shown on Stop; the Overview owns that read's failure. |
| Stop age at or below today's age | Not offered: choices start at `minStopAge` (the stop month must not be before the As-of's month; an age whose month is this month is allowed). A stored age that has since passed is shown as `stopOptionPassed`, selected, with `passedProblem`; Next is blocked locally (the schema's `checkAges` would refuse it anyway). |
| Stop age past life end | Not offered: the last choice is `lifeExpectancy - 1`. A stored one beyond it (life expectancy lowered on You after Stop) is shown as `stopOptionPastLife`, selected, with `pastLifeProblem`; Next blocked locally. |
| No choice at all (`minStopAge > lifeExpectancy - 1`) | `noChoiceLine` + "Change it on You" → `/start/you/`; no Next. |
| Refused save | `setupRefusal` maps the CLI path; `STOP_ROW` → under the select, other rows → above Next. The retry follows `startAnswersOf` and `keepRefusedAnswers` (#1150) unchanged. The draft survives the re-read through `reconcile`. A local `stopAge` schema issue shows `passedProblem` under the select. |
| A couple of different ages | One stop month for both (the holder's age). The partner's lane and line show their own age at that month (`ageAtMonthEnd`). Partner ends before the stop → `partnerEndsBefore`, their lane has no free segment. Partner who earns nothing → no couple line, no work segment. |
| No income | The select still shows (the setup is done only once `stop-work` exists); `noWorkHint`; no `early` warning; lanes have no work segment. Next writes the stop age as usual; `setupDocument` ends no Flow. |
| Unchanged revisit | Next navigates to `/start/life/` without a write (§3.4 step 3). |
| Busy (another Edit in flight) | Button disabled, reads "Saving…"; `saveStop` returns early. |
| Hosted Demo | Select disabled, `SavingOff` (from the layout), Next replaced by the "See my life" link; Your life read-only (§3.5). |
| A CLI plan | `StartBlocked` on both pages, as today. |

---

## 6. Hard rules the builder must keep

- The Dashboard never computes money (apps/web rule 1). This design adds only date-label integer arithmetic on dates
  the CLI or the person stated (`stopMonth`, `minStopAge`, `ageAtMonthEnd`, `fiStopAge`, `monthIndex`), the same kind
  as `passed()` in `setup-ages.ts` and `ageThisYear` in `you-scene.ts`. No money string is parsed.
- `src/lib/` stays pure: no `Date`, no clock; the As-of comes from `snapshot.params.asOf`.
- Svelte 5 runes only; snippets; event attributes; focus rings `focus-visible:outline-2 focus-visible:outline-offset-2
  focus-visible:outline-ring`, never with `outline-none`.
- Components ≤ 100 non-blank lines; `.ts` files ≤ 250.
- No edit to `apps/docs`, `apps/cli`, `src/lib/edit/`, `scripts/serve-*`, `route.ts`.
- Any `traj` run sets `DO_NOT_TRACK=1` and a scratch `TRAJ_HOME` (tests use `makeScratch` through the existing
  helpers); no fixed `/tmp` names.
- Heavy runs under `systemd-run --user --scope -q -p MemoryMax=6G`, turbo with `--concurrency=2`.

---

## 7. Tests

### 7.1 Pure view-model tests

`stop.test.ts`:
- `stopMonth("2003-06", 33)` = `"2036-06"`; `minStopAge("2003-06", "2026-11-30")` = 24; with As-of `"2026-06-01"` = 23.
- `ageAtMonthEnd("2002-03", "2036-06")` = 34; `("2002-09", "2036-06")` = 33; `("2003-06", "2036-06")` = 33.
- `fiStopAge` with the probe's answer (`fiDate "2036-03-01"`, me 32, born `2003-06`) = 33; FI in the birth month
  (`fiDate "2036-06-01"`, me 32 or 33) = 33; unreachable → null; no `me` in `ages` → null.
- `stopChoices`: labels "33 · Jun 2036"; range `minStopAge..life-1`; a stored passed age → first, `out: "passed"`;
  a stored age ≥ life → last, `out: "pastLife"`; empty when min > life - 1.
- `stopDefault`: stored wins; FI in range; FI out of range → 60; 60 below min → min; 60 above max → max; no
  choices → null.
- `earnsFromWork`: owner match, "shared", non-earned income ignored.

`stop-model.test.ts` (use the fixtures in `fixtures.test-support.ts` / `answers-fixtures.test-support.ts` / the
couple body; build an `fi` read by hand in the shape of `fiLeafResult`):
- hint for each of: reachable, unreachable, FI past the last choice, missing read, no earned income;
- `early` when the selected month is before the FI month, null at or after it;
- couple line: same month with the partner's age; partner ends before; partner with no earned income → null;
- `stopLabelCouple` with and without a holder name;
- `problem` for a stored passed age and a stored past-life age;
- `timeline.stop.fromCli` true only for an unchanged stored age with a `stop-work` date, and then the month is the
  CLI's `on`, not the echo (use a document whose `on` differs from the echo to prove it).

`stop-timeline.test.ts`:
- x of Today is 0 and of the latest end is 100; an `fi` month outside the axis drops the mark;
- holder + partner lanes in order; dependents never lanes;
- segments: work 0→stop for an earner; none for a non-earner; free solid only under the two rules in §3.2, open
  otherwise; the runs-out cut;
- partner badge age; no badge when their end is before the stop;
- label alignment at x 10, 50, 90;
- the summary lines and `stopShort`.

`life.test.ts`:
- panels drawn per §3.5's table (no cost → no Spending; no open asset/liability → no Have; no income → no Tax;
  income without tax → `taxMissing`);
- `stopped` false without `stop-work`; the timeline then has no stop mark;
- the tax figure's `line` equals "Tax in 2027 · Ploy ฿475 · Ton no tax" for a Snapshot whose projection states those
  dues (reuse the fixtures of `tax-scene.test.ts` / `start-tax-picture.svelte.test.ts`).

### 7.2 Client tests (`src/client/start-stop.svelte.test.ts`)

Mirror `start-tax-next.svelte.test.ts` and `start-tax-retry.svelte.test.ts` (stub `editSession.run`, `goto`):
- a changed age posts one `save-setup` whose body equals `startAnswersOf(snapshot)` with only `stopAge` changed, then
  opens `/start/life/`;
- an unchanged stored age with `stop-work` posts nothing and opens `/start/life/`; with a live retry base it posts;
- a refusal on `milestones.stop-work…` lands on `STOP_ROW`; another row lands above Next; the draft survives
  `reconcile`;
- a stored passed age blocks the save with `passedProblem` and posts nothing.

### 7.3 Component render tests

`start-stop.svelte.test.ts` (render `StartStopPage` / `StopScreen` to a string, as `start-tax.svelte.test.ts` does):
the heading "When could you stop working?"; `<select id="stop-age">` with the default `selected`; the hint; the
couple line; `data-stop-timeline` with "Stop at 33 · Jun 2036"; the button "See my life"; not editable → the select
`disabled`, the link `href="/start/life/"`, the `SavingOff` text, no submit button.

`start-life.svelte.test.ts`: "Your life", `data-life-timeline`, "Open my Dashboard" with `href="/"`, "Change answers"
with `href="/start/you/"`, the Tax panel's line, "No stop age yet." with `href="/start/stop/"` when there is no
`stop-work`, `SavingOff` when not editable. Keep `src/components/pages/start-step.svelte.test.ts`'s Your life test
green.

### 7.4 Real-`traj` script test: `scripts/setup-stop.test.ts`

Run: `cd apps/web && DO_NOT_TRACK=1 systemd-run --user --scope -q -p MemoryMax=6G bun test scripts/setup-stop.test.ts`
(the scripts shards pick it up by glob; no `ci.yml` change).

Use `openLedger("2093-06-30")` (a horizon `fi` accepts; the file's default `2115-12-31` is refused by `fi`), `save`,
`show`, `traj`, `AS_OF`, `disposeLedgers` from `setup-ledger.test-support.ts`, `stopDate` from
`setup-retry.test-support.ts`, and `coupleBody({ accountOwners: [], stopAge: null })`.

1. **The default is the CLI's FI age.** After the first save, run
   `traj(["fi", "--scenario=My plan", "--as-of", AS_OF, "--horizon", "2093-06-30", "--json"])`, parse it, and assert
   `stopModel(body, answer.snapshot, null).selected === fiStopAge(cliFi.fi, "2003-06")` and that it is 33 (pins the
   probe: FI `2036-03-01`, me 32).
2. **Next writes the Milestone.** Save the same body with `stopAge: 33` and the hashes. Assert `show()`:
   `household.anchors` contains `{ path: "milestones.stop-work.criteria.age.on", person: "me", age: 33 }` and
   `stopDate(shown) === "2036-06-30"`; `stepDone("stop", …)` / `startRoute(snapshot) === "/"` on the answer's Snapshot.
3. **A figure the page shows equals the CLI's.** On that Snapshot, `lifeModel(snapshot, setupAnswersOf(snapshot))`:
   the stop mark's label equals `"Stop at 33 · " + formatMonth(stopDate(shown))`; the `runsOut` mark (or
   `lastsLine`) equals what `traj(["projection", "run", "--scenario=My plan", "--as-of", AS_OF, "--horizon",
   "2093-06-30", "--json"])` states in `runsOut` (null → `lastsLine(2093)`).
4. **FI does not move with the stop age.** `fi` after the save states the same `fiDate` and `ages` as before it. The
   default rule depends on this; a CLI change that couples them must fail here.
5. **An unchanged re-save keeps both hashes** (the page skips it, but the server must stay idempotent with a stop age).

### 7.5 The one browser walk: extend `browser/start.e2e.ts`

It already walks Welcome → You → Work (Student, no pay) → Spending (empty) → Have (Skip) → Stop at 360 and 1280, on
its own no-ledger server in the `chromium` project, **not** `scratch-writers`, so it adds nothing to that shard (#1155).
It must change anyway: Stop's "See my life" becomes a submit button. Replace the `WALK` loop with:

1. Raise `test.setTimeout` to `300_000`.
2. At `/start/stop/`: expect the heading "When could you stop working?". Read the CLI's FI with
   `scratchTraj(server.traj, server.home, ["fi", "--scenario=My plan", "--as-of", "2026-11-30", "--horizon",
   "2053-12-31"])` (`browser/scratch-cli.ts`; the server's params are in `serve-no-ledger.ts`), compute the expected
   default with `fiStopAge`/`stopDefault` imported from `../src/lib/view/start/stop` (fallback 60 when unreachable),
   and `expect(page.locator("#stop-age")).toHaveValue(String(expected))`. Expect the hint "Nobody in your plan earns
   from work, so nothing stops at this age." (this plan has no income).
3. At 1280 select `60` (`selectOption`) and expect the picture (`aside [data-stop-timeline]`) to contain
   "Stop at 60 · Jun 2063" (default holder born 2003-06). At 360 keep the default and expect the strip
   (`[data-start-strip]`) to contain "Stop at {expected} · ".
4. Screenshot `start/{width}/stop.png`; `focusPointProblems` must be `[]`; `expectNoSideScroll` at 360.
5. Click the button "See my life"; `toHaveURL(/\/start\/life\/$/, { timeout: 120_000 })`.
6. `scratchTraj(... ["scenario", "show", "My plan"])`: the household anchors hold the chosen age, and the
   `stop-work` date is the one the page shows: expect `[data-life-timeline]` to contain
   `"Stop at {age} · " + formatMonth(on)`.
7. Expect the link "Open my Dashboard"; screenshot `start/{width}/life.png`; `focusPointProblems` `[]`;
   `expectNoSideScroll` at 360.
8. Click "Open my Dashboard"; expect the URL to be the server's `/` and to stay there (no redirect to `/start/`).

The hosted Demo's existing page sweep (`browser/hosted.e2e.ts` reads every route) covers Stop and Your life read-only
at both widths without an edit.

---

## 8. Resume and entry points: what PR 12 changes

Checked against `src/lib/view/start/route.ts` and `setup.ts`:

- `stepDone("stop")` is already `hasStopWork(plan.document)`; once Stop saves, `startRoute` answers `/`,
  `doneSteps` returns every step (Tax only with income), and `startRedirect` sends `/` nowhere. **No change.**
- Your life is reachable at `/start/life/` before and after the setup is complete; `StartGate` moves only `/` and
  `/start/`. **No change.**
- The first-plan links (`ONE_PLAN_MVP`) already go to `/start/you/`. **No change.**
- The only route change is `src/routes/start/stop/+page.svelte` rendering `StartStopPage`.

---

## 9. Docs

ADR 0053, after the "Back and Next never write in this PR." bullet, add:

> - **Stop and Your life (PR 12).** Stop asks one stop age, the holder's, as a select from the first age whose stop
>   month has not passed to one below their life expectancy. Its default is the stored age, else the first age at or
>   after the CLI's FI date (`fi.ages` of `me`, moved to the next birthday when that birthday's month is before the FI
>   month), else 60. A partner stops the same month, as the `stop-work` Milestone ends every earned income. Stop has no
>   Skip, because the setup is complete only once that Milestone exists. Your life draws the stored answers and the
>   CLI's figures only: the timeline from Today to the last adult's life end with the stop month, the earliest stop
>   and any run-out, then the Work, Spending, Have & owe and Tax pictures of the earlier steps, and "Open my
>   Dashboard" to `/`.

`GLOSSARY.md`, beside **Start screen**:

> **Stop age**:
> The holder's age at which the setup's plan stops earned income: the `stop-work` Milestone, anchored to the end of
> the holder's birth month in that year. One per household; a partner's work stops the same month.
> _Avoid_: retirement age, FI age

---

## 10. What the CLI cannot give today (designed around; file as issues, no CLI change in this PR)

1. **No per-person stop age.** `stopAge` anchors `stop-work` to `me`, and one Milestone ends every earned income.
   Designed around: one household stop; the partner's age at that month is shown. Issue: "setup: a partner's own stop
   age (one Milestone per earner)".
2. **No age at a Milestone date.** Neither `projection run` nor `scenario show` states a person's age at `stop-work`.
   Designed around: `ageAtMonthEnd` on the stated dates. Issue: "cli: state each person's age at each Milestone".
3. **`fi` states the age at the FI date, not a stop age.** Designed around with `fiStopAge` (next birthday whose month
   is not before the FI month).
4. **No "does this stop age last?" read before a save.** `fi` ignores the stop age, and `runsOut` is for the stored
   plan only. Designed around: while typing, the page compares the chosen month with the FI month (`earlyWarning`, the
   dashed free segment); the CLI's `runsOut` decides after Next.
5. **`fi` refuses a horizon past 2100** (`invalid_input` on `--horizon`). `horizonOf` already leaves dependents out;
   a refused `fi` read falls back to 60 on Stop.
