# The Net worth P&L reads the viewing month on demand

On 2026-11-29 the owner asked that the Net worth page's P&L card show the viewing month (`?at=`, [ADR 0033](0033-the-viewing-date-is-one-month-in-the-address.md)) and not the year to date.

## Decision

The card reads one month at a time, when that month is viewed, through a new key of `POST /reread`: `{ "pnlMonth": { "month": "YYYY-MM" } }`. It is a read, sent alone like `path` and `breakdown` ([ADR 0036](0036-cash-flow-reads-reporting-years-and-months.md)), behind the same guards. The client sends a month only; the server derives the dates:

- the As-of month: `report pnl --since YYYY-MM-01 --until <As-of> --json`, titled "P&L, Oct 2026 to date";
- a past month: `report pnl --since YYYY-MM-01 --until <month end> --json`, titled "P&L, Jun 2025".

The server refuses, before `traj` runs, a Snapshot that is not ready (`not_ready`), an As-of that moved (`pnl_month_params_changed`) and a month outside the first history month to the As-of month (`invalid_pnl_month`). A month after the As-of reads nothing: the card says "No ledger figures for a future month." The tab caches each month and forgets them all when a new Snapshot is published.

The Demo reads `demo/pnl/<YYYY-MM>.json`, one file per month from the first history month to the As-of, generated with the Demo snapshot into `public/demo/pnl/` (gitignored, a `demo` output). Both builds ship them, so the loopback Demo (`?demo=1`) and the hosted Demo read the same file through `fetchDemoFile` and never `traj`; `build:hosted` still fails when one is missing. This differs from the breakdown files on purpose: ADR 0036 kept those out of `public/` because they would put about 10 MB into `dashboard.bin`, while the P&L months are about 100 KB.

## Why not a read per month in the Snapshot

The history already spans up to 120 months. A `report pnl` per month in every Snapshot would add as many `traj` runs to every load and every Edit's reload, for a card a person views one month at a time. `reads.pnl` (year to date) stays for Check in and the other pages.
