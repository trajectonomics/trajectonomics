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
  name and a household adult with `work` set, which only this flow writes. A plan made in `traj` has no `work`,
  so it is never mistaken for the setup's own.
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
- **CLI users are never forced through it.** The resume rule needs a setup plan or an empty ledger. A ledger with
  accounts and no plan goes to Overview, and its prompt "Set up a first plan" opens `/start/you/`, where the setup
  runs. Opening a step when the main plan is not the setup plan shows one sentence, "Your plan was made in traj.
  Change it on Plan.", with a link to the Plan page and no form. A page that cannot write, such as the hosted Demo,
  draws the setup read-only with the `SavingOff` line instead.
- **A plan a refused save left stays in the setup.** A save refused before `scenario main` ran leaves "My plan" as
  the ledger's only plan, not main. It has either no household and no Flow, from a refused first save on You, or an
  adult with `work`, from a later save refused after its stripped household. The gate resumes it at You, so the next
  save completes it. A plan a CLI user made under that name states Flows and no `work`, so the gate never takes it.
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
