---
status: accepted
---

# Cash flow reads Reporting years and the months of one

Cash flow shows the Annual roll-up that holds the Viewing date ([ADR 0033](0033-the-viewing-date-is-one-month-in-the-address.md)), a year that starts on the As-of's anniversary. A person reads a year from January, or from the month their pay or tax year starts, and wants to see its months ([#932](https://github.com/trajectonomics/trajectonomics/issues/932)). `traj` now states both: `projection run --breakdown-years --breakdown-months <first|all|YYYY> --year-start <1-12>` ([cli ADR 0086](../../../cli/docs/adr/0086-projection-run-breaks-cash-flow-into-reporting-years-and-the-months-of-one.md), [sim ADR 0034](../../../../packages/core/sim/docs/adr/0034-a-cash-flow-breakdown-per-reporting-year-and-reporting-month.md)). The top bar picks the plan, the Viewing date picks where you stand, and this ADR adds how long a span you look at.

## Decision

> Cash flow shows the **Reporting year** or the **Reporting month** that holds the Viewing date, chosen by a Year / Month control kept in the address as `?cash=month`. The Annual roll-up leaves this page. The Snapshot holds every Reporting year from January and the months of the first one. Anything else (another year's months, or another year start) is one `traj` read through `POST /breakdown`, kept in the tab. The hosted Demo has January only, with each year's months as a static file. "Year starts in" is a per-viewer setting on Settings → Display. The page computes no figure.

```text
Cash flow                    Where money goes →  [Year|Month]  [Nov ▾][2026 ▾]
                                                24.5k THB left over  Nov 2026
 Month view:   ▁ . . . . . . . . ▇ █ █          one column per month, Nov marked
               J F M A M J J A S O N D
 1 Nov 2026 to 30 Nov 2026.
 [ flow diagram of Nov 2026 ]  [ its lines table ]
```

### 1. Year and Month, against the Viewing date

- **Year** is the Reporting year that holds the viewing month (`cashflowYears`, `cashflowYearTotals`), drawn as today: the focus bar, the flow diagram and the table.
- **Month** is the viewing month's `cashflowMonths` and `cashflowMonthTotals` rows. Its focus point is a strip of the Reporting year's twelve months on one scale with the viewing month marked and its left over written large; under it, that month's flow diagram and table.
- **The granularity is in the address.** `?cash=month`; absent, or any other value, is Year. A link opens what its sender saw, `withSearch` already keeps it on every link, and no storage is needed.
- **The Annual roll-up is gone from this page only.** The main run keeps `--breakdown`: Custom charts, the asset cards and the navigation's `hasCashflow` read it. Plan, Year by year and Compare keep roll-ups.
- **Which span, by side.** `end` is the month of `runsOut.date`, or of `horizon` when the plan lasts.

| Viewing month | Year view | Month view | Sentence added under the focus |
|---|---|---|---|
| inside the plan | the year holding it | that month | none |
| before the plan's first day | first year | first month | "Mar 2025 is before the plan starts, so this is its first year." (or "first month.") |
| after `end`, plan ran out | last year | run-out month | "The plan runs out on 1 Feb 2053, so this is its last year." (or "last month.") |
| after `end`, otherwise (a guard) | last year | last month | "The plan ends on 31 Dec 2053, so this is its last year." (or "last month.") |

- **The span line.** Under every focus: "1 Jan 2027 to 31 Dec 2027.", from the span's own `from` and `to`, ending ", a partial year." or ", a partial month." when `partial`. A side sentence comes before it in the same paragraph. The roll-up sentence ("Mar 2031 is in the year from …") is removed.
- **A partial span is shown as it is.** The Demo's As-of is 31 Oct 2026, so the default Year view is 31 Oct to 31 Dec 2026 and the month Oct 2026 is one day with nothing in it. A span with no lines draws no diagram and no table, and says "No money moves on these days." after the span line. The page never jumps to another span.
- **A year's name** in words: `2027` when the year starts in January, else "Apr 2027 to Mar 2028". The focus question is "Where does your money go in {name}?", and for a month "… in Nov 2026?".

### 2. Year start and the Snapshot

- **The Snapshot is always January.** `planProjections` adds `--breakdown-years --breakdown-months first --year-start 1` to the run it already makes, after `--breakdown`. No new `traj` process and no new `reads` key. The What-if projection read (`plannedWhatIfReads`) takes the same flags.
- **Measured on the Demo** (current `main`, 2026-11-29): the four runs add 87,437, 74,669, 88,044 and 83,811 bytes, 333,961 in all, on 2,202,017 (+15%), and about 0.1 s each. `dashboard.bin` grows by about 0.45 MB (base64). The Demo snapshot is gitignored ([ADR 0021](0021-the-demo-snapshot-is-generated-at-build-and-not-committed.md)), so no size limit applies; the 1 MiB figure in #932 is stale.
- **A viewer on another year start reads on demand.** Both views then come from `POST /breakdown`, whose answer for a start other than January also states the years. One read is about 150 to 210 KB and 0.4 to 0.8 s.
- **Effective year start** = `isDemo(search) ? 1 : preferences.yearStart`. So `?demo=1` and the hosted Demo are January. On the loopback `?demo=1` with another setting, the page adds "The demo shows years from January."
- **Only Cash flow reads the setting.** Tax stays on the Levy's tax year; Reports, Custom charts and What-if stay on January.

### 3. The loopback route

`POST /breakdown` reads and writes nothing, as `POST /what-if` does ([ADR 0010](0010-the-what-if-session-reads-through-traj-on-loopback.md)).

- **Guards.** The editor's `admit`: `refuseEdit` (POST, Host, Origin, session token, `application/json`, a Snapshot ready, one request at a time) and the 1 MiB cap. It shares the busy flag, so an Edit or a read that overlaps gets 409 `edit_running`.
- **Request**, strict: `{ "plan": string, "yearStart": 1..12, "year": 1000..9999 }` (`planName`, integers).
- **Closed world**, checked in this order against the held Snapshot: a Snapshot is held (else 409 `not_ready`); `plan` is in `held.params.scenarios` (400 `unknown_plan`); `year` is from `reportingYearOf(monthOf(held.params.asOf), yearStart)` to `reportingYearOf(monthOf(held.params.horizon), yearStart)` (400 `invalid_breakdown_year`, "Reporting years run from 2026 to 2053."); `held.reads.projections[plan]` succeeded (409 `no_projection_read`). A body that is not JSON, nests too deep or fails the schema is 400 `invalid_breakdown`.
- **The argv**, from one pure function `breakdownRead(params, plan, yearStart, year)`, Carry-in on stdin as `carryInFor: [plan]`:

```text
projection run --scenario=<plan> --as-of <asOf> --horizon <horizon> [--carry-in -]
  [--breakdown-years]            only when yearStart is not 1
  --breakdown-months <year> --year-start <yearStart> --json
```

- **Answer.** `{ "ok": true, "breakdown": Read<ProjectionRun> }` with status 200; a failed `traj` run is that Read with `ok: false`, which the page shows with `ReadView`. A refusal is `{ "ok": false, "error": ErrorBody }`. A successful run whose `scenario.effectiveContentHash`, `asOf` or `horizon` differs from the held projection is `{ ok: false }` with 200 `breakdown_of_another_plan`, "The plan changed since these figures were read. Reload the Dashboard."
- A run-out year needs no refusal: the page asks only for the year of a month it has clamped to `end`. A later year inside the range answers empty month tables.

### 4. The tab's cache and the hosted twin

- **Cache.** `src/client/breakdown-reads.svelte.ts`, keyed `JSON.stringify([plan, yearStart, year])`. It calls `breakdownReads.clear()` on every publish of `snapshotLoader` (a load, a reread, an Edit's new Snapshot), and a reply that began before a clear is dropped. A reload of the tab forgets all. Nothing goes to storage.
- **One request at a time.** Requests queue behind each other; a queued one that is no longer the latest asked for is dropped unsent. A busy answer is retried after 400, 800, 1600 and 3200 ms, then fails with "The Dashboard is busy with another request."
- **Transport.** `src/client/breakdown-remote.ts` (loopback) posts the request. On `?demo=1` it sends nothing: "The demo holds the months of the first year only. Open your own plan to read another year.", with no retry. With no token yet it answers `waiting`.
- **Hosted files.** `demo/breakdown/<plan>/1/<year>.json`, each the loopback's own answer body for `yearStart` 1, one for every year in that plan's `cashflowYearTotals`. Served at `/demo/demo/breakdown/…`.
- **Who writes them.** The `demo` task, from the same scratch ledger (`scripts/demo-breakdown.ts`, called by `runDemo` only when `scripts/demo.ts` passes a folder), into `apps/web/demo-breakdown/` (gitignored, a `demo` output). `build:hosted` then runs `scripts/hosted-breakdown.ts`, which copies it to `dist-hosted/demo/breakdown/`. It is **not** under `public/`, so the loopback `dist/` and `dashboard.bin` never hold it.
- **Cost.** 112 files, 10.5 MB (0.85 MB gzipped), 75 to 128 KB and 6 to 9 KB gzipped each; one visit fetches only the years it opens. About 55 s of `traj` runs one at a time, so run them through the existing pool of 4.
- **Twin.** `src/hosted/breakdown-remote.ts` sends one `GET` of `${HOSTED_BASE}/demo/breakdown/…`, the plan name through `encodeURIComponent` (one template, so no string it ships starts with `/breakdown`, which `hosted-build.test.ts` scans for); a missing or unreadable file fails with a retry. It holds the one `fetch(` a twin may hold: `overrides.test.ts` allows exactly one in that file and still forbids any write path name. The cache module is shared by both builds.
- **The setting on hosted** is switched off by the Fence (its id, `year-start`, is on no read list), so the hosted Demo is January with no code of its own.

### 5. The interface

- **The control.** The existing `SegmentedControl` (native radios, arrow keys), `name="cash"`, legend "View by", options "Year" and "Month". In the header's `viewing` snippet, before the month picker, so the order is: "Where money goes →", Year | Month, picker. `print:hidden`. At 360 px the right side wraps under the title. The Fence keeps `input[type="radio"][name="cash"]` on.
- **The month strip** (`MonthStrip.svelte`) is a picture inside the `aria-hidden` focus visual, so it holds no control; the month picker is how a month is chosen.
  - Twelve slots in Reporting-year order, `grid-cols-12 gap-0.5`, columns `h-28`, a three-letter month under each. A slot the plan states no month for is empty with a dotted baseline and a muted name.
  - A column stacks, from the bottom: tax, spending, saving (`bg-accent/20`), left over (`bg-accent`). A month with a non-zero `unmet` draws money in (`bg-success`) with the unmet part outlined on top (`border-2 border-accent`), as `CashflowBar` does. Print uses `CashflowBar`'s print classes.
  - All columns share one scale from zero: the tallest column is full height. Heights are `toChartNumber` of the CLI's strings, floored at 0, for drawing only; a refund month's negative tax draws nothing.
  - The viewing month has a bold name and a 2 px accent underline, which prints. Each column's `title` states its month, money in and left over (or unmet) exactly, and is absent when amounts are hidden.
  - The focus point's `sr` snippet is a table of the stated months: Month, Money in, Left over, Unmet, as `Money`.
- **Above the strip**, as Year view lays out its answer: the `FocusAnswer` (left over, or unmet with "short"), the word, and the month ("Nov 2026").
- **Loading** replaces the focus and body with `<p role="status">` "Reading 2028…" in a `min-h-[300px]` box. `waiting` says "Waiting for traj…". A failure is a bordered `role="alert"` with the message and, when it may be retried, a "Try again" button (`data-breakdown-retry`, kept on by the Fence). A failed Read uses `ReadView`, label "Cash flow of {plan}, {year}".
- **What-if.** The panel compares the shown span only when the lens's run states it: in Year view, when the year start is January, the year of the same number; in Month view, the month of the same `YYYY-MM`. The baseline is the same span of the Snapshot's run. Otherwise the panel says "This what-if compares calendar years, and the months of 2026." with the lens run's first year.
- **Print** prints the view on screen, with the span line; ADR 0033's "Viewing …" header is unchanged.
- **Older figures** with no `cashflowYearTotals` table show the page's empty state, "No cash flow for {plan}": "These figures hold no yearly breakdown. Write them again with this version of traj."

### 6. "Year starts in"

- A native select on Settings → Display (`YearStartSelect.svelte`, `id="year-start"`), labelled "Year starts in", options January to December, with one line under it: "Cash flow groups its years from this month."
- `traj.yearStart` in localStorage, `"1"` to `"12"`; absent or anything else is 1. `parseYearStart(raw: string | null): number` and `serializeYearStart(month: number): string` in `src/lib/view/preferences.ts`; `preferences.yearStart` and `setYearStart` in `preferences.svelte.ts`, read in `sync()`.
- It is a per-viewer convenience: never in the address, a plan or the ledger.

## Where the code goes

Paths are under `apps/web/src/` unless they say otherwise.

### The contract

`lib/contract/projection-reporting.ts` holds six strict row schemas, one per table, with every field `traj schema projection run --json` states. `projectionRun` gains `yearStart: integer.optional()`.

| Table | Fields before the shared ones | Shared ones |
|---|---|---|
| `cashflowYears`, `cashflowMonths` | | the `group`, `id`, `account`, `category`, `amount` and optional `entry` of `cashflowRow` |
| `cashflowYearTotals`, `cashflowMonthTotals` | | the `total` and `amount` of `cashflowTotalRow` |
| `cashflowYearTransfers`, `cashflowMonthTransfers` | | `flow`, `source`, `target`, `amount`, `unmoved` |
| every one of the six | `year` (integer), `from`, `to`, `partial`; the month tables also `month` (`YYYY-MM`) | |

### Pure modules

| File | Holds |
|---|---|
| `lib/snapshot/breakdown.ts` | `SNAPSHOT_YEAR_START = 1`, `snapshotBreakdownFlags()`, `reportingYearOf(month, yearStart)` (the month's year when its month number is at least `yearStart`, else the year before), `breakdownRequest`, `BreakdownRequest`, `breakdownYearRange`, `breakdownRead`, `breakdownAnswer`, `BreakdownReply` |
| `lib/view/cashflow/span.ts` | `CashflowSpan`, `yearSpans(run)` and `monthSpans(run)` (one span per year or month of the totals table, in the CLI's order), `yearName(year, yearStart)` |
| `lib/view/cashflow/at.ts` | `cashflowAt` and `cashflowSource` |
| `lib/view/cashflow/month-strip.ts` | `monthStrip` |
| `lib/view/viewing-date/words.ts` | `sideSentence` gains a last argument `unit: "year" \| "month"`, which only the `cashflow` page reads; `spanSentence(from, to, partial, unit)` |

```ts
interface CashflowSpan {
  key: string                 // "2027", or "2027-03" for a month
  year: number; month: string | null
  from: string; to: string; partial: boolean
  lines: readonly CashflowLine[]; totals: readonly CashflowTotal[]
}
// The span of one view. `rows` states the years or months; `plan` is the Snapshot's run.
cashflowAt(rows: ProjectionRun, plan: ProjectionRun, view: "year" | "month", month: string):
  { span: CashflowSpan; side: Side } | null
// Where the rows come from.
cashflowSource(plan: ProjectionRun, name: string, view: "year" | "month", month: string, yearStart: number):
  { kind: "snapshot" } | { kind: "read"; request: BreakdownRequest }
// Twelve slots from `${year}-${yearStart}`. A height is 0 to 1 of the tallest column.
monthStrip(months: readonly CashflowSpan[], year: number, yearStart: number, shown: string, currency: string, hidden: boolean):
  readonly { month: string; name: string; stated: boolean; marked: boolean; title: string | null
    segments: readonly { key: "tax" | "spending" | "saving" | "left over" | "came in" | "short"; height: number }[] }[]
```

- `shownMonth` is `month` clamped to `monthOf(plan.asOf)` … `end`. Both functions use it.
- `cashflowSource`: `snapshot` when `yearStart` is 1 and either the view is Year or `monthSpans(plan)` holds `shownMonth`. Otherwise `read`, with `year: reportingYearOf(shownMonth, yearStart)`.
- `cashflowAt`, Year: `periodFor(yearSpans(rows), month, plan.runsOut?.date ?? null)`. Month: the span of `monthSpans(rows)` whose `month` is `shownMonth`; `side` is `before` when `month` is before the As-of month, `ranOut` or `after` when it is after `end`, else `in`. `null` shows "No year to show" or "No month to show".
- In Year view with a start other than January, any finished read of the same plan and start serves every year (`doneFor`), because it states them all.
- `CashflowLine` becomes the `Pick` of a row's `group`, `id`, `account`, `category`, `amount` and `entry`, and `CashflowTotal` the `Pick` of `total` and `amount`, so `flowOf`, `sectionsOf` and `pickedKey` (now keyed by `span.key`) serve spans and roll-ups alike. `rollupsOf` stays for the asset cards; `yearLabel` and its tests go. A Reporting span states no ages, so the diagram is labelled "Cash flow, {name}" and the What-if panel's intro is "The cash flow of {name} with the session's changes."

### The client

```ts
// lib/snapshot/breakdown.ts: what a transport answers.
type BreakdownReply =
  | { kind: "read"; read: Read<ProjectionRun> }
  | { kind: "busy" } | { kind: "waiting" }
  | { kind: "failed"; message: string; retry: boolean }
// client/breakdown-remote.ts and its twin.
fetchBreakdown(request: BreakdownRequest, token: string | null, search: string): Promise<BreakdownReply>
// client/breakdown-reads.svelte.ts
type BreakdownEntry =
  | { status: "loading" } | { status: "waiting" }
  | { status: "done"; read: Read<ProjectionRun> }
  | { status: "failed"; message: string; retry: boolean }
class BreakdownReads {
  constructor(transport = fetchBreakdown, wait = sleep)
  entry(request): BreakdownEntry | undefined
  doneFor(plan: string, yearStart: number): Read<ProjectionRun> | null   // successful reads only
  load(request, token, search): Promise<void>
  retry(request, token, search): Promise<void>
  clear(): void
}
```

The loopback transport answers `busy` for 409 `edit_running`; the server's own message, with a retry, for any other refusal; "The Dashboard could not read the answer." for a body that does not parse; and "The Dashboard could not reach traj. Try again." when the request fails. `load` records the wanted key first, returns when an entry exists, and asks again only for a `waiting` entry once the token is set, so an `$effect` cannot loop.

## Slices, in build order

Each is one pull request of about 400 changed lines that leaves `main` green: `apps/web` lint, typecheck, the touched tests and the browser checks it names.

### 1. The figures reach the Snapshot

- **Files:** `lib/contract/projection-reporting.ts`, `projection-tables.ts`, `projection-run.ts`; `lib/snapshot/breakdown.ts` (the constant and the flags only), `stage-two-projections.ts`; `lib/what-if/argv.ts`; `lib/view/reports/table-reporting.ts`, `tables.ts`.
- **Reports labels:** "Cash flow by calendar year", "Calendar year totals", "Calendar year transfers", "Cash flow by month, first year", "Month totals, first year", "Month transfers, first year"; columns keyed as `traj` names them.
- **Tests:** the argv pins in `stage-two.test.ts` and `argv.test.ts`; `projection-run.test.ts` parses `apps/cli/src/projection/fixtures/run-reporting.output`; `reports/tables.test.ts`; `scripts/contract.test.ts` parses `--breakdown-years --breakdown-months all --year-start 4`.
- The pull request states the Demo size before and after.

### 2. Year view

- **Files:** `lib/view/cashflow/span.ts`, `at.ts` (`cashflowAt`, Year only), `cashflow.ts`, `focus.ts` (`cashflowFocusView(span, name, currency, hidden)`); `viewing-date/words.ts`; `view/what-if/cashflow.ts` (`cashflowTriples(whatIfSpan, baselineSpan | null)`); `CashFlowFocus`, `CashFlowBody` (with the no-lines sentence), `CashFlowTable` (caption "Each line of the year"), `CashFlowView`, `CashFlowWhatIf`; delete `year.ts`, `year.test.ts` and `rollupSentence`; GLOSSARY "Cash flow" names a Reporting year or month.
- **Tests:** `at.test.ts` on the Demo (`base` at `2025-03` before, `2026-10` and `2027-10` in; `retire-early` at `2053-03` ran out, year 2053); `words.test.ts`, the focus and view tests and their fixtures; `what-if.test.ts` and `figure-pages.svelte.test.ts`.
- **Browser:** `flow-labels.ts` patches the `cashflowYears` rows of 2026; `ANSWERS["/cash-flow/"]` becomes "Where does your money go in 2026?", "49.1k THB left over.", "180k THB coming in."; `cash-flow-viewing.e2e.ts` expects "1 Jan 2030 to 31 Dec 2030." at `?at=2030-06`, and 2031 after the picker; every `flow-label-*` and `long-flows` check passes.

### 3. The route

- **Files:** the rest of `lib/snapshot/breakdown.ts`; `lib/edit/guard.ts` (`BREAKDOWN_PATH`), `lib/edit/failure.ts` (the new codes); `apps/web/scripts/serve-breakdown.ts`, `serve-edit-answer.ts` (`readBreakdownBody`), `serve-editor.ts` and `serve-edit.ts` (`breakdown`), `serve.ts`, `hosted-build.test.ts` (the path list).
- **Tests:** `breakdown.test.ts` (both argv forms, a plan name that starts with a space, `reportingYearOf("2026-03", 4)` is 2025, the range); `serve-breakdown.test.ts` (every guard refusal and each refusal above, in order); `serve-breakdown-run.test.ts` on the workspace `traj` (one year's months, years stated for start 4 only, the held Snapshot unchanged, an edited plan refused).

### 4. The Demo files

- **Files (`apps/web/`):** `scripts/demo-breakdown.ts`, `demo-run.ts`, `demo-generate.ts`, `demo.ts`, `demo-snapshot.ts` (the folder constant), `hosted-breakdown.ts`; `.gitignore`; `turbo.json` (`demo` outputs `demo-breakdown/**`); `package.json` (`build:hosted`).
- **Tests:** the files match each plan's years; each parses with `breakdownAnswer` and holds no scratch path; two runs write the same bytes; `hosted-build.test.ts` allows only `demo/snapshot.json` and `demo/breakdown/**`, and the loopback `dist/` holds no breakdown file.

### 5. The tab's read

- **Files:** `client/breakdown-remote.ts`, `client/breakdown-reads.svelte.ts`, `hosted/breakdown-remote.ts`, `hosted/overrides.json`, `hosted/overrides.test.ts`; an amendment to [ADR 0028](0028-the-hosted-demo-is-a-second-build-target-with-no-edit-client.md) for the one `GET` twin, and the same sentence in `apps/web/AGENTS.md` rule 4.
- **Tests:** one request per key; a stale queued key is never sent; a reply after `clear` is dropped; the busy waits; `waiting` then a token; `?demo=1` sends nothing; the twin's address and its failure.

### 6. The months, pure

- **Files:** `lib/view/cashflow/at.ts` (Month and `cashflowSource`), `month-strip.ts`; `MonthStrip.svelte`, `MonthFocus.svelte`. No page uses them yet.
- **Tests:** `month-strip.test.ts` (twelve slots, a partial first year, the run-out month's outline, one scale, no title when hidden); `at.test.ts` months (`2026-10` has no lines, `2026-11` comes from the Snapshot, `2030-06` asks for 2030, `retire-early` past the end gives Feb 2053); both components render, with the `sr` table.

### 7. Month view

- **Files:** `components/cashflow/CashFlowSpanView.svelte` (the source, the `$effect` that loads, the loading and failure states, then focus and body), `GranularityControl.svelte`; `CashFlowView`, `CashFlowTable` (caption "Each line of the month" in Month view), `CashFlowWhatIf`; `CashFlowPage` (`cash`, `onCash`); the route (`queryParam("cash", "")`, `setQueryParam("cash", value === "month" ? "month" : "")`); `client/hosted-fence.ts` (two selectors). The year start passed is `SNAPSHOT_YEAR_START`.
- **Tests:** a component test per state (Snapshot, loading, waiting, failed with and without retry, failed Read, no lines).
- **Browser:** `?cash=month&at=2026-11` is headed "Where does your money go in Nov 2026?" with "24.5k THB left over.", has one focus point, no horizontal scroll at 360 px in both themes, and prints within 1032 px; `?cash=month&at=2030-06&demo=1` shows the demo sentence; hosted, the same month fetches `breakdown/base/1/2030.json`, shows Jun 2030, and every request is a `GET` under `/demo/`.

### 8. Year starts in

- **Files:** `lib/view/preferences.ts`, `client/preferences.svelte.ts`, `components/shell/YearStartSelect.svelte`, `DisplaySettingsPage.svelte`, `CashFlowPage.svelte` (the effective year start and the demo note), `lib/format/date.ts` (full month names).
- **Tests:** parse and serialize; the settings page; `at.test.ts` with start 4 (`2026-03` asks for 2025, also in Year view) and 11 (the one-day first year); `yearName`; under start 4 the What-if panel says its sentence in Year view and compares a first-year month.
- **Browser:** a stored `traj.yearStart` is ignored on `?demo=1`, with the note; hosted, the select is disabled with the Fence's title.

## Considered Options

- **Keep the Annual roll-up as the Year view.** Rejected: it ignores the year start, its months do not nest in it, and it needs a sentence to say which twelve months it is.
- **Month view as one month's diagram only.** Rejected: months look alike one at a time; the lumpy ones (a settlement, a partial month, a run-out) show only side by side.
- **Month view as twelve diagrams, or a table first.** Rejected: twelve ribbons do not fit 360 px, and a table is not a picture.
- **Clickable columns.** Rejected for now: the focus visual is `aria-hidden`, and the picker already chooses the month.
- **The granularity as a stored preference.** Rejected: a link or a print would show another view to another person. A separate route was rejected too: it is one question at two lengths.
- **Read all twelve year starts into the Snapshot.** Rejected: about 4.5 MB more on the Demo and 44 more `traj` runs, for a setting most people set once.
- **A separate Read for the breakdown.** Rejected: it repeats the annual and tax tables (48 to 94 KB a plan) and adds a run.
- **A year start on `traj dashboard`, or sent to `POST /reread`.** Rejected: one viewer's taste would reread the whole Snapshot and change it for every tab.
- **`GET /breakdown` with a query.** Rejected: a same-origin GET carries no Origin to check; one guard for every route is simpler to trust.
- **Hosted files for every year start.** Rejected: about 1,344 files, 125 MB and 11 minutes of build.
- **Hosted files in `public/`, or trimmed to the month tables.** Rejected: `public/` puts 10 MB into `dashboard.bin`; a trimmed file is no longer a Read of what `traj` answered.

## Consequences

- Every figure is a row of a `traj` answer, found by year or month ([ADR 0002](0002-the-cli-is-the-only-source-of-figures.md)).
- The default view late in a Reporting year is a short, partial year. The span line says so.
- Past months show the plan's first span, not what was recorded: no read states a past cash flow in these sections.
- `POST /breakdown` ships in the `traj dashboard` binary ([cli ADR 0046](../../../cli/docs/adr/0046-traj-dashboard-edits-scenarios-on-loopback.md)). While it runs, an Edit waits its turn as a 409.
- A checkout dashboard needs a `traj` that knows the new flags.
- A ledger change made in a terminal that leaves the plan as it is can show in an on-demand year before the Snapshot is reloaded; the hash check catches only a changed plan.
- This supersedes ADR 0033's Cash flow row, its roll-up and Cash flow side sentences, and its last consequence. The rest of ADR 0033 stands.
