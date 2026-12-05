/** Step Tax's edits, apart from its state so each source file stays short: the married and filing choices, one income's
 * kind and one claim value. Nothing is written here. */
import type { Snapshot } from "../lib/contract"
import type { TaxDrafts } from "../lib/view/start/tax"
import { higherClaim } from "../lib/view/start/tax-stored"
import { startAnswersOf } from "./setup-retry.svelte.js"
import type { StartTaxSession } from "./start-tax.svelte.js"

/** A change applied to one person's claims; a child count also sets the higher-rate count it allows. */
function claimChange(
	drafts: TaxDrafts,
	body: ReturnType<typeof startAnswersOf>,
	person: string,
	key: string,
	value: string,
): TaxDrafts {
	const claims = { ...drafts.claims[person], [key]: value }
	if (key === "children") claims["childrenAtHigherRate"] = higherClaim(body, person, value)
	return { ...drafts, claims: { ...drafts.claims, [person]: claims } }
}

/** Whether the visit answers the marriage question, and which way. */
export function setMarried(session: StartTaxSession, snapshot: Snapshot, married: boolean): void {
	session.refusal = null
	session.problems = new Map()
	session.edit(snapshot, (drafts) => ({ ...drafts, married }))
}

/** The filing choice of a married pair with two earners. */
export function setFiling(
	session: StartTaxSession,
	snapshot: Snapshot,
	filing: "separate" | "joint",
): void {
	session.refusal = null
	session.problems = new Map()
	session.edit(snapshot, (drafts) => ({ ...drafts, filing }))
}

/** The kind one income is filed under. */
export function setKind(
	session: StartTaxSession,
	snapshot: Snapshot,
	flow: string,
	kind: string,
): void {
	session.refusal = null
	session.problems = new Map()
	session.edit(snapshot, (drafts) => ({
		...drafts,
		kinds: { ...drafts.kinds, [flow]: kind },
	}))
}

/** One return's claim value: its social security, its children or its parents. */
export function setClaim(
	session: StartTaxSession,
	snapshot: Snapshot,
	person: string,
	key: string,
	value: string,
): void {
	session.refusal = null
	session.problems = new Map()
	const body = startAnswersOf(snapshot)
	session.edit(snapshot, (drafts) => claimChange(drafts, body, person, key, value))
}
