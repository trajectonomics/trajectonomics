import type { BillingDb } from "./db"
import { allRows } from "./facts"
import { dayOf } from "./gates"
import { subscriptionFor } from "./polar-api"
import { listSubscriptions } from "./polar-list"
import { entitledAccounts, type PolarProduct, type Seat, type Subscription } from "./rules"
import {
	endSubscription,
	grantAccounts,
	lapseAccount,
	markReconciled,
	upsertSubscription,
} from "./writes"

/**
 * The daily reconcile (relay ADR 0002, decision 9). The decisions are in `reconcilePlan`, a pure function over the
 * listing and the stored rows; `runReconcile` only reads, batches the writes, and reports what it did.
 */

export type ReconcileInput = {
	readonly listed: readonly Subscription[]
	readonly stored: readonly Subscription[]
	readonly seats: readonly Seat[]
	readonly known: ReadonlySet<string>
	readonly lapsed: ReadonlySet<string>
}

export type ReconcileDecisions = {
	readonly upserts: readonly Subscription[]
	readonly ended: readonly string[]
	readonly grant: readonly string[]
	readonly lapse: readonly string[]
}

/**
 * Whether Polar's copy replaces the stored row: it is newer, or the stored row is `ended`, the status a reconcile
 * gives a subscription its listing lacked. That mark keeps Polar's `modified_at`, so a subscription that comes back
 * with the same time must still win, or a paying account would lapse.
 */
const replaces = (polar: Subscription, stored: Subscription): boolean =>
	polar.modifiedAt > stored.modifiedAt || stored.status === "ended"

/** The stored subscriptions once the listing is applied: a listed one wins only when newer, and one it lacks ends. */
function afterState(
	stored: readonly Subscription[],
	listed: readonly Subscription[],
): Subscription[] {
	const storedById = new Map(stored.map((sub) => [sub.id, sub]))
	const listedById = new Map(listed.map((sub) => [sub.id, sub]))
	const ids = new Set([...storedById.keys(), ...listedById.keys()])
	return [...ids].flatMap((id) => {
		const before = storedById.get(id)
		const now = listedById.get(id)
		if (now !== undefined && (before === undefined || replaces(now, before))) {
			return [now]
		}
		if (before === undefined) return []
		return [
			now === undefined && before.status !== "ended" ? { ...before, status: "ended" } : before,
		]
	})
}

export function reconcilePlan(input: ReconcileInput): ReconcileDecisions {
	const storedById = new Map(input.stored.map((sub) => [sub.id, sub]))
	const listedIds = new Set(input.listed.map((sub) => sub.id))
	const upserts = input.listed.filter((sub) => {
		const before = storedById.get(sub.id)
		return before === undefined || replaces(sub, before)
	})
	const ended = input.stored
		.filter((sub) => !listedIds.has(sub.id) && sub.status !== "ended")
		.map((sub) => sub.id)
	const entitled = entitledAccounts(afterState(input.stored, input.listed), input.seats)
	const lapse = [...input.known].filter((id) => !entitled.has(id) && !input.lapsed.has(id))
	return { upserts, ended, grant: [...entitled], lapse }
}

export type ReconcileResult = "skipped" | "failed" | "done"

/**
 * Lists every page, then in one batch upserts the listing, ends what it no longer has, covers every entitled
 * account, starts the lapse of each known account that is no longer entitled, and marks today as reconciled.
 * A listing that fails records nothing.
 */
export async function runReconcile(input: {
	readonly db: BillingDb
	readonly api: string
	readonly token: string | undefined
	readonly products: readonly PolarProduct[]
	readonly now: number
}): Promise<ReconcileResult> {
	if (input.token === undefined) return "skipped"
	const listing = await listSubscriptions(input.api, input.token)
	if (listing === undefined) return "failed"
	const listed = listing.flatMap((polar) => {
		const sub = subscriptionFor(polar, input.products)
		return sub === undefined ? [] : [sub]
	})
	const decisions = reconcilePlan({ listed, ...(await allRows(input.db)) })
	await input.db.batch([
		...decisions.upserts.map((sub) => upsertSubscription(input.db, sub)),
		...decisions.ended.map((id) => endSubscription(input.db, id)),
		...grantAccounts(input.db, decisions.grant, input.now),
		...decisions.lapse.map((id) => lapseAccount(input.db, id, input.now)),
		markReconciled(input.db, dayOf(input.now), input.now),
	])
	return "done"
}
