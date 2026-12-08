import type { PlanDetail } from "../plan"

/**
 * The billing rules (relay ADR 0002, decisions 8 and 9). Pure: data in, data out, no I/O and no clock. The D1 reads
 * and writes live beside them, and the clock is always passed in.
 */

export const PLAN_NAMES = ["sync", "family", "founding"] as const
export type PlanName = (typeof PLAN_NAMES)[number]
export type Interval = "month" | "year"

/** One product in `RELAY_POLAR_PRODUCTS`: `<plan>-<interval>:<product id>`. */
export type PolarProduct = {
	readonly plan: PlanName
	readonly interval: Interval
	readonly productId: string
}

/** The seats a plan covers, the holder included. */
const SIZES: Readonly<Record<PlanName, number>> = { sync: 2, family: 5, founding: 2 }
/** Polar statuses that entitle: a canceled subscription stays `active` until its period ends. */
const ENTITLING: ReadonlySet<string> = new Set(["active", "trialing", "past_due"])

export const sizeOf = (plan: PlanName): number => SIZES[plan]

export type Subscription = {
	readonly id: string
	readonly holder: string
	readonly plan: PlanName
	readonly status: string
	readonly periodEnd: number | null
	readonly modifiedAt: number
}
export type Seat = { readonly holder: string; readonly accountId: string; readonly addedAt: number }
export type LapseRow = {
	readonly lapsedAt: number
	readonly emailDay0At: number | null
	readonly emailDay23At: number | null
}
/** What the D1 rows say about one account and the holders it sits under. */
export type AccountFacts = {
	readonly subs: readonly Subscription[]
	readonly seats: readonly Seat[]
	readonly known: boolean
	readonly lapse: LapseRow | undefined
}

/** The holder's entitling subscription with the largest size, if it has one. */
export function holderPlan(
	subs: readonly Subscription[],
	holder: string,
): Subscription | undefined {
	let best: Subscription | undefined
	for (const sub of subs) {
		if (sub.holder !== holder || !ENTITLING.has(sub.status)) continue
		if (best === undefined || SIZES[sub.plan] > SIZES[best.plan]) best = sub
	}
	return best
}

/** The accounts one holder entitles: the holder, then its earliest seats up to the size. A downgrade drops the newest. */
export function entitledFor(
	holder: string,
	subs: readonly Subscription[],
	seats: readonly Seat[],
): string[] {
	const sub = holderPlan(subs, holder)
	if (sub === undefined) return []
	const mine = seats
		.filter((seat) => seat.holder === holder && seat.accountId !== holder)
		.sort((a, b) => a.addedAt - b.addedAt || (a.accountId < b.accountId ? -1 : 1))
	return [holder, ...mine.slice(0, SIZES[sub.plan] - 1).map((seat) => seat.accountId)]
}

/** Every account entitled by any holder in the list. */
export function entitledAccounts(
	subs: readonly Subscription[],
	seats: readonly Seat[],
): Set<string> {
	const holders = new Set(subs.map((sub) => sub.holder))
	return new Set([...holders].flatMap((holder) => entitledFor(holder, subs, seats)))
}

/**
 * Whether an account is covered now: entitled, or before the paid start, or known with no lapse row. `paidFrom` is
 * `undefined` only when billing is off, and then every account is covered.
 */
export function coveredNow(
	facts: AccountFacts,
	accountId: string,
	now: number,
	paidFrom: number | undefined,
): boolean {
	if (entitledAccounts(facts.subs, facts.seats).has(accountId)) return true
	if (paidFrom === undefined || now < paidFrom) return true
	return facts.known && facts.lapse === undefined
}

/** The plan status the core reads for an account. `lapsedAt` starts the pause clock (relay ADR 0002, decision 8). */
export function statusFor(
	facts: AccountFacts,
	accountId: string,
	now: number,
	settings: { readonly paidFrom: number | undefined; readonly maxSpaceBytes: number },
): PlanDetail {
	return {
		covered: coveredNow(facts, accountId, now, settings.paidFrom),
		sizeCap: settings.maxSpaceBytes,
		lapsedAt: facts.lapse?.lapsedAt ?? null,
	}
}
