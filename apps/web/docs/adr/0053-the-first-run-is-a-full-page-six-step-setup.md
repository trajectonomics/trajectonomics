---
status: accepted
---

# The first run is a full-page six-step setup

Issue #1092's first run arrives on the Dashboard. [ADR 0050](0050-the-dashboard-creates-the-ledger-on-a-persons-click.md)
gave the server a no-ledger Snapshot and the `create-ledger` Edit; this record decides what a person meets
next: a full-page setup of six steps, which step a visit resumes on, and why a plan made in a terminal never
sees it.

## Decision

- **A full page, under `/start/`.** `/start/` is Welcome, shown only when there is no ledger: the wave mascot,
  "See your life and money in one picture", "Six short steps, about 5 minutes.", a Start button that runs
  `create-ledger`, and the path of the ledger it will make. The steps are `/start/you/`, `/start/work/`,
  `/start/spending/`, `/start/have/`, `/start/tax/`, `/start/stop/`, and `/start/life/`. `FULL_PAGE_PATHS` in
  `src/lib/view/routes.ts` draws every `/start/*` path without the sidebar, the top bar and the footer; the tab
  title comes from `OTHER_TITLES`, so `Welcome · Trajectonomics` and `Have & owe · Trajectonomics` hold too.
- **The setup plan.** The setup writes one plan, "My plan", and marks it main. It is recognised by the main plan's
  name and a household of `schemaVersion: 3`, the version this flow writes (design I amendments 2); step You asks
  no job, so `work` cannot be the mark. Nothing in `traj` makes that name, and a hand-written household is version 1
  or 2 unless its author opts into version 3's presentation keys, so a plan made in `traj` is not mistaken for the
  setup's own. The name is an accepted risk: a terminal user who makes "My plan" with a version 3 household is taken
  for the setup. `save-setup` accepts only that name.
- **One resume rule, `startRoute`.** It returns the first screen that matches: no ledger, Welcome; no plans and no
  accounts, You; a setup plan without the `stop-work` Milestone, the first step not yet done; anything else,
  Overview. A step is done when its answer is in the ledger: You when the household exists; Work when there is an
  income Flow, or every adult's `work` is student, homemaker or retired; Spending when there is an expense Flow;
  Have & owe when there is an open asset or liability Account; Tax when the plan stores a tax profile or has no
  income Flow; Stop when the `stop-work` Milestone exists.
- **Back and Next never write in this PR.** Each step renders the split layout's skeleton: the sticky picture half
  from 1024px, a 120px sticky strip below it, the six-step bar (You · Work · Spending · Have & owe · Tax · Stop,
  `aria-current="step"`), the heading, a Back link and a primary Next link. PRs 8 to 12 replace the skeleton with
  the forms and the writes. Your life shows its heading and Open my Dashboard.
- **Stop and Your life (PR 12).** Stop asks one stop age, the holder's, as a select from the first age whose stop
  month has not passed to one below their life expectancy. Its default is the stored age, else the first age at or
  after the CLI's FI date (`fi.ages` of `me`, moved to the next birthday when that birthday's month is before the FI
  month), else 60. A partner stops the same month, as the `stop-work` Milestone ends every earned income. Stop has no
  Skip, because the setup is complete only once that Milestone exists. Your life draws the stored answers and the
  CLI's figures only: the timeline from Today to the last adult's life end with the stop month, the earliest stop
  and any run-out, then the Work, Spending, Have & owe and Tax pictures of the earlier steps, and "Open my
  Dashboard" to `/`.
- **CLI users are never forced through it.** The resume rule needs a setup plan or an empty ledger. A ledger with
  accounts and no plan goes to Overview, and its prompt "Set up a first plan" opens `/start/you/`, where the setup
  runs. Opening a step when the main plan is not the setup plan shows one sentence, "Your plan was made in traj.
  Change it on Plan.", with a link to the Plan page and no form. A page that cannot write, such as the hosted Demo,
  draws the setup read-only with the `SavingOff` line instead.
- **A plan a refused save left stays in the setup.** A save refused before `scenario main` ran leaves "My plan" as
  the ledger's only plan, not main, with a version 3 household (any refusal after the household, including the tax
  step) or with no household and no Flow (a refused first save on You). The gate resumes it at You, so the next save
  completes it. A plan a CLI user made under that name states a version 1 or 2 household, so the gate never takes it.
