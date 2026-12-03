import { accountId } from "@trajectonomics/core/ledger"
import type { Scenario } from "@trajectonomics/core/sim"
import { BASELINE_CURRENCY, CROSSING } from "../baseline/kind"
import { baselineOf } from "../baseline/mapping"
import { type AppError, fail, isAppError } from "../errors"
import { PROGRAM_NAME } from "../program-name"
import { firstTransactionDateOf } from "../report/record"
import type { AccountRow, Ledger } from "../store"
import { acceptedScenarioSchemaVersion } from "./document"
import { templateFlowsOf } from "./history-flows"
import { CASH_ACCOUNT } from "./minimal-account"

/**
 * The schema field a refusal names. The dispatch step rewrites it to `--as-of`, the flag the caller
 * typed, and strips the prefix from the message (ADR-0013).
 */
const AS_OF_FIELD = "asOf"

/** One Account the template document declares, at rate `0`. */
type DeclaredAccount = { id: string; kind: "asset" | "liability"; rate: number }

/**
 * The earned and spending Streams the template carries at zero. The Baseline states no run-rate
 * (ADR-0026), so there is nothing to derive them from; a zero Stream changes no figure, and the
 * caller edits the amount and, if needed, the start date (ADR-0044).
 */
function placeholderFlows(asOf: string): Omit<Scenario, "schemaVersion">["flows"] {
	return [
		{
			id: "salary",
			kind: "income",
			earned: true,
			amount: 0,
			frequency: "monthly",
			start: asOf,
			growth: "inflation",
		},
		{
			id: "spending",
			kind: "expense",
			amount: 0,
			frequency: "monthly",
			start: asOf,
			growth: "inflation",
		},
	]
}

/** Every asset and liability leaf, in id order: the Accounts a Scenario must declare (ADR-0044). */
function declaredAccounts(ledger: Ledger): AccountRow[] {
	return ledger.accounts
		.filter(
			(account) =>
				CROSSING[account.type] !== undefined && ledger.chart.isLeaf(accountId(account.id)),
		)
		.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** True when a Ledger asset leaf is open, so a surplus can land in it. */
function isOpenAsset(account: AccountRow): boolean {
	return CROSSING[account.type] === "asset" && account.archivedAt === null
}

/**
 * The Accounts the document declares: the Ledger's own, in id order, plus the minimal template's
 * `cash` when no asset leaf is open, so a plan always has somewhere to land its surplus (ADR-0044
 * amendment). The surplus target is the Ledger's first open asset, or `cash`.
 */
function declaredForTemplate(ledger: Ledger): { accounts: DeclaredAccount[]; surplus: string } {
	const declared = declaredAccounts(ledger)
	const open = declared.find(isOpenAsset)
	const accounts = declared.map((account) => ({
		id: account.id,
		kind: CROSSING[account.type] as "asset" | "liability",
		rate: 0,
	}))
	if (open === undefined) return { accounts: [...accounts, CASH_ACCOUNT], surplus: CASH_ACCOUNT.id }
	return { accounts, surplus: open.id }
}

/**
 * The one refusal left: an As-of before the Ledger's first Transaction, which would apply the
 * Baseline to a record that has not started. It names the date that does start it.
 */
function refusalOf(ledger: Ledger, asOf: string): AppError | null {
	const first = firstTransactionDateOf(ledger.transactions)
	if (first !== null && first > asOf) {
		return fail("invalid_input", {
			path: AS_OF_FIELD,
			message: `${AS_OF_FIELD}: the Ledger's first Transaction is on ${first}, after ${asOf}`,
			hint: `Run "${PROGRAM_NAME} scenario apply --template --as-of ${first}" to start from that date.`,
		})
	}
	return null
}

/**
 * The Scenario document `scenario apply --template --as-of` prints: every asset and liability leaf
 * declared at a zero rate, the two zero Streams or one per row the rates carry, and the surplus,
 * contribution and withdrawal order over the assets. A Ledger with no Transaction starts every
 * Account at zero; a Ledger with no open asset also declares the minimal template's `cash`. The
 * Baseline's own checks run first, and nothing is read from the clock or written to the store.
 */
export function baselineTemplateOf(
	ledger: Ledger,
	asOf: string,
	history?: { months: number },
): string | AppError {
	const mapping = baselineOf(ledger, asOf)
	if (isAppError(mapping)) return mapping
	const refused = refusalOf(ledger, asOf)
	if (refused !== null) return refused
	const flows =
		history === undefined ? placeholderFlows(asOf) : templateFlowsOf(ledger, asOf, history)
	if (isAppError(flows)) return flows
	const version = acceptedScenarioSchemaVersion()
	if (version === undefined) return fail("internal")
	const { accounts, surplus } = declaredForTemplate(ledger)
	const assetIds = accounts.filter((account) => account.kind === "asset").map(({ id }) => id)
	const document = {
		schemaVersion: version,
		currency: BASELINE_CURRENCY,
		economy: { inflation: 0 },
		accounts,
		flows,
		cashflow: {
			surplus: [{ account: surplus }],
			contribute: assetIds,
			withdraw: assetIds,
		},
	}
	return JSON.stringify(document, null, 2)
}
