# A household is a sibling of the Scenario, and its anchors are written into the Scenario on save

A plan belongs to a household: an account holder, maybe a partner who joins later, and dependents, each with the age they reach a date at. `traj scenario household` stores that household in a `household` column beside the Scenario's document, and it writes each anchored date into the document when the household is set. The Scenario document stays `sim-core`'s and its only validator stays `check()` (ADR-0024). A household restates no Scenario field.

The store gains schema version 3, which adds `scenario.household` as nullable canonical JSON. The step is an `ALTER TABLE ... ADD COLUMN`, so no existing row is rewritten: a Scenario saved before it has no household, which NULL states.

An anchor is a persisted assignment of one dotted path to a date, whose value is computed from a person:

- age N lands on the last day of the person's birth month in year `born + N`, so someone born 1990-06 turns 60 on 2050-06-30, and someone born 1992-02 turns 60 on 2052-02-29;
- `lifeEnd` is the age `lifeExpectancy`, and `joins` is a partner's join month on its first day;
- `lifeExpectancy` is always required, with no default, because no fact about a person is assumed.

The anchorable paths are the date fields of id-addressed items the published shape marks with `DATE`, so a milestone's date qualifies when the shape publishes it. `--horizon` stays a required flag (ADR-0030); the household never supplies it.

Writes resolve anchors: `scenario household` writes the dates, and `scenario apply` and `scenario fork --set` resolve a stored household onto the incoming document before `check()`. A missing value is filled in, an equal one kept, a different one refused at its path with the anchor in `details`, and an anchor whose item the document no longer holds is dropped and listed in `droppedAnchors`. A document `check()` refuses after its dates are written is reported at the anchor that wrote into the item it names.

**Amended (#447): an employer's share moves with its salary.** When an anchor writes a date field of a Flow, it also writes that field, with exactly the same value, into every Contribution that meets both conditions: its `funding` is `employer`, and every `flow` Measure of its `derive` names the anchored Flow (a share of the Flow's gross). The rule reads the document's shape and never an id, so a Contribution named `salary-employer`, or `match`, follows alike, and one whose `derive` reads another Flow, or two Flows, or whose funding is not `employer`, is left as it is. The household's own anchor wins: a field the household anchors on the Contribution itself is written from that anchor, not copied. `scenario household` applies the rule when it places the anchors (a refusal after placing names the anchor that moved the Flow). `scenario apply` and `scenario fork --set` move no stated value (a differing one is refused, as above), so there the rule only fills: where an anchored date is filled into a Flow, the same field of each such Contribution is filled when the document states none, and a stated one is kept. `anchored` still lists the household's own anchors, one per path. The dates the rule wrote are in `followed`, one `{ path, value, follows }` for each, where `path` is the share's own path and `follows` the anchored one; the key is absent when none moved, so a plan with no share keeps its output. A refusal after placing that the move of a share caused says so: `details.followed` names the share's path and the message adds that the anchor also moves it.

## Considered options

A `sim-core` primitive that takes people was rejected. `sim` has no people and its glossary says callers convert ages to dates; a primitive would give the engine a second model of the plan, and the cores never import each other (AGENTS rule 3).

Resolution at read time was rejected. The stored document would show ages rather than dates, every reader (`projection`, `compare`, `fi`, the dashboard) would need the household, and the `contentHash` would not change when a birth month is corrected, so `fork` and `diff` would report an unchanged plan that changed.

A wrapper document holding the Scenario and the household together was rejected because it would be a second Scenario model beside `sim-core`'s, which ADR-0024 forbids.

## Consequences

A required anchored date must still be stated in the document `scenario apply --file` receives without `--decimal`. That form's `check()` runs before the household resolves, so `flows.<id>.start` cannot be left out even when the household anchors it, and it must be the anchored date itself: the household fills only a missing value and refuses a different one. The refusal names the path, and in that form a conditional hint shows at every anchorable path: if this plan's household anchors the date, write the date `traj scenario show <name>` shows for this item, because any other date is refused; otherwise write the real date. The hint is conditional because the check runs before the command reads the store, so it cannot know whether the plan has a household, or whether that household anchors this path. With `--decimal` the anchors resolve before the check, so an anchored required date may be left out there and the household fills it. An anchored date the shape makes optional, such as `flows.<id>.end`, may be left out, and the household fills it.

A backup written at schema version 2 restores with every household null. The reader keeps an explicit layout per readable schema version and refuses any other, so a restore never guesses a column; a schema 3 backup is refused by an older build (ADR-0038). Export, backup and restore carry the household losslessly, as its canonical JSON text, and `scenario show` prints it.

A household's anchored dates are overwritten by the household, so a person who edits one by hand is refused at apply with the household that would move it, rather than silently losing or keeping the edit. `projection run --set` stays transient and is not re-anchored (ADR-0024).

## Amended (2026-12-01, #1092): `scenario show` states each person's life end

`scenario show --json` adds `household.lifeEnds`, one `{ person, on }` for every person of the household, in household order, where `on` is the date `ageDate(born, lifeExpectancy)` states and `null` when that date falls outside 0001-9998. A plan with no household states none, and the human form prints one line per person after the body (`me: plan to 2093-06-30`) instead of the nested list.

`lifeEnds` is not stored. A `scenario household` write accepts it and drops it, so the household `scenario show` prints saves back unchanged and a stored household never carries a derived date; `canonicalHousehold` writes the document without it. The household still never supplies `--horizon` (ADR-0030): every read that takes one keeps the required flag, and `traj dashboard --horizon-from household` is the one explicit opt-in, stated by the caller, that lets the main plan's household move the Dashboard's horizon (ADR-0090).
