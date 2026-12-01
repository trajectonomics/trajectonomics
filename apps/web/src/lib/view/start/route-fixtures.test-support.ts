import type {
	AccountList,
	HouseholdDocument,
	ScenarioDocument,
	ScenarioShow,
	Snapshot,
	TaxProfile,
} from "../../contract"
import { brandHouseholdHash } from "../../contract/household-hash.test-support"
import { noLedger } from "./fixtures.test-support"
import { BLANK_NET_WORTH, withLedger } from "./ledger-fixtures.test-support"

/** One ledger Account a fixture may open. */
export type LedgerAccount = AccountList["accounts"][number]

/** A single earner's tax profile, as `scenario tax` stores it. */
const TAX: TaxProfile = {
	tax: "th-2026",
	filingStatus: "single",
	children: 0,
	childrenAtHigherRate: 0,
}

/** One adult's job in a fixture household, as the contract states it. */
type Work = NonNullable<HouseholdDocument["people"][number]["work"]>

/** The household the setup writes: a holder, with `work` unless the fixture says otherwise. */
export function setupHousehold(options: { readonly work?: Work | null } = {}): HouseholdDocument {
	const work = options.work === undefined ? "teacher" : options.work
	return {
		schemaVersion: 3,
		people: [
			{
				id: "me",
				displayLabel: "Ploy",
				role: "holder",
				born: "2003-06",
				lifeExpectancy: 90,
				gender: "woman",
				...(work === null ? {} : { work }),
			},
		],
		anchors: [],
		owners: [],
	}
}

/** One income or expense Flow, at a monthly amount that changes no test's meaning. */
export function flow(id: string, kind: "income" | "expense"): ScenarioDocument["flows"][number] {
	return { id, kind, frequency: "monthly", start: "2026-12-01", amount: "1000.00" }
}

/** One plan's parts, all optional so a test states only what it asks. */
export interface PlanParts {
	readonly household?: HouseholdDocument | null
	readonly flows?: ScenarioDocument["flows"]
	readonly milestones?: unknown[]
	readonly taxed?: boolean
	/** The hashes the plan states, which a test changes to move the Snapshot on. */
	readonly contentHash?: string
	readonly householdHash?: string
}

/** A `scenario show` of one plan named "My plan" unless the caller says otherwise. */
export function planShow(name: string, parts: PlanParts = {}): ScenarioShow {
	const household = parts.household === undefined ? setupHousehold() : parts.household
	return {
		scenario: {
			id: `id-${name}`,
			name,
			contentHash: parts.contentHash ?? "jcs1:sha256:abc",
			forkedFrom: null,
			version: 1,
			createdAt: "2026-11-30T00:00:00.000Z",
			updatedAt: "2026-11-30T00:00:00.000Z",
			document: {
				currency: "THB",
				accounts: [],
				flows: parts.flows ?? [],
				...(parts.milestones === undefined ? {} : { milestones: parts.milestones }),
			},
			household,
			householdHash: brandHouseholdHash(parts.householdHash ?? "jcs1:sha256:def"),
			...(parts.taxed === true ? { tax: TAX, taxed: true } : {}),
		},
	}
}

/** A Snapshot whose ledger holds one main plan and any accounts given. */
export function planLedger(
	options: {
		readonly name?: string
		readonly accounts?: readonly LedgerAccount[]
		readonly parts?: PlanParts
	} = {},
): Snapshot {
	const name = options.name ?? "My plan"
	const base = withLedger(noLedger(), [...(options.accounts ?? [])], [name], BLANK_NET_WORTH)
	const list = base.reads.scenarios
	if (!list.ok) throw new Error("the fixture's ledger is missing")
	list.data.scenarios = list.data.scenarios.map((row) => ({ ...row, main: true }))
	return {
		...base,
		reads: {
			...base.reads,
			documents: { [name]: { argv: [], ok: true, data: planShow(name, options.parts) } },
		},
	}
}
