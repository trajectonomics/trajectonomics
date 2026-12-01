# A mid-year plan can count no income before the As-of

Status: accepted. Not yet released.

The onboarding flow (#1092) sets tax up in the current year, often months after 1 January. A Levy's
period is the tax year, so a Projection whose As-of falls inside that period needs a Carry-in record
for it: what the period had already tallied and prepaid before the As-of (ADR-0032). The Dashboard
passes no `--carry-in`; it is fixed at launch, and the Levy ids do not exist until the person saves
tax mid-session. A record stored on the Levy would clear the profile on the next tax write and go
stale every January. So a plan with tax set up mid-year failed `projection run`, the monthly run and
`fi` with exit 2, and the Dashboard showed three failed reads.

## Decision

- **`traj scenario tax <plan> ... --earlier-income none|ask`** stores one profile item,
  `earlierIncome: "none"`. `none` means nothing earned or prepaid before the As-of is counted in the
  tax period the Projection starts inside. `ask` removes the item; a whole `--tax` write without the
  flag drops it, as a whole write drops every other profile item. `--merge` and `--from-stored`
  keep a stored value when the flag is not given.
- **The read fills one record.** Where the CLI decides the current period's record is missing
  (`completed()` in `projection/carryin-needed.ts`), a CLI-written Levy of a plan whose profile says
  `earlierIncome: "none"` gets the empty record instead of the refusal: `tallies: []` and
  `prepaid: "0.00"` internally, with no class stated and none rested, because the assumption is the
  plan's and not a claim about any one class. The result echoes it with `source: "assumed"` and the
  sentence `No income before {asOf} is counted in the {year} tax year.` The caller's own
  `--carry-in` record for the period still wins. When only some of the period's Returns are
  assumed, the sentence names the assumed Levies instead, so a caller's own record for the other
  Return still counts its income. On a separate plan whose Returns share a home loan, each record
  fills the other Return's classes, and an assumed record states none to fill them from: a caller
  record for one Return there still needs one for the other, and the CLI refuses as before rather
  than read the other Return's income and shared income as nothing and over-claim the loan. A Levy this build did not write, and a plan without the key, still
  refuse exactly as before, and a plan without the key prints the same bytes as today.
- **The assumption belongs to the plan, not the command.** Every projection leaf reads the stored
  profile, so `projection run`, `fi`, `projection chance`, `projection path`, `projection
  allowances`, `compare` and the Dashboard's Snapshot read the same key with no new argv. The
  Dashboard's Edit sends `--earlier-income none` on a whole tax write so a first mid-year save gets
  the assumption; its carry-in view names the assumed record and repeats the note.
- **The cost is stated.** The open year is understated every year the As-of is mid-year: the months
  before the As-of are counted as no income and no prepayment, while the Flows from the As-of are
  taxed. The first full year, which onboarding shows, is unaffected. The result's note says so
  beside the existing sentence that the year is charged on the Flows from the As-of.

## Considered options

**Asking for income and prepayments so far this year** was rejected for onboarding: it adds a field
per person, needs the same answers every January, and goes stale as soon as a payslip arrives. The
owner's recommended answer was to count from today (G4 in the #1092 design).

**Storing a Carry-in record on the Levy** was rejected. It would be cleared by the next
`scenario tax` write, because the CLI writes the Levy and keeps the profile, and it would need
updating every January. The profile already exists to say what a write assumed.

**Deriving the empty record from the Levy alone** was rejected. A Levy is a document the caller may
write by hand (ADR-0032); the CLI cannot know that a Levy it did not write counted nothing, which is
why it refuses those today. The stored profile is the CLI's own record of what it wrote.

## Consequences

A plan set up mid-year projects without a Carry-in record, at the cost of understating the current
tax year. A plan with no `earlierIncome` key behaves and prints exactly as before. The stored tax
profile gains one optional key, so no database migration is needed. An older `traj`, built before
this change, reads that profile with a strict schema that has no such key, so it exits 1 `internal`
on `scenario show` and on `--merge` for a flagged plan: the flag is forward-only, and dropping it
would need a migration. The assumption survives a transient `--set` that moves a Levy's period,
because the read fills the moved period for the Levy by its id and the profile is the stored one; a
stored write that changes the Levy by hand clears the profile (`taxKept`), and the assumption with
it. The flag is part of `traj schema scenario tax` and its help, and an example runs it in the
help-examples test (ADR-0043). The Dashboard's contract decodes the key and the assumed Carry-in
source.
