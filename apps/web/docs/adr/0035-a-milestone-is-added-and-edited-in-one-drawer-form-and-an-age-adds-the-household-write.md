---
status: accepted
---

# A Milestone is added and edited in one drawer form, and an age adds the household write

[#938](https://github.com/trajectonomics/trajectonomics/issues/938): a person cannot add a Milestone from the Dashboard. The only Milestone the page writes is the guided plan's `stop-work` ([ADR 0031](0031-a-guided-first-plan-is-one-edit-that-saves-a-plan-and-its-household.md)), and the Milestones page and the Plan page's Milestones tab only read. A Milestone is the plan's own "when" (sim ADR 0012): a name, `combine` (`all` or `any`) and one or more Criteria of four kinds. This form writes them in plain words, with nothing filled in, and every figure stays the CLI's ([ADR 0002](0002-the-cli-is-the-only-source-of-figures.md)).

## Decision

### Where

- **"New milestone"** on `/milestones/` and on the Plan page's Milestones tab. Each Milestone card on both gets **Edit** and **Delete**, placed outside the card's link. All three open the shared right-side drawer (`Drawer.svelte`), as the plan-item forms do.
- The controls show only when the edit session has a token, and never in the Demo snapshot, the hosted Demo or `vite preview` ([ADR 0008](0008-the-dashboard-edits-scenarios-through-traj-on-loopback.md), [ADR 0028](0028-the-hosted-demo-is-a-second-build-target-with-no-edit-client.md)). They act on the plan the address names, with the document and hashes of that plan's `scenario show` Read; a plan with no document gets no controls.

### The form

- **Name** (required) writes `displayLabel` (sim ADR 0032), trimmed before it is sent, because `traj` refuses untrimmed text. A new Milestone's id is the name as a slug (`slugId`, then `uniqueId` against the plan's Milestone ids), as the Flow form makes a Flow's id. An existing Milestone keeps its id; a rename changes only its label.
- **Conditions**: one or more, each with a kind chosen from five, in plain words:

  | Form kind | Writes | Fields, each unchosen or empty at first |
  |---|---|---|
  | On a date | `date` criterion | date |
  | At an age | `date` criterion whose `on` a household age anchor pins | person (the household's people, by their words), age in whole years |
  | Some months after another milestone | `milestone` criterion | milestone (the plan's other Milestones), after or before, whole months (before is written as a negative `months`) |
  | When a figure reaches an amount | `metric` criterion | figure, at least or at most, amount (major units, `typedAmount`), money terms |
  | When one figure reaches N times another | `multiple` criterion | figure, at least or at most, times, the other figure, money terms |

  A figure is one of: net worth, accessible net worth, all assets, unlocked assets, liabilities, the Accounts you choose (a checklist of the plan's Accounts by their ledger names), the next 12 months of spending, the last 12 months of spending. The money terms are "In today's money" (`real`) and "In each year's money" (`nominal`). "At an age" is offered only when the plan has a household with at least one person; otherwise it is shown disabled with a link to the Household page.
- **Combine**: with one condition it is written as `all`, since one Criterion holds the same way under either word. With two or more the form shows "All of these" or "Any of these", unchosen until the person picks one (for an existing Milestone, its stored word).
- **No defaults.** No date, age, months, amount, multiple, figure, comparison or terms is filled in, as on the Withdrawals and Estate forms ([ADR 0013](0013-the-withdrawals-page-reads-what-a-spending-rule-pays-and-writes-it-as-one-flow.md), [ADR 0014](0014-the-estate-page-reads-what-heirs-would-receive-and-writes-the-estate-block.md)). Each unchosen field is a problem at that field, and nothing is sent.
- **Shape checks only.** A date is `YYYY-MM-DD`, an age and months are whole numbers, an amount is `typedAmount`, and times is digits with at most two decimal places. `traj` decides the rest.
- **Times is written exactly.** The typed text becomes `num` and `den` by string operations: the digits without the point are `num`, and `den` is 1, 10 or 100 by the number of decimal places (`25` → 25/1, `27.5` → 275/10). A stored `den` of 1, 10 or 100 is shown back as that text by the same string operations. No money is computed: it is a ratio the CLI compares in integers (sim ADR 0012).
- **Criterion ids.** A new Criterion takes its form kind's word as its id (`date`, `age`, `after`, `amount`, `multiple`), with `uniqueId` inside the Milestone. An existing Criterion keeps its id while its form kind stays the same; a Criterion whose kind changes, and every new one, gets an id that no stored Criterion of the Milestone holds (the stored ids are taken first, so a removed id is never reused in the same save), so an anchor on an old id is dropped by `traj` (cli ADR 0048) and never refuses the new value.
- **What the form cannot show is never rewritten.** A Milestone whose entry does not parse as the contract's Milestone, or that holds a Criterion the form cannot show (a `den` other than 1, 10 or 100, an `accounts` Metric naming an Account the plan does not hold, or a date pinned to a person's life end or joining), has no Edit button; its card says to change it with `traj scenario apply`. Delete is still offered.

### Saving

- **The plan write** is one `apply-plan` Edit naming the `contentHash` the page read, with the document whose `milestones` hold the edited Milestone in its place, or the new one last. It is skipped when the document is unchanged (only an age moved).
- **An age adds the household write.** `traj scenario household` refuses an anchor whose item the plan does not hold (`the Scenario holds no item at …`), so the plan is written first and the anchor second, the order the guided plan's `stop-work` uses (ADR 0031). The anchor is `{ path: "milestones.<id>.criteria.<criterionId>.on", person, age }`, put into the household the plan write returned (its `scenario show` in the new Snapshot, because the apply may have dropped an anchor whose Criterion is gone, cli ADR 0048) with `householdWithAnchor`, and saved as one `set-household` Edit naming that Snapshot's `householdHash`. When the plan write was skipped, the household read is the base. A new age Criterion's `on` is written as the Snapshot's As-of, a placeholder the household write overwrites, as `stopWork` does; an existing one keeps its stored `on`, which still equals its anchor, so the apply keeps it. The household write is skipped when every anchor the save states is already stored at its path with the same person and age; the order of the household's anchors is not compared.
- **A refused household write puts the plan back.** The household write is refused in its dry run, so nothing of it is written, but the plan write already holds. The form then runs one more `apply-plan` of the document it read, naming the hash the plan write returned. When the plan write dropped anchors (the household it returned holds fewer than the household read), it then runs one `set-household` of the household read, naming the hash the put-back returned, so the plan and its household are both as they were. It does so only when the household the put-back returned is the one the plan write left: the household hash moves with another writer's change too, so a household that changed in between is never written over (cli ADR 0055); the form then keeps the stale notice and says the removed ages were not put back. It shows the refusal at the person or age field; a `scenario_changed` refusal keeps the stale notice and Reload. If a put-back write is refused, the form says, for the whole form, that the Milestone was saved but its ages were not set, and to Reload to see the plan as it is.
- **No new Edit kind.** Both writes are Edits of the closed list, each with its dry run, its hash and its pinned argv. The sequence lives in the form's client code; which writes a save needs is decided by a pure function (`milestoneSaves`) that the tests pin.
- **Refusals land on their fields.** A path comes in two forms, as on the Estate form: the core names a Milestone and a Criterion by index (`document.milestones.0.criteria.1.amount`) and the decimal conversion by id (`document.milestones.retire.criteria.amount.amount`). The mapping matches each segment against the ids the save sent first and their indexes second. `id` and `displayLabel` land on the name, `combine` on combine, and a Criterion's `on`, `milestone`, `months`, `metric` (`metric.accounts` on the Account checklist), `op`, `amount`, `base`, `num` or `den`, and `terms` on that condition's field. A household refusal (`document.anchors.<n>…`, or a conflict at the anchored path) lands on the person and age of the condition that anchor pins. The CLI's own sentence is shown; any other path is shown for the whole form. `scenario_changed` shows the stale notice with Reload, as every form does.

### Delete

- **Refused in the page when something names it.** Before anything is sent, `milestoneReferences(document, id)` lists every item that names the Milestone: a Flow's `startAt` or `endAt`, an Account's `payout.startAt` or `payout.endAt`, and another Milestone's `milestone` Criterion. When the list is not empty, Delete sends nothing and says so in plain words, naming each item as every page names it ([ADR 0029](0029-plan-items-are-named-by-what-a-read-states-and-never-made-up.md)) with what it does ("Salary stops at it", "Retire fires 6 months after it"), and asks the person to change those first.
- **Otherwise** a confirmation, then one `apply-plan` of the document without the Milestone; deleting the last one leaves the `milestones` key out, because `traj` refuses an empty list (`MISSING_KEY`, sim ADR 0012). An anchor on one of its Criteria is dropped by `traj` (`droppedAnchors`, cli ADR 0048); the household is not written. An `UNKNOWN_MILESTONE` refusal the page's list missed is shown in the CLI's words.

### Out of scope

- "Try as a what-if" is a follow-up issue: a new Milestone would be an Addition and an edited one a Set of the whole Milestone, and an age needs a household the what-if does not carry.

## Considered options

- **A new Edit kind that writes the plan and the household together.** Rejected for this form: it would add to the closed list, its guards and the CLI binary what two existing Edits already do, and ADR 0031's two-write Edit exists because a new plan has no hash to name yet. Here the plan exists.
- **The household first, then the plan.** Not possible: `traj scenario household` refuses an anchor whose item the plan does not hold.
- **Leave a refused age saved on the As-of.** Rejected: the plan would show a Milestone firing on the As-of that the person never chose.
- **"At an age" as the page's own date.** Rejected: the page computes no date and no age; the household write states it.
- **Restrict "N times" to a year of spending as the other figure.** Rejected: sim ADR 0012 allows any Metric as the base, and a narrower form would leave stored Milestones it could not edit.
- **A default comparison of "at least", or terms of today's money.** Rejected: a default reads as advice, and the engine requires both.

## Consequences

- The Milestones page and the Plan page's Milestones tab have Edit controls; the Demo and the hosted Demo show none.
- `src/lib/contract/` gains a typed decimal Milestone, taken from `traj schema scenario apply --json`; the document's `milestones` stay `unknown[]` entries, so an entry the form does not edit serializes exactly as it was read.
- A save with an age is two Snapshot round trips (three when the household write is refused), each as long as one Snapshot.
- `scripts/milestone-form.test.ts` adds, edits and deletes a Milestone of each kind against the workspace `traj` under a scratch `TRAJ_HOME` with `DO_NOT_TRACK=1`, and pins the refusal paths in both forms.
