---
status: accepted
---

# The MVP offers one plan and a short navigation

The owner decided on 2026-11-30 that a new person is overloaded by the Dashboard: too many pages in the navigation, and too many ways to make another plan. The first run of the product should offer one plan and one short way around it.

## Decision

> One flag, `ONE_PLAN_MVP` in `src/lib/view/mvp.ts`, decides what the Dashboard offers. While it is true the navigation has seven entries and a closed Settings group, the top bar's plan section is hidden, and nothing on a visible page leads to a hidden page. Set it to false and every feature comes back.

### Navigation

The navigation is exactly, in order:

1. Overview
2. Check in
3. Net worth
4. Plan (`/projection/`)
5. Milestones
6. Cash flow
7. Tax
8. Settings (collapsed: Tax profile, Assumptions, Display)

and nothing else. The full groups stay as `FULL_NAV_GROUPS`; `MVP_NAV_GROUPS` reuses the same `Route` objects, so the two lists cannot drift in a label or an icon. `ROUTES`, `routeAt` and `pageTitle` derive from the full list and still know every page. The existing `needsDocument`, `needsMilestones` and `needsCashflow` filters still apply through `routesShown`.

### Hidden paths

`MVP_HIDDEN_PATHS` names the pages with no navigation entry and no link from a visible page:

`/compare/`, `/reports/`, `/chance/`, `/chance/path/`, `/optimize/withdrawals/`, `/estate/`, `/optimize/allowances/`, `/ledger/`, `/health/`, `/plans/`.

`/plans/new/` is deliberately **not** hidden and always renders the guided form, even when the Snapshot already lists a plan: the one-plan rule hides the *offers* (links, buttons and menus), not the route. The person who arrives by URL still sees the form, so a guided Save can show its saved sentence after the Snapshot re-reads. When a plan exists, the first-plan links are gone.

### One plan

A person can create their first plan, and nothing in the Dashboard offers a second one. The plan section in the top bar — its button, the switcher menu and its "New plan" — is hidden: the pages show the plan the Snapshot already selects, unchanged. The plan drawer's New plan and Copy forms, the What-if's "Save as new plan", its `copy-plan` write, and the "new plan from the ledger's accounts" entry are gated. Each gate carries a comment naming `ONE_PLAN_MVP`, so `rg -n "ONE_PLAN_MVP" src` finds them all. The guard tests (`src/lib/view/mvp.test.ts`, `src/routes/mvp-links.svelte.test.ts`) pin the navigation and render every visible page with the Demo Snapshot to prove no `href` points at a hidden path.

## Consequences

- Nothing is deleted. Every hidden route still answers by URL, so a test of a hidden page's own behaviour continues to test it, and turning the flag off brings the whole Dashboard back.
- The CLI, the server, `src/lib/edit/` and the closed Edit list are unchanged. This decides only what the page offers.
- The hosted Demo shares the flag and the same short navigation; its fence no longer has a plan menu outside `main` to switch off.
- The ledger's health warning attaches to the Settings group while the flag is on, since the Records group it used to hang on is hidden; a failed check stays visible.
- The browser and unit checks of a hidden feature are skipped with `ONE_PLAN_MVP`, not deleted: turning the flag off brings every original assertion back. Each skipped check sits beside a separate check of the MVP behaviour. Guided-setup checks walk `/plans/new/` directly and never fake an empty Snapshot.

## Considered options

- **Delete the hidden features.** Rejected: they would have to be rebuilt when the MVP ends, and their routes would stop answering.
- **Hide only the navigation entries.** Rejected: the owner asked for no way in at all, including links from cards and other pages, not just fewer entries in a menu.
