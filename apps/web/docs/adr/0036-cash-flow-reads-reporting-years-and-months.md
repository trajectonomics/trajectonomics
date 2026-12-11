---
status: accepted
---

# Cash flow reads Reporting years and the months of one

Cash flow shows the Annual roll-up that holds the Viewing date ([ADR 0033](0033-the-viewing-date-is-one-month-in-the-address.md)), a year that starts on the As-of's anniversary. A person reads a year from January, or from the month their pay or tax year starts, and wants to see its months ([#932](https://github.com/trajectonomics/trajectonomics/issues/932)). `traj` now states both: `projection run --breakdown-years --breakdown-months <first|all|YYYY> --year-start <1-12>` ([cli ADR 0086](../../../cli/docs/adr/0086-projection-run-breaks-cash-flow-into-reporting-years-and-the-months-of-one.md), [sim ADR 0034](../../../../packages/core/sim/docs/adr/0034-a-cash-flow-breakdown-per-reporting-year-and-reporting-month.md)). The top bar picks the plan, the Viewing date picks where you stand, and this ADR adds how long a span you look at.

## Decision

> Cash flow shows the **Reporting year** or the **Reporting month** that holds the Viewing date, chosen by a Year / Month control kept in the address as `?cash=month`. The Annual roll-up leaves this page. The Snapshot holds every Reporting year from January and the months of the first one. Anything else (another year's months, or another year start) is one `traj` read through `POST /reread`, as a Market path is read ([ADR 0020](0020-the-chance-page-lists-every-future-and-opens-one-year-by-year.md)), kept in the tab. The hosted Demo has January only, with each year's months as a static file. "Year starts in" is a per-viewer setting on Settings → Display. The page computes no figure.

```text
Cash flow                    Where money goes →  [Year|Month]  [Oct ▾][2026 ▾]
                                                24.5k THB left over  Nov 2026
 Month view:   . . . . . . . . . . ▇ █        one column per month, Nov marked
               J F M A M J J A S O N D
 Oct 2026 has one day left in the plan, so this is Nov 2026. 1 Nov 2026 to 30 Nov 2026.
 [ flow diagram of Nov 2026 ]  [ its lines table ]
```

### 1. Year and Month, against the Viewing date

- **Year** is the Reporting year that holds the viewing month (`cashflowYears`, `cashflowYearTotals`), drawn as today: the focus bar, the flow diagram and the table.
- **Month** is the viewing month's `cashflowMonths` and `cashflowMonthTotals` rows. Its focus point is a strip of the Reporting year's twelve months on one scale with that month marked and its left over written large; under it, that month's flow diagram and table.
- **The granularity is in the address.** `?cash=month`; absent, or any other value, is Year. A link opens what its sender saw, `withSearch` already keeps it on every link, and no storage is needed.
- **The Annual roll-up is gone from this page only.** The main run keeps `--breakdown`: Custom charts, the asset cards and the navigation's `hasCashflow` read it. Plan, Year by year and Compare keep roll-ups.
- **Which span, by side.** `end` is the month of `runsOut.date`, or of `horizon` when the plan lasts.

| Viewing month | Year view | Month view | Sentence under the focus |
|---|---|---|---|
| inside the plan | the year holding it | that month | none |
| before the As-of month | first year | the As-of month | "Mar 2025 is before the plan starts, so this is its first year." (or "first month.") |
| after `end`, plan ran out | last year | run-out month | "The plan runs out on 1 Feb 2053, so this is its last year." (or "last month.") |
| after `end`, otherwise (a guard) | last year | last month | "The plan ends on 31 Dec 2053, so this is its last year." (or "last month.") |

- **An empty first month is skipped, in Month view only.** When the month the table gives is the As-of month, the Snapshot's span for it has no lines, and the next month is not after `end`, Month view shows the next month. The sentence is "Oct 2026 has one day left in the plan, so this is Nov 2026." (two days or more: "has 3 days left"), counted from the span's own `from` and `to`. For a viewing month before the As-of month it reads "Mar 2025 is before the plan starts. Oct 2026 has one day left in the plan, so this is Nov 2026." The picker and the address keep the person's month. Only this one month is skipped.
- **The span line.** Under every focus: "1 Jan 2027 to 31 Dec 2027.", from the span's own `from` and `to`, ending ", a partial year." or ", a partial month." when `partial`. A sentence from above comes before it in the same paragraph. The roll-up sentence ("Mar 2031 is in the year from …") is removed.
- **A partial year is shown as it is.** The Demo's As-of is 31 Oct 2026, so its default Year view is 31 Oct to 31 Dec 2026.
- **A year's name** (`yearName`): the year's number, `2027`, when the year starts in January. Otherwise the months of the span's own `from` and `to`: "Apr 2027 to Mar 2028", a year the plan cuts "Nov 2026 to Mar 2027", and one month alone "Oct 2026". `traj` heads the same year `cash flow 2026, 2026-11-15 to 2027-03-31 (partial)`: the name uses that span, because the number alone does not say where a non-January year starts. The focus question is "Where does your money go in {name}?", and for a month "… in Nov 2026?".

**An empty span** (`lines` is empty) is shown, never swapped for another. In order:

| Part | Shows |
|---|---|
| Focus answer | "0.00 THB" and "left over": the CLI's total and the run's `currency` |
| Year view picture | the bar's baseline "nothing in or out", and "0.00 THB in" |
| Month view picture | the month's name and the strip, drawn as always: this month's column has no segment and keeps its mark. With every month zero, every column is empty |
| Screen reader heading | "Where does your money go in Dec 2026? 0.00 THB left over. From 0.00 THB coming in." |
| Under the focus | the sentence (if any) and the span line |
| Body | "No money moves on these days." No diagram, table or refund note |
| What-if panel | as for any span |

### 2. Year start and the Snapshot

- **The Snapshot is always January.** `planProjections` adds `--breakdown-years --breakdown-months first --year-start 1` to the run it already makes, after `--breakdown`. No new `traj` process and no new `reads` key. The What-if projection read (`plannedWhatIfReads`) takes the same flags.
- **Measured on the Demo** (`main`, 2026-11-29): the four runs add 87,437, 74,669, 88,044 and 83,811 bytes, 333,961 in all, on 2,202,017 (+15%), and about 0.1 s each. `dashboard.bin` grows by about 0.45 MB (base64). The Demo snapshot is gitignored ([ADR 0021](0021-the-demo-snapshot-is-generated-at-build-and-not-committed.md)), so no size limit applies; the 1 MiB figure in #932 is stale.
- **A viewer on another year start reads on demand.** Both views then read live, and the answer also states the years. One read is about 150 to 210 KB and 0.4 to 0.8 s.
- **Effective year start** = `isDemo(search) ? 1 : preferences.yearStart`. So `?demo=1` and the hosted Demo are January. On the loopback `?demo=1` with another setting, the page adds "The demo shows years from January." The hosted Demo never shows that note, even with a stored `traj.yearStart`: its setting is fenced off and its year start is always 1, so there is nothing to explain.
- **Only Cash flow reads the setting.** Tax stays on the Levy's tax year; Reports, Custom charts and What-if stay on January.

### 3. The live read: a new key of `POST /reread`

It is the path read of ADR 0020 with another key, so it adds no route, no guard and no write path.

- **Schema.** `rereadSchema` (`apps/web/src/lib/edit/reread.ts`) gains `breakdown: breakdownRequest.optional()`, and its `refine` requires `path`, `addPlan` and `breakdown` each to be sent alone. `readReread` (`apps/web/scripts/serve-edit-read.ts`) parses with that schema and does not change. `breakdownRequest` is strict, as `pathRequest` is: `plan` (a string that passes `planNameShapeError`), `yearStart` (integer 1 to 12), `year` (integer 1000 to 9999).
- **Guards.** The editor's `admit`: `refuseEdit` (POST, Host, Origin, token, `application/json`, a Snapshot ready, one request at a time), the 1 MiB cap and the depth cap. A body that fails any of the schema is 400 `invalid_reread`.
- **Branch.** `rereadAnswer` in `createEditor` (`apps/web/scripts/serve-edit.ts`), beside `path` and before `paramsAfter`, returns `answerBreakdown(request, params, held, options.traj, options.records)` from `apps/web/scripts/serve-breakdown.ts`, shaped as `answerPath`. It changes nothing held, served or written.
- **Refusals**, checked in this order, each with the message a person reads:

| Check | Status, code | Message |
|---|---|---|
| no held Snapshot | 409 `not_ready` | "The Dashboard has no Snapshot yet." |
| `plan` not in `held.params.scenarios` | 400 `unknown_plan` | "The Snapshot holds no plan named {plan}." |
| `held.reads.projections[plan]` missing or failed | 409 `no_projection_read` | "The Snapshot holds no projection for {plan}. Reload the Dashboard." |
| `params.asOf` or `params.horizon` differs from `held.params`, or `params.carryIn` differs from whether the held read's `argv` holds `--carry-in` | 409 `breakdown_params_changed` | "The Dashboard now reads with other dates or Carry-in than these figures. Reload the Dashboard." |
| `year` outside `breakdownYearRange` | 400 `invalid_breakdown_year` | "Reporting years run from 2026 to 2053." |

`held.params` records no Carry-in, hence the `argv` test. The range is `reportingYearOf(monthOf(held.params.asOf), yearStart)` to the same of `horizon`. A year after a run-out is inside it and answers empty month tables.

- **The argv** comes from the **server's** `params`, as `answerPath`'s does: `breakdownRead(params, plan, yearStart, year)` returns `params.carryIn ? { argv, carryInFor: [plan] } : plainRead(argv)`, with

```text
argv = ["projection", "run", scenarioFlag(plan), ...projectionFlags(params),
        ...(yearStart === 1 ? [] : ["--breakdown-years"]),
        `--breakdown-months=${year}`, `--year-start=${yearStart}`, "--json"]
```

It runs with `runPlanned(traj, planned, projectionRun, records)`. A successful run is then compared with the held projection (`sameProjection`): `scenario.effectiveContentHash`, `asOf` and `horizon` must be equal, and (amended 2026-12-11, #1017) the `annual` table must be equal as stated, so account values recorded since the Snapshot — which leave the plan hash untouched — answer `breakdown_of_another_plan` instead of mixing two ledgers' figures.

- **Bodies.**

```text
request  { "breakdown": { "plan": "base", "yearStart": 4, "year": 2030 } }
200      { "ok": true, "breakdown": { "argv": [...], "ok": true, "data": ProjectionRun } }
200      { "ok": true, "breakdown": { "argv": [...], "ok": false, "error": ErrorBody } }     traj refused
200      { "ok": false, "error": { "code": "breakdown_of_another_plan", "exitCode": 1,
           "message": "The plan changed since these figures were read. Reload the Dashboard." } }
4xx      { "ok": false, "error": { "code": ..., "exitCode": 1, "message": ... } }
```

The four new codes join `SERVER_CODES` (`apps/web/src/lib/edit/failure.ts`).

### 4. The tab's cache, the transports and the hosted files

- **Cache.** `apps/web/src/client/breakdown-reads.svelte.ts`, keyed `JSON.stringify([plan, yearStart, year])`. Its module-level instance runs `snapshotLoader.subscribe(() => breakdownReads.clear())`, so every publish (a load, a reread, an Edit's Snapshot) forgets all, and a reply that began before a clear is dropped. Nothing goes to storage.
- **`load`** records the key as wanted, then returns if an entry exists, except a `waiting` entry once the token is set (so an `$effect` cannot loop). Otherwise it sets `loading` and chains onto one promise, so one request runs at a time. At its turn, and after each wait, a key that is no longer wanted has its entry deleted and is not sent. `retry` deletes the entry and calls `load`.
  - (2026-11-29) `wanted` is the one key last asked for, so a year paged past before its turn is never sent; one component loads (`CashFlowSpanView`). A Year view served by a held read (`doneFor`) calls no `load`, so a Month view's year still queued from just before is sent anyway: one extra read, accepted. `fetchDemoFile` also refuses a `file` that starts with `/`.
- **Busy** is ADR 0020's rule, **copied, not shared**: a 409 with code `edit_running` is asked again after `BUSY_WAITS_MS = [1000, 2000, 4000, 8000]` (five asks), then fails. A shared network helper would need a twin of its own. A test pins the two lists equal.
- **Loopback transport** (`apps/web/src/client/breakdown-remote.ts`), built as `post` in `path-reads.svelte.ts`, in this order:

| Case | Reply |
|---|---|
| `isDemo(search)`, nothing sent | failed, no retry: "The demo holds the months of the first year only. Open your own plan to read another year." |
| `token` is null, nothing sent | `waiting` |
| the request or `response.json()` throws | failed, retry: "The Dashboard could not reach traj. Try again." |
| the body fails `breakdownAnswer` | failed, retry: "The Dashboard could not read the answer to this year." |
| 409 `edit_running` | `busy`; after the last wait failed, retry: "The Dashboard is still busy with an Edit. Try this year again in a moment." |
| any other `ok: false`, `breakdown_of_another_plan` among them | failed, **no retry**, the server's message (that one tells the person to reload) |
| `ok: true` | `read` |

- **Hosted files.** `demo/breakdown/<plan>/1/<year>.json`, each the loopback's success body for `yearStart` 1, one for every year in that plan's `cashflowYearTotals` (`breakdownFiles(snapshot)`). Served under the hosted base: `HOSTED_BASE` + `/demo/breakdown/…` (today `/demo/demo/breakdown/…`). No file names the base itself.
- **Who writes them.** The `demo` task, from the same scratch ledger: `scripts/demo.ts` removes `apps/web/demo-breakdown/` (gitignored, a `demo` output) and passes it through `generateDemo` to `runDemo`, which calls `apps/web/scripts/demo-breakdown.ts` only when given a folder. `build:hosted` then runs `apps/web/scripts/hosted-breakdown.ts`, which copies it to `<out>/demo/breakdown/` (`TRAJ_WEB_OUT`, else `dist-hosted`). A missing folder or any missing file **fails the build** (exit 1, naming the first missing file and `bunx turbo run demo --filter=@trajectonomics/web`), as the Site's `copy-demo.ts` does. It is not under `public/`, so `dist/` and `dashboard.bin` never hold it.
- **Cost.** 112 files, 10.5 MB (0.85 MB gzipped), 75 to 128 KB and 6 to 9 KB gzipped each; a visit fetches only the years it opens. About 55 s of `traj` runs one at a time, so run them through `createPool()` (4).
- **Network exemption.** No twin gains a network call. `apps/web/src/client/browser.ts`, which both builds ship, gains:

```ts
/** A breakdown file of the hosted Demo, and no other address. */
export function fetchDemoFile(base: string, file: string): Promise<Response> {
  const root = `${base}${DEMO_BREAKDOWN_ROOT}`
  const url = new URL(`${root}${file}`, location.href)
  if (url.origin !== location.origin || !url.pathname.startsWith(root)) {
    return Promise.reject(new Error(`Not a Demo file: ${file}`))
  }
  return fetch(url, { method: "GET", cache: "no-store" })
}
```

`DEMO_BREAKDOWN_ROOT = "/demo/breakdown/"`, base-free, is in `apps/web/src/lib/snapshot/breakdown.ts`; `HOSTED_BASE` (`apps/web/src/hosted/overrides.ts`) stays the one place the base is written, so the paths cannot drift. The guard compares the **resolved** pathname, so a `..` segment (which `encodeURIComponent` leaves alone) cannot leave the folder. The twin `apps/web/src/hosted/breakdown-remote.ts` calls it as `` fetchDemoFile(HOSTED_BASE, `${encodeURIComponent(plan)}/1/${year}.json`) ``. The twin takes the same arguments as the loopback transport and **ignores `token` and `search`**: hosted `isDemo()` is always true and there is no token, so the loopback table's first two rows never apply to it. A rejection, a status other than 200 or a body that is not a successful answer is failed, retry: "The Dashboard could not load this year. Try again."
- **The test edit** (`apps/web/src/hosted/overrides.test.ts`): "keeps the one file that calls the network to a single fetch of the Demo snapshot" is renamed to name both GETs, expects `["fetch(", "fetch("]`, then stubs `globalThis.fetch` and checks that `fetchDemoFile(HOSTED_BASE, "base/1/2030.json")` makes one `GET` for `HOSTED_BASE` plus `/demo/breakdown/base/1/2030.json`, and that `fetchDemoFile(HOSTED_BASE, "../../reread")` and `fetchDemoFile(HOSTED_BASE, "//example.com/x")` reject with no second call. Its other tests do not change.
- **An ADR 0028 amendment is needed**, because that ADR says `browser.ts` holds exactly one `fetch(`. It is a dated section at its end: "`browser.ts` holds two: the Snapshot read and `fetchDemoFile`, a GET under `HOSTED_BASE` + `/demo/breakdown/` only, checked on the resolved URL (ADR 0036). No twin holds a network call." `apps/web/AGENTS.md` rule 4 adds "and its breakdown files" after "read the generated Demo snapshot".
- **The setting on hosted** is switched off by the Fence (its id, `year-start`, is on no read list), so the hosted Demo is January with no code of its own.

### 5. The interface

- **The control.** The existing `SegmentedControl`, `name="cash"`, label "View by", options "Year" and "Month". In the header's `viewing` snippet, before the month picker: "Where money goes →", Year | Month, picker. `print:hidden`. At 360 px the right side wraps under the title. The Fence keeps `input[type="radio"][name="cash"]` on.
- **The month strip** (`MonthStrip.svelte`) is a picture inside the `aria-hidden` focus visual, so it holds no control; the month picker chooses the month.
  - Twelve slots in Reporting-year order, `grid-cols-12 gap-0.5`, columns `h-28`, a three-letter month under each. A slot the plan states no month for is empty with a dotted baseline and a muted name.
  - A column stacks, from the bottom: tax, spending, saving (`bg-accent/20`), left over (`bg-accent`). A month with a non-zero `unmet` draws money in (`bg-success`) with the unmet part outlined on top (`border-2 border-accent`), as `CashflowBar` does. Print uses `CashflowBar`'s print classes.
  - All columns share one scale from zero: the column with the largest sum of segments is full height. Heights are `toChartNumber` of the CLI's strings, floored at 0, for drawing only; a refund month's negative tax draws nothing.
  - The shown month has a bold name and a 2 px accent underline, which prints. A stated column's `title` is "Nov 2026: {money in} {currency} in, {left over} {currency} left over" (or "… {unmet} {currency} unmet"), amounts through `formatMoney`, and is absent when amounts are hidden.
  - The focus point's `sr` snippet is a table of the stated months: Month, Money in, Left over, Unmet, as `Money`.
- **Above the strip**, as Year view lays out its answer: the `FocusAnswer` (left over, or unmet with "short"), the word, and the month ("Nov 2026").
- **Loading** replaces focus and body with `<p role="status">` "Reading the year that holds Jun 2030…" (the shown month) in a `min-h-[300px]` box. `waiting` says "Waiting for traj…". A failure is a bordered `role="alert"` with the message and, when it may be retried, a "Try again" button (`data-breakdown-retry`, kept on by the Fence). A failed Read uses `ReadView`, label "Cash flow of {plan}".
- **What-if.** The panel compares the shown span only when the lens's run states it (`comparedSpan`): in Year view when the year start is January, the year of the same number; in Month view the month of the same `YYYY-MM`; the baseline is the same span of the Snapshot's run. A Year view whose years do not start in January says "This what-if compares years that start in January, not April." and shows no figures. A year the lens lacks says "This year is not in the what-if, and its first year is 2026." A month the lens lacks still says "This what-if compares calendar years, and the months of 2026." with the lens run's first year, and no figures.
- **Print** prints the view on screen, with the span line; ADR 0033's "Viewing …" header is unchanged.
- **Older figures** with no `cashflowYearTotals` table show "No cash flow for {plan}": "These figures hold no yearly breakdown. Write them again with this version of traj."

### 6. "Year starts in"

- A native select on Settings → Display (`YearStartSelect.svelte`, `id="year-start"`), labelled "Year starts in", options January to December, with one line under it: "Cash flow groups its years from this month."
- `traj.yearStart` in localStorage, `"1"` to `"12"`; absent or anything else is 1. `parseYearStart(raw: string | null): number` and `serializeYearStart(month: number): string` in `preferences.ts`; `preferences.yearStart` and `setYearStart` in `preferences.svelte.ts`, read in `sync()`.
- It is a per-viewer convenience: never in the address, a plan or the ledger.

## Decided (2026-11-29, by the lead on the review's recommendation)

- Month view skips an As-of month with no lines, with the sentence above. Year view keeps its partial year.
- The 10.5 MB of static JSON goes into the Site's deploy.
- The hosted Demo's year start is January only, and the setting is fenced off there.

## Where the code goes

`apps/web/src/lib/contract/projection-reporting.ts` holds six strict row schemas, one per table, with every field `traj schema projection run --json` states. `projectionRun` gains `yearStart: integer.optional()`.

| Table | Own fields |
|---|---|
| `cashflowYears`, `cashflowMonths` | the `group`, `id`, `account`, `category`, `amount` and optional `entry` of `cashflowRow` |
| `cashflowYearTotals`, `cashflowMonthTotals` | the `total` and `amount` of `cashflowTotalRow` |
| `cashflowYearTransfers`, `cashflowMonthTransfers` | `flow`, `source`, `target`, `amount`, `unmoved` |
| all six, also | `year` (integer), `from`, `to`, `partial`; the month tables also `month` (`YYYY-MM`) |

Pure modules, under `apps/web/src/lib/`:

```ts
// snapshot/breakdown.ts: SNAPSHOT_YEAR_START = 1, snapshotBreakdownFlags(), DEMO_BREAKDOWN_ROOT, breakdownFiles(snapshot),
// breakdownRequest, breakdownYearRange, breakdownRead, sameProjection, breakdownAnswer (shaped as pathAnswer).
reportingYearOf(month, yearStart)  // the month's year when its month number is at least yearStart, else the year before
type BreakdownReply =
  | { kind: "read"; read: Read<ProjectionRun> } | { kind: "busy" } | { kind: "waiting" }
  | { kind: "failed"; message: string; retry: boolean }
// view/cashflow/span.ts: one span per year or month of the totals table, in the CLI's order.
interface CashflowSpan { key: string /* "2027" or "2027-03" */; year: number; month: string | null
  from: string; to: string; partial: boolean
  lines: readonly CashflowLine[]; totals: readonly CashflowTotal[] }
yearSpans(run), monthSpans(run), yearName(span, yearStart)
// view/cashflow/at.ts: viewedMonth clamps to the As-of month … end, then, for "month", applies the skip.
viewedMonth(plan, view: "year" | "month", month): { month: string; skipped: { asOfMonth: string; days: number } | null }
cashflowAt(rows, plan, view, month): { span: CashflowSpan; sentence: string | null } | null
  // Year: periodFor(yearSpans(rows), month, plan.runsOut?.date ?? null). Month: the span of viewedMonth's month.
  // Month's side: "before" the As-of month; after `end`, "ranOut" with a runsOut, else "after"; otherwise "in".
  // sentence: the skip's, else sideSentence("cashflow", side, month, span, plan.runsOut?.date ?? plan.horizon, view). null shows "No year to show" or "No month to show".
cashflowSource(plan, name, view, month, yearStart): { kind: "snapshot" } | { kind: "read"; request: BreakdownRequest }
  // snapshot: yearStart 1, and view "year" or monthSpans(plan) holds viewedMonth's month.
  // read: year = reportingYearOf(viewedMonth(...).month, yearStart).
// view/cashflow/month-strip.ts: twelve slots from `${year}-${yearStart}`; a height is 0 to 1 of the tallest column.
monthStrip(months, year, yearStart, shown, currency, hidden):
  readonly { month: string; name: string; stated: boolean; marked: boolean; title: string | null
    segments: readonly { key: "tax" | "spending" | "saving" | "left over" | "came in" | "short"; height: number }[] }[]
// view/viewing-date/words.ts
sideSentence(…, unit: "year" | "month" = "year")  // only the cashflow page reads it
spanSentence(from, to, partial, unit), skippedSentence(viewing, asOfMonth, days, shown)
// view/what-if/cashflow.ts
spanTriples(whatIf: CashflowSpan, baseline: CashflowSpan | null)
comparedSpan(lensRun, baselineRun | null, view, month, yearStart):
  { whatIf: CashflowSpan; baseline: CashflowSpan | null }
  | { kind: "yearStart"; month: number } | { kind: "missingYear"; year: number }
  | { otherYear: number } | null
  // plan = baselineRun ?? lensRun. "year" with yearStart not 1 → yearStart. Else the span keyed by
  // viewedMonth(plan,…) (its calendar year for "year"); the lens lacks that year → missingYear; a month
  // the lens lacks → otherYear; the lens states no span → null.
```

- 2026-11-29: `spanSentence` and `skippedSentence` live in `viewing-date/cashflow-words.ts`, not `words.ts`, which is at its line limit.

- `CashflowLine` becomes the `Pick` of a row's `group`, `id`, `account`, `category`, `amount` and `entry`, and `CashflowTotal` the `Pick` of `total` and `amount`. `flowOf` and `sectionsOf` take `Pick<Rollup, "lines" | "totals">`, so they serve spans and roll-ups. `rollupsOf` stays for the asset cards.
- A Reporting span states no ages: the diagram is labelled "Cash flow, {name}", and the What-if intro is "The cash flow of {name} with the session's changes."
- In Year view with a start other than January, any finished successful read of the same plan and start serves every year (`doneFor`), because it states them all.

The client:

```ts
// breakdown-remote.ts and its twin
fetchBreakdown(request, token: string | null, search: string): Promise<BreakdownReply>
// breakdown-reads.svelte.ts
type BreakdownEntry = { status: "loading" } | { status: "waiting" }
  | { status: "done"; read: Read<ProjectionRun> } | { status: "failed"; message: string; retry: boolean }
class BreakdownReads {
  constructor(transport = fetchBreakdown, wait = sleep)
  entry(request) ; doneFor(plan, yearStart) ; load(request, token, search) ; retry(request, token, search) ; clear()
}
```

## Slices, in build order

Each is one pull request of about 400 changed lines that leaves `main` green: `apps/web` lint, typecheck, the touched tests and the browser checks it names. Browser checks run in `apps/web` after `bunx turbo run @trajectonomics/web#build @trajectonomics/web#build:hosted --concurrency=2`.

### 1. The figures reach the Snapshot

- `apps/web/src/lib/contract/projection-reporting.ts`, `apps/web/src/lib/contract/projection-tables.ts`, `apps/web/src/lib/contract/projection-run.ts`; `apps/web/src/lib/snapshot/breakdown.ts` (the constant and the flags), `apps/web/src/lib/snapshot/stage-two-projections.ts`; `apps/web/src/lib/what-if/argv.ts`; `apps/web/src/lib/view/reports/table-reporting.ts`, `apps/web/src/lib/view/reports/tables.ts`.
- Reports lists six new tables: "Cash flow by calendar year", "Calendar year totals", "Calendar year transfers", "Cash flow by month, first year", "Month totals, first year", "Month transfers, first year"; columns keyed as `traj` names them.
- Tests: the argv pins in `apps/web/src/lib/snapshot/stage-two.test.ts` and `apps/web/src/lib/what-if/argv.test.ts`; `apps/web/src/lib/contract/projection-run.test.ts` parses `apps/cli/src/projection/fixtures/run-reporting.output`; `apps/web/src/lib/view/reports/tables.test.ts`; `apps/web/scripts/contract.test.ts` parses `--breakdown-years --breakdown-months all --year-start 4`; `apps/web/src/components/reports/report-view.svelte.test.ts` and `apps/web/src/components/reports/reports-print.svelte.test.ts` still pass.
- Browser, because Reports changes: `bunx playwright test widths print hosted` (`apps/web/browser/widths.e2e.ts` at 360 and 1280 px, `apps/web/browser/print.e2e.ts` on A4, `apps/web/browser/hosted.e2e.ts` and `apps/web/browser/hosted-plan.e2e.ts`, which open `/reports/`).
- The pull request states the Demo size before and after.

### 2. Spans, pure (nothing switches over)

- `apps/web/src/lib/view/cashflow/span.ts`, `apps/web/src/lib/view/cashflow/at.ts` (`viewedMonth` clamp only; `cashflowAt` with `view: "year"`), `apps/web/src/lib/view/cashflow/cashflow.ts` and `apps/web/src/lib/view/cashflow/cashflow-flow.ts` (the widened types), `apps/web/src/lib/snapshot/breakdown.ts` (`reportingYearOf`), `apps/web/src/lib/view/viewing-date/words.ts` (`unit`, `spanSentence`), `apps/web/src/lib/view/what-if/cashflow.ts` (`spanTriples` and `comparedSpan`, Year only, beside `cashflowTriples`), `apps/web/src/lib/view/cashflow/fixtures.test-support.ts` (a run with the reporting tables). `apps/web/src/lib/view/cashflow/year.ts` stays.
- Tests: `apps/web/src/lib/view/cashflow/span.test.ts` (`yearName`: January partial is "2026"; start 4 from 2026-11-15 to 2027-03-31 is "Nov 2026 to Mar 2027"; a full year "Apr 2027 to Mar 2028"; one month "Oct 2026"); `apps/web/src/lib/view/cashflow/at.test.ts`, on the Demo (`base` at `2025-03` before, `2026-10` and `2027-10` in; `retire-early` at `2053-03` ran out, year 2053); `apps/web/src/lib/view/viewing-date/words.test.ts` and `apps/web/src/lib/view/what-if/what-if.test.ts`; `apps/web/src/lib/snapshot/breakdown.test.ts` (`reportingYearOf("2026-03", 4)` is 2025).

### 3a. Year view, pure

- `apps/web/src/lib/view/cashflow/focus.ts` (`spanFocusView(span, name, currency, hidden)`, no `year` field, beside the roll-up's `cashflowFocusView`; both build through `focus-build.ts`), `apps/web/src/lib/view/cashflow/cashflow.ts` re-exporting `cashflow-reporting.ts` (`hasReporting`, and `SpanPick` with `spanPickedKey` keyed by `span.key`, beside the roll-up's `pickedKey`; `yearLabel` kept until 3b), `apps/web/src/lib/view/what-if/cashflow.ts` (`spanTriples` beside `cashflowTriples`) and `apps/web/src/lib/view/viewing-date/words.ts` (the span sentences beside `rollupSentence`). Nothing renders differently yet. The new functions sit beside the roll-up ones under their own names (amended 2026-11-29), so the components keep building until 3b moves them over.
- Tests: `apps/web/src/lib/view/cashflow/focus.test.ts`, `apps/web/src/lib/view/cashflow/cashflow.test.ts`, `apps/web/src/lib/view/viewing-date/words.test.ts`, `apps/web/src/lib/view/what-if/what-if.test.ts`.

### 3b. Year view switches over

The components move to the 3a functions, and the old ones go: `yearLabel`, `cashflowTriples`, `rollupSentence`, `year.ts` and `year.test.ts` are deleted here, not in 3a. The pure-file entries in the list below are those deletions only; their new functions already landed in 3a.

- `apps/web/src/components/cashflow/CashFlowView.svelte` (the new empty state), `apps/web/src/components/cashflow/CashFlowFocus.svelte`, `apps/web/src/components/cashflow/CashFlowBody.svelte` (the no-lines sentence) and `apps/web/src/components/cashflow/CashFlowTable.svelte` (a `unit` prop, caption "Each line of the year, with the total of its section"); `apps/web/src/components/what-if/CashFlowWhatIf.svelte` (it imports `cashflowYearAt` and `yearLabel`); `apps/web/src/lib/view/cashflow/focus.ts` (no `cashflowFocusView`; `CashflowFocus` loses `year` and `spanFocusView` returns it), `apps/web/src/lib/view/cashflow/cashflow.ts` (no `pickedKey`, roll-up `Pick` or `yearLabel`); `apps/web/src/lib/view/what-if/cashflow.ts` (no `cashflowTriples`); `apps/web/src/lib/view/viewing-date/words.ts` (no `rollupSentence`); delete `apps/web/src/lib/view/cashflow/year.ts` and `apps/web/src/lib/view/cashflow/year.test.ts`; `apps/web/GLOSSARY.md` ("Cash flow" names a Reporting year or month).
- Tests: `apps/web/src/lib/view/cashflow/focus.test.ts`, `apps/web/src/lib/view/cashflow/cashflow.test.ts`, `apps/web/src/lib/view/viewing-date/words.test.ts`, `apps/web/src/lib/view/what-if/what-if.test.ts`, `apps/web/src/components/cashflow/focus.svelte.test.ts`, `apps/web/src/components/cashflow/cashflow-view.svelte.test.ts`, `apps/web/src/components/what-if/cashflow-month.svelte.test.ts` (intros "2026" and "2027") and `apps/web/src/components/what-if/figure-pages.svelte.test.ts`.
- Browser: `apps/web/browser/flow-labels.ts` patches the `cashflowYears` rows of year 2026; in `apps/web/browser/focus-point-pages.ts`, `ANSWERS["/cash-flow/"]` becomes "Where does your money go in 2026?", "49.1k THB left over.", "180k THB coming in."; `apps/web/browser/cash-flow-viewing.e2e.ts` expects "1 Jan 2030 to 31 Dec 2030." at `?at=2030-06`, and 2031 after the picker. The whole `bunx playwright test` passes.

### 4. The breakdown request, pure

- `apps/web/src/lib/snapshot/breakdown.ts`: `breakdownRequest`, `BreakdownRequest`, `breakdownYearRange`, `breakdownRead`, `sameProjection`, `breakdownAnswer`, `BreakdownReply`, `breakdownFiles`.
- Tests in `apps/web/src/lib/snapshot/breakdown.test.ts`: both argv forms, `carryInFor` with and without Carry-in, a plan name that starts with a space, refused names and numbers, the range, `sameProjection`, the files of the Demo.

### 5. The server answers it

- `apps/web/src/lib/edit/reread.ts`, `apps/web/src/lib/edit/failure.ts`, `apps/web/scripts/serve-breakdown.ts`, `apps/web/scripts/serve-edit.ts`. Schema and branch ship together: a schema alone would turn a breakdown into a full reread.
- Tests: `apps/web/src/lib/edit/reread.test.ts` (sent alone); `apps/web/scripts/serve-breakdown.test.ts` (each refusal, in order; a bad token; 409 while busy); `apps/web/scripts/serve-breakdown-run.test.ts` on the workspace `traj` (one year's months, years stated for start 4 only, the served Snapshot unchanged, an edited plan or a value recorded since the Snapshot answers `breakdown_of_another_plan`); `apps/web/scripts/server-codes.test.ts` passes.

### 6. The Demo files

- `apps/web/scripts/demo-breakdown.ts`, `apps/web/scripts/demo-run.ts`, `apps/web/scripts/demo-generate.ts`, `apps/web/scripts/demo.ts`, `apps/web/scripts/demo-snapshot.ts` (`DEMO_BREAKDOWN_DIR`), `apps/web/scripts/hosted-breakdown.ts`; `apps/web/.gitignore`; `apps/web/turbo.json` (`demo` outputs `demo-breakdown/**`); `apps/web/package.json` (`build:hosted` ends `&& bun scripts/hosted-breakdown.ts`).
- Tests: `apps/web/scripts/demo-breakdown.test.ts` (the files match `breakdownFiles`; each parses with `breakdownAnswer` and holds no scratch path); `apps/web/scripts/demo-regeneration.test.ts` (two runs, the same bytes); `apps/web/scripts/hosted-breakdown.test.ts` ("fails when demo-breakdown/ is missing", "fails when one year's file is missing, and names it", "copies every file"); `apps/web/scripts/hosted-build.test.ts` allows only `demo/snapshot.json` and `demo/breakdown/**`, and finds none in `dist/`.

### 7. The tab's read

- `apps/web/src/client/breakdown-remote.ts`, `apps/web/src/client/breakdown-reads.svelte.ts`, `apps/web/src/client/browser.ts`, `apps/web/src/hosted/breakdown-remote.ts`, `apps/web/src/hosted/overrides.json`, `apps/web/src/lib/snapshot/breakdown.ts`, `apps/web/docs/adr/0028-the-hosted-demo-is-a-second-build-target-with-no-edit-client.md`, `apps/web/AGENTS.md`.
- Tests: `apps/web/src/client/breakdown-reads.svelte.test.ts` (one request per key; an unwanted queued key is never sent; a reply after `clear` is dropped; a publish clears; the busy waits; `waiting` then a token; each transport row; `?demo=1` sends nothing); `apps/web/src/hosted/twins.test.ts` (the address and the failure); the edit to `apps/web/src/hosted/overrides.test.ts` above.

### 8. The months, pure

- `apps/web/src/lib/view/cashflow/at.ts` (Month, the skip, `cashflowSource`), `apps/web/src/lib/view/cashflow/month-strip.ts`, `apps/web/src/lib/view/viewing-date/words.ts` (`skippedSentence`), `apps/web/src/lib/view/what-if/cashflow.ts` (`comparedSpan` for months).
- Tests: `apps/web/src/lib/view/cashflow/month-strip.test.ts` (twelve slots, a partial first year, the run-out month's outline, one scale, all zero, no title when hidden); `apps/web/src/lib/view/cashflow/at.test.ts` (Demo `base`: `2026-10` gives Nov 2026 from the Snapshot with the skip sentence, `2025-03` the two-sentence form, `2030-06` asks for 2030; `retire-early` at `2053-03` gives Feb 2053; no skip when the As-of month has lines or is `end`; an As-of of 31 Dec asks for the next year); `apps/web/src/lib/view/viewing-date/words.test.ts`; `apps/web/src/lib/view/what-if/what-if.test.ts`.

### 9. The month strip

- `apps/web/src/components/cashflow/MonthStrip.svelte`, `apps/web/src/components/cashflow/MonthFocus.svelte`. No page uses them yet.
- Tests: `apps/web/src/components/cashflow/month.svelte.test.ts` (both render; the `sr` table; the empty month; amounts hidden).

### 10a. Month view from the Snapshot

The granularity control, the route and the first year's months read from the Snapshot only: a month in a year whose months the Snapshot does not hold shows the sentence "The months of {year} are not in these figures yet." in place of the strip and the body, and no live read is wired. 10b replaces that sentence with the live read. Files: `GranularityControl.svelte`, `CashFlowView.svelte`, `CashFlowTable.svelte`, `CashFlowPage.svelte`, the route and the fence, as listed below; `CashFlowSpanView.svelte` takes only the Snapshot source. Tests: `cashflow-span-view.svelte.test.ts` (Snapshot, no lines), the words test and the `?cash=month` browser checks below.

### 10b. Month view reads other years

`CashFlowSpanView.svelte` gains the live source (`doneFor`, the `$effect` calling `load`, loading, waiting and failure) and `CashFlowWhatIf.svelte` its month span; tests add the loading, waiting and failure cases, the `?cash=month&at=2030-06&demo=1` check and `apps/web/browser/hosted-cash-flow.e2e.ts`.

The full file list and tests of 10a and 10b together:

- `apps/web/src/components/cashflow/CashFlowSpanView.svelte` (the source; `doneFor`; an `$effect` that calls `load` with `editSession.token` and `currentSearch()`; loading and failure; then focus and body) and `apps/web/src/components/cashflow/GranularityControl.svelte`; `apps/web/src/components/cashflow/CashFlowView.svelte`, `apps/web/src/components/cashflow/CashFlowTable.svelte` (caption "Each line of the month, …"); `apps/web/src/components/what-if/CashFlowWhatIf.svelte`; `apps/web/src/components/pages/CashFlowPage.svelte` (`cash`, `onCash`); `apps/web/src/routes/cash-flow/+page.svelte` (`queryParam("cash", "")`, `setQueryParam("cash", value === "month" ? "month" : "")`); `apps/web/src/client/hosted-fence.ts` (two selectors). The year start passed is `SNAPSHOT_YEAR_START`.
- Tests: `apps/web/src/components/cashflow/cashflow-span-view.svelte.test.ts` (Snapshot, loading, waiting, failed with and without retry, failed Read, no lines); `apps/web/src/routes/words.svelte.test.ts` renders `?demo=1&cash=month`, finds no problem and holds "Oct 2026 has one day left in the plan, so this is Nov 2026."
- Browser (`apps/web/browser/cash-flow-viewing.e2e.ts`): `?cash=month` is headed "Where does your money go in Nov 2026?" with "24.5k THB left over." and the skip sentence, has one focus point, no horizontal scroll at 360 px in both themes, and prints within 1032 px; `?cash=month&at=2030-06&demo=1` shows the demo sentence. A new `apps/web/browser/hosted-cash-flow.e2e.ts`: that month fetches `breakdown/base/1/2030.json`, shows Jun 2030, and `strays` and `failures` are empty.

### 11. Year starts in

- `apps/web/src/lib/view/preferences.ts`, `apps/web/src/client/preferences.svelte.ts`, `apps/web/src/components/shell/YearStartSelect.svelte`, `apps/web/src/components/pages/DisplaySettingsPage.svelte`, `apps/web/src/components/pages/CashFlowPage.svelte` (the effective year start and the demo note), `apps/web/src/lib/format/date.ts` (full month names).
- Tests: `apps/web/src/lib/view/preferences.test.ts` (parse and serialize); `apps/web/src/components/pages/display-settings.svelte.test.ts`; `apps/web/src/lib/view/cashflow/at.test.ts` with start 4 (`2027-03` asks for 2026, in both views) and start 11 (the Demo's first year is one day, named "Oct 2026"); under start 4 the What-if panel says its sentence in Year view and compares a first-year month.
- Browser (`apps/web/browser/cash-flow-viewing.e2e.ts`, `apps/web/browser/hosted-cash-flow.e2e.ts`): a stored `traj.yearStart` is ignored on `?demo=1`, with the note; hosted, the select is disabled with the Fence's title.
- The effective year start lives in `apps/web/src/lib/view/cashflow/year-start.ts`, with a January-only twin in `src/hosted/`, and is computed in `src/routes/cash-flow/+page.svelte` from the address and the stored preference. Both views read live from it, so a Year view with a non-January start is a Reporting-year read, not the Snapshot's calendar year.

## Considered Options

- **Keep the Annual roll-up as the Year view.** Rejected: it ignores the year start, its months do not nest in it, and it needs a sentence to say which twelve months it is.
- **Month view as one month's diagram only.** Rejected: months look alike one at a time; the lumpy ones (a settlement, a partial month, a run-out) show only side by side.
- **Month view as twelve diagrams, or a table first.** Rejected: twelve ribbons do not fit 360 px, and a table is not a picture.
- **Clickable columns.** Rejected for now: the focus visual is `aria-hidden`, and the picker already chooses the month.
- **The granularity as a stored preference, or a separate route.** Rejected: a link or a print would show another view to another person, and it is one question at two lengths.
- **Read all twelve year starts into the Snapshot.** Rejected: about 4.5 MB more on the Demo and 44 more `traj` runs, for a setting most people set once.
- **A separate Read for the breakdown.** Rejected: it repeats the annual and tax tables (48 to 94 KB a plan) and adds a run.
- **A route of its own.** Rejected: it repeats ADR 0020's guards, busy rule and sentences, and adds a path to the hosted scans.
- **The year start on `traj dashboard`, or kept in the server's parameters.** Rejected: one viewer's taste would reread the whole Snapshot and change it for every tab.
- **A `fetch` in the hosted twin.** Rejected: "no twin calls the network" is one rule to check; one file holds the exceptions.
- **Hosted files for every year start.** Rejected: about 1,344 files, 125 MB and 11 minutes of build.
- **Hosted files in `public/`, or trimmed to the month tables.** Rejected: `public/` puts 10 MB into `dashboard.bin`; a trimmed file is no longer a Read of what `traj` answered.

## Consequences

- Every figure is a row of a `traj` answer, found by year or month ([ADR 0002](0002-the-cli-is-the-only-source-of-figures.md)).
- The default Year view late in a year is short and partial. The span line says so.
- Past months show the plan's first span, not what was recorded: no read states a past cash flow in these sections.
- The new key ships in the `traj dashboard` binary ([cli ADR 0046](../../../cli/docs/adr/0046-traj-dashboard-edits-scenarios-on-loopback.md)). While a breakdown reads, an Edit waits its turn as a 409.
- A checkout dashboard needs a `traj` that knows the new flags.
- A ledger change made in a terminal that leaves the plan as it is is caught here (amended 2026-12-11, #1017): a value recorded since the Snapshot moves the annual rows and answers `breakdown_of_another_plan` (§3); a change that moves neither plan nor annual rows can still show in an on-demand year before the Snapshot is reloaded.
- This supersedes ADR 0033's Cash flow row, its roll-up and Cash flow side sentences, and its last consequence. The rest of ADR 0033 stands.
