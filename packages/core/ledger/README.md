# @trajectonomics/ledger

Pure double-entry ledger domain: accounts, balanced postings, balances, statements, header rollups, chart conflicts, net worth, P&L. No I/O.

## Agent Skills

Configured with [Matt Pocock's skills](https://github.com/mattpocock/skills) for AI engineering workflows. See [AGENTS.md](./AGENTS.md).

## Commands

```bash
bun install
bun test
bun run typecheck
bun run build       # tsdown: dist/ with esm + cjs + d.ts
bun run lint        # Biome, zero warnings
bun run format      # Biome format + import order, writes files
bun run check       # lint + typecheck + test + build + lint:package
```

Build `../money` first (`bun run --cwd ../money build` from this package, or `bunx turbo run build --filter=@trajectonomics/ledger --concurrency=2` from the root): the ledger `dist/` imports `@trajectonomics/money`, so building ledger alone leaves a `dist/` that fails to import.

## Example

Amounts are Minor Units: `amount: 10000` is 100.00 THB, not 10,000.00 THB — passing major units is a 100x error. Save this as `example.mjs` in a consumer package that depends on `@trajectonomics/ledger`, after the build above, and run `bun example.mjs`:

```js
import { balances, createChartOfAccounts, simple, trialBalance } from "@trajectonomics/ledger"

const chart = createChartOfAccounts([
	{ id: "cash", type: "asset", currency: "THB" },
	{ id: "food", type: "expense", currency: "THB" },
])
// amount is MINOR units: 10000 = 100.00 THB, not 10,000.00 THB.
const tx = simple(
	{ id: "t1", date: "2026-01-01", debit: "food", credit: "cash", amount: 10000 },
	chart,
)
console.log(JSON.stringify(balances([tx], "2026-01-31", chart)))
console.log(JSON.stringify(trialBalance([tx], "2026-01-31", chart).totals))
```

Output:

```text
[{"entityId":"default","accountId":"cash","currency":"THB","amount":-10000},{"entityId":"default","accountId":"food","currency":"THB","amount":10000}]
[{"entityId":"default","currency":"THB","debit":10000,"credit":10000}]
```

`linkedTo` is carried verbatim and NOT verified at this layer; audit-chain checks belong to the reversal/amendment helpers and the caller.

## Error codes

Every rejection throws `LedgerValidationError`, whose `code` is a member of the `LedgerErrorCode`
union. Read `code`: it is the contract. `message` and `reason` are prose for a human and are never
parsed. `field` is a diagnostic path, not a discriminator: report it, do not branch on it.

The set of codes only grows, because adding one is how a new rule becomes legible. A code is never
widened, re-pointed at another rule, or reused. Renaming or removing a code is a breaking change.

Because the union grows, a `switch` over `LedgerErrorCode` must carry a total `default` — do not
finish it with an `assertNever` helper:

```ts
switch (error.code) {
	case "UNKNOWN_ACCOUNT":
		return `No such account: ${error.field}`
	default:
		// A code this version does not know. Still a rejected call, with no result.
		return `Rejected (${error.code})`
}
```

A `Record<LedgerErrorCode, string>` of display messages is exhaustive by design, so it breaks when a
code is added. Where that pin is not worth it, build a `Partial<Record<LedgerErrorCode, string>>` and
fall back at the call site:

```ts
const messages: Partial<Record<LedgerErrorCode, string>> = {
	// the codes you want custom wording for
}
const text = messages[error.code] ?? `Rejected (${error.code})`
```

While the major version is 0, a caret range such as `^0.1.0` admits patch releases only, so a new
code arrives only in a minor version you choose to take. From 1.0, a new code arrives in a major
version.

## Releasing

This package is not published. It ships inside the `traj` CLI's binaries through
[`packages/core`](../README.md), so a change here reaches users in the next `cli-vX.Y.Z` release; see
[docs/runbooks/release.md](../../../docs/runbooks/release.md). `package.json` says
`0.0.0-development` on purpose and is never edited by hand.