- **The setup's save is the second multi-write Edit, `save-setup`.** Rule 2 of `apps/web/AGENTS.md` gains it beside
  `start-guided-plan`. One body states every answer from the six steps (`src/lib/edit/setup-edit.ts`), and
  `scripts/serve-setup.ts` runs it against the real `traj`:
  - A create runs the CLI's as-of template read, `scenario apply` dry and real (whose dry answer must be `created`),
    `scenario household` dry and real, `scenario tax` dry and real when the answers state a tax section and an income
    Flow, then `scenario main`.
  - An update runs the template read, the stripped household (the same people, `married` and `pot`, with no anchors
    or Owners) with `--if-hash householdHash`, `scenario apply` dry and real with `--if-hash contentHash`, the full
    household dry and real, the tax dry and real, then `main` only when the fresh plan list says the plan is not
    main. This is section I of the design (#1092), not section E's order: `scenario apply` resolves the stored
    household's anchors onto the incoming document, so an update writing the placeholder stop date would otherwise
    be refused.
  - It may write only on a ledger with no plan, the setup plan, or the half-made plan a refused save left, and it
    accepts only the name "My plan". The guard and `isMain` read `scenario list --json` fresh at the start of every
    save, plus `scenario show "My plan" --json` when the list holds it, so a stale Snapshot cannot let a create take
    main from a plan a terminal made since. A ledger whose main plan is a CLI plan is refused
    `setup_not_setup_plan`, and a failed guard read answers that read's own error. A template that is not the
    contract's document is refused `setup_template_mismatch`; both exit 2 and join `SERVER_CODES`.
- **An unchanged re-save is idempotent.** It ends with the same `contentHash` and `householdHash` it started with.
  The apply step itself may report `updated`, because it writes the placeholder that the household resolves again,
  and the tax dry and real run restores the Levy `apply` removed. A refusal stops the save at its first step and
  answers the CLI's code, message and `path`. Unlike ADR 0031 there is no `scenario rm`, because the plan has to
  outlive one refused step, and the next save completes what was left:
  - A create refused before its household ran leaves "My plan" with no household and not main. The page's first save
    (step You) carries no Flows, so that plan is the template with no Flows, which `halfMadeSetup` accepts; a create
    with Flows refused at the household step would leave a plan the gate refuses, and lock the setup out. A create or
    an update refused at the tax step leaves the plan's full household, anchors included (a create's "My plan" is still not
    main), with no Levy. The next save reads its hashes and runs the update order.
  - An update refused at the stripped household writes nothing. One refused at the plan apply or the full household
    leaves the stripped household, with no anchors or Owners; the next save rewrites the plan, the household and the
    tax. The answer states `resumable` only when the plan's version chain is unbroken, at least one real write landed,
    and the re-read's version, content hash and household are exactly what this save's own real writes left: every
    real write that changes the plan states the version one past the one before it (`unchanged` repeats it), and
    `scenario main` states no version and moves it when it marks, so that answer breaks the chain. The version is
    what catches another writer between this save's writes: one of this save's own later writes can absorb that
    writer's change, so the re-read's content hash and household can match again. Every answer and the re-read must
    also name the same plan id: a plan deleted and made again restarts at version 1, which a create's chain would
    otherwise continue. Only then does the page retry the
    answers it sent under the re-read's hashes, so another writer's change is never overwritten and the stripped
    household is never saved back.
  - A refused save past the guard re-reads the Snapshot and answers it as `snapshot`, so the page replaces its hashes
    and whether "My plan" is main before it shows the message; the next save completes what was left. A re-read that
    fails marks the Snapshot unread, as every other Edit does. A refusal whose re-read failed keeps no base, so the
    retry after Reload reads the stored answers (an accepted limit).
  - Accepted risk: `traj schema scenario household` prints a `schemaVersion: 3` example, so a person who copies it
    onto a plan they name "My plan" has that plan taken as the setup plan.
- **Tested against the workspace `traj`.** `scripts/setup.test.ts` creates a couple, re-saves it unchanged, refuses a
  stale household hash (`scenario_changed`) and keeps the terminal change, reads a taxed couple as
  `married_separate` and keeps its content hash on a re-save, removes every income so no tax is written, adds a
  partner so the filing status is re-derived, and refuses a ledger whose main plan is a CLI plan with
  `setup_not_setup_plan`. `scripts/setup-gate.test.ts` retries a create and an update refused at tax from the
  `snapshot` the refusal answered, re-saves a step-You plan with no `work`, gives a half-made plan its main mark,
  refuses a terminal plan made main after an empty read, and refuses a "My plan" another process made while the
  save ran as `scenario_name_taken`, and answers a failed guard read with its own error (`database_busy`).
- **A redirect from `/`, once per visit.** The `StartGate` sends a missing ledger on any path to Welcome, always.
  From `/`, it follows `startRoute` once per tab session, held in `startSession.resumeSeen`; a setup plan's
  Welcome continues to its own route. No other path is moved.
- **One plan ([ADR 0051](0051-the-mvp-offers-one-plan-and-a-short-navigation.md)).** While `ONE_PLAN_MVP` is on,
  every first-plan link that went to `/plans/new/` goes to `/start/you/`: the Overview's focus action, the Plan
  page's empty state, the Plans page, Check in's "Set up a plan", and the hosted Demo's twin. `/plans/new/` stays
  routable with nothing linking to it.

## Considered options

- **A modal over the Dashboard on first run.** Rejected: the page under it would still need a routing rule, the
  address would not say where the person is, and a reload would lose the screen.
- **Keep the shell around the steps.** Rejected: the picture beside the form needs the whole window, and the
  navigation offers nine pages a person who has not answered one question does not need.
- **Forcing the setup on every ledger.** Rejected: a plan made in `traj` already has its answers, and the
  sentence with a link to the Plan page respects that.

## Consequences

- The root layout gains `FULL_PAGE_PATHS` and moves its shell into `AppShell`; the start screens render inside
  `<main>` alone.
- The hosted Demo draws Welcome and every step with the fence's controls off and the `SavingOff` sentence, and
  never redirects a visitor, because `startEditable` is false there.
- The title of each new page is "Welcome", "You", "Work", "Spending", "Have & owe", "Tax", "Stop" or "Your life"
  in `other-titles.ts`. The start screens are not navigation entries.
- `save-setup` runs on the server but no page sends it yet: PRs 8 to 12 add the forms that post it. Its order, its
  refusals and its tax are recorded here so the pages inherit them rather than deciding them.
