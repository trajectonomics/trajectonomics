---
status: accepted
---

# The Dashboard adds and closes accounts

Issue #1092's first Accounts screen writes every account and its first value in one Edit, and the later
account lists need a Close. The CLI gained `traj account add --file -` for the first
([cli ADR 0088](../../../cli/docs/adr/0088-account-add-takes-a-document-of-accounts-each-with-an-optional-first-value.md)),
and [web ADR 0050](0050-the-dashboard-creates-the-ledger-on-a-persons-click.md) established how a new
Edit joins the closed list, runs through the guarded loopback path and re-reads the Snapshot. This
record adds the two account Edits; the screens that send them are later work.

## Decision

- `add-accounts` joins the closed Edit list. Its body is strict: `date?`, and 1 to 50 rows of
  `{ name, type, currency: "THB", parent?, value? }`, where `type` is one of the CLI's five account
  types and `value` is a plain decimal string. A comma in a value is refused here, because the page
  strips commas before it sends. `date` is required when a row states a value; with no values it is ignored.
- The argv builder is pure. With values it prepends `{ name: "Opening balances", type: "equity",
  currency: "THB" }` unless a row already states an equity Opening balances (a row of that name with another type is left to the CLI, which refuses the repeated name at that row), and writes `against: "Opening
  balances"` and `date` with the rows in the order they arrived. With no values the document is only
  `{ accounts }`. The write is `account add --file - --dry-run --json`, then the same command without
  `--dry-run`; the document goes on stdin both times ([cli ADR 0088](../../../cli/docs/adr/0088-account-add-takes-a-document-of-accounts-each-with-an-optional-first-value.md)).
- `close-account` joins the closed list with a strict body `{ account }`, an id and never a name. Its
  write is `account close <id> --dry-run --json`, then the real run. The CLI returns
  `status: "already_archived"` with exit 0 for an account that is already archived: that is a success,
  so a second Close writes nothing and the Snapshot is read again.
- A refusal of the dry run writes nothing and is answered as the CLI's own error envelope, at status
  200 with the `code`, `message`, `hint`, `details` and dotted `path` it printed, so the page can mark
  the row at, for example, `document.accounts.2.value`. The index is the built document's: when
  Opening balances is prepended, row N of the Edit's body is `document.accounts.N+1`. The codes the page must show include
  `account_name_taken`, `valuation_value_negative`, `invalid_input`, `INVALID_ACCOUNT_HIERARCHY`,
  `not_found`, `valuation_account_invalid`, `valuation_against_invalid`, `account_archived` and
  `database_busy`. No new server code is added, and the whole
  Snapshot is re-read after either write, leaving the plan list unchanged.
- Both Edits run through the existing guards and the ledger gate of [web ADR 0050](0050-the-dashboard-creates-the-ledger-on-a-persons-click.md):
  before `create-ledger` they answer `409 no_ledger`; afterwards every other request is guarded as
  before.

## Considered options

- **One `account add` and one `account value` per row.** Rejected: that is many writes for one Edit,
  and a failure between them leaves a half-created screen. [cli ADR 0088](../../../cli/docs/adr/0088-account-add-takes-a-document-of-accounts-each-with-an-optional-first-value.md)
  writes the whole document in one transaction.
- **A server-side balance check before Close.** Rejected for this PR: the page will disable Close
  unless the CLI's net-worth string for the account is `"0.00"` (#1092 PR 6), so the server would
  duplicate a rule the page owns. An archived account keeps its balance in net worth.

## Consequences

- The first Accounts screen is one Edit, and a retry of it is idempotent: rows already created are
  `exists` and their stated values are `skipped` ([cli ADR 0088](../../../cli/docs/adr/0088-account-add-takes-a-document-of-accounts-each-with-an-optional-first-value.md)).
- Closing an account the plan names is not checked here; what the projection does then stays for the
  close PR (#1092 §7).
- [cli ADR 0046](../../../cli/docs/adr/0046-traj-dashboard-edits-scenarios-on-loopback.md) records the
  amendment; the Host, Origin, token, `application/json`, 1 MiB and one-at-a-time rules are unchanged.
