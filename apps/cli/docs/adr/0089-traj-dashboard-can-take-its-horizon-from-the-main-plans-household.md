# `traj dashboard` can take its horizon from the main plan's household

The Desktop starts `traj dashboard` with `--as-of <today> --horizon <today + 30 years>`. A 23-year-old's plan therefore ends at 53, and the FI answer — the date the plan could stop working — is cut off and wrong: the projection ends before the money runs out or lasts. The household already states each person's `born` (a `YYYY-MM` month) and `lifeExpectancy` (whole years), so the life end the caller meant is already in the ledger.

`traj dashboard` gains `--horizon-from household`, the caller's explicit opt-in. The only accepted value is `household`; any other value is refused as `invalid_input`, as every flag's bad value is (ADR-0013). With the flag, the Snapshot's `projection run`, `fi`, `projection chance` and `projection compare` reads use the later of `--horizon` and the latest `lifeEnds.on` of the main plan's holder and partner; a dependent's life end never moves the horizon. Without a main plan, or when the main plan has no household, they use `--horizon`, which stays required: the opt-in narrows nothing about the flag.

Every other command keeps "the household never supplies the horizon" (ADR-0048, ADR-0030): `projection run`, `fi`, `projection chance` and `projection compare` still take the required `--horizon` from the caller, and nothing reads a household to move it. The opt-in is a dashboard parameter, not a household rule, because the Dashboard is the one caller that already reads the ledger's main plan and can state which date its pages end at.

The Dashboard reads the main plan's `scenario show` once, after stage one names the main plan and before stage two is planned. `horizonOf` in the web Snapshot picks the date by comparing the CLI's ISO strings, never by adding years: the Dashboard computes no date. The Snapshot's `params.horizon` records the horizon the reads used, so the pages that state the end date (the viewing date, the P&L months) show the household's, and `traj dashboard` prints that horizon in its result. A `scenario show` that fails stops the run rather than falling back silently to a horizon the caller did not ask for.

## Consequences

The Desktop passes `--horizon-from household` beside its thirty-year `--horizon`, so a plan with a household ends at the later of the two. A plan with no household keeps today's behavior, byte for byte.

A `scenario show` read joins the Dashboard's reads when the flag is given; `scenario show` is already a read leaf, and it is not stored in the Snapshot, so the served document keeps its shape.

`--horizon` stays required. A Snapshot made before this ADR has no `horizonFrom`, which reads as `null`: `--horizon` alone.
