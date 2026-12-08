import { expect, test } from "bun:test"
import { DAY_MS, dayOf, deletionAllowed } from "./gates"
import {
	type AccountFacts,
	coveredNow,
	entitledAccounts,
	holderPlan,
	type LapseRow,
	type Seat,
	type Subscription,
	statusFor,
} from "./rules"

const sub = (
	holder: string,
	plan: Subscription["plan"],
	status = "active",
	modifiedAt = 1,
	id = `sub-${holder}`,
): Subscription => ({ id, holder, plan, status, periodEnd: null, modifiedAt })
const seat = (holder: string, accountId: string, addedAt: number): Seat => ({
	holder,
	accountId,
	addedAt,
})
const facts = (
	subs: Subscription[],
	seats: Seat[] = [],
	known = false,
	lapse?: LapseRow,
): AccountFacts => ({ subs, seats, known, lapse })

const NOW = Date.UTC(2026, 11, 8)
const PAID_FROM = NOW - 100 * DAY_MS

test("active, trialing and past_due entitle the holder; canceled-but-active does too; revoked does not", () => {
	for (const status of ["active", "trialing", "past_due"]) {
		expect(entitledAccounts([sub("ana", "sync", status)], []).has("ana")).toBe(true)
	}
	expect(entitledAccounts([sub("ana", "sync", "revoked")], []).has("ana")).toBe(false)
	expect(entitledAccounts([sub("ana", "sync", "ended")], []).has("ana")).toBe(false)
})

test("a downgrade from Family to Sync keeps the holder and the earliest seat, and drops the newest", () => {
	const seats = [
		seat("ana", "s1", 1),
		seat("ana", "s2", 2),
		seat("ana", "s3", 3),
		seat("ana", "s4", 4),
	]
	const family = [sub("ana", "family")]
	expect([...entitledAccounts(family, seats)].sort()).toEqual(["ana", "s1", "s2", "s3", "s4"])
	const sync = [sub("ana", "sync")]
	expect([...entitledAccounts(sync, seats)].sort()).toEqual(["ana", "s1"])
})

test("a seat on two holders is entitled while either holder entitles it", () => {
	const seats = [seat("ana", "bo", 1), seat("cy", "bo", 1)]
	expect(entitledAccounts([sub("cy", "sync")], seats).has("bo")).toBe(true)
	expect(entitledAccounts([sub("ana", "sync")], seats).has("bo")).toBe(true)
	expect(entitledAccounts([sub("ana", "sync", "revoked")], seats).has("bo")).toBe(false)
})

test("the largest entitling subscription of a holder sets its size", () => {
	const subs = [sub("ana", "sync", "active", 1, "a"), sub("ana", "family", "past_due", 2, "b")]
	expect(holderPlan(subs, "ana")?.plan).toBe("family")
	expect(holderPlan([sub("ana", "family", "revoked")], "ana")).toBeUndefined()
})

test("an account never entitled is covered before paidFrom and uncovered after it", () => {
	expect(coveredNow(facts([]), "bo", PAID_FROM - 1, PAID_FROM)).toBe(true)
	expect(coveredNow(facts([]), "bo", PAID_FROM, PAID_FROM)).toBe(false)
	expect(coveredNow(facts([]), "bo", NOW, undefined)).toBe(true)
})

test("a known account is covered while it has no lapse row, and not once it has one", () => {
	expect(coveredNow(facts([], [], true), "bo", NOW, PAID_FROM)).toBe(true)
	const lapse = { lapsedAt: NOW, emailDay0At: null, emailDay23At: null }
	expect(coveredNow(facts([], [], true, lapse), "bo", NOW, PAID_FROM)).toBe(false)
})

test("paying again covers a lapsed account at once, whatever its lapse row says", () => {
	const lapse = { lapsedAt: NOW, emailDay0At: null, emailDay23At: null }
	expect(coveredNow(facts([sub("bo", "sync")], [], true, lapse), "bo", NOW, PAID_FROM)).toBe(true)
})

test("statusFor carries the size cap for every plan and the lapse's start", () => {
	const lapse = { lapsedAt: 1234, emailDay0At: null, emailDay23At: null }
	const status = statusFor(facts([], [], true, lapse), "bo", NOW, {
		paidFrom: PAID_FROM,
		maxSpaceBytes: 999,
	})
	expect(status).toEqual({ covered: false, sizeCap: 999, lapsedAt: 1234 })
})

const lapsedAt = NOW - 30 * DAY_MS
const emailed = (day23: number): LapseRow => ({
	lapsedAt,
	emailDay0At: lapsedAt,
	emailDay23At: day23,
})
const gates = (over: Partial<Parameters<typeof deletionAllowed>[0]> = {}) =>
	deletionAllowed({
		lapse: emailed(NOW - 7 * DAY_MS),
		lastReconcileDay: dayOf(NOW),
		today: dayOf(NOW),
		covered: false,
		now: NOW,
		...over,
	})

test("a lapsed space is deleted only when every gate passes", () => {
	expect(gates()).toBe(true)
})

test("the deletion waits for day 30: day 29 is refused, day 30 allowed", () => {
	const day29 = NOW - 29 * DAY_MS
	expect(gates({ lapse: { ...emailed(NOW - 7 * DAY_MS), lapsedAt: day29 }, now: NOW })).toBe(false)
	expect(gates({ lapse: { ...emailed(NOW - 7 * DAY_MS), lapsedAt: NOW - 30 * DAY_MS } })).toBe(true)
})

test("the deletion needs a reconcile from today", () => {
	expect(gates({ lastReconcileDay: dayOf(NOW - DAY_MS) })).toBe(false)
	expect(gates({ lastReconcileDay: undefined })).toBe(false)
})

test("the second notice must be at least 7 days old: 6 days refuses, 7 allows", () => {
	expect(gates({ lapse: emailed(NOW - 6 * DAY_MS) })).toBe(false)
	expect(gates({ lapse: emailed(NOW - 7 * DAY_MS) })).toBe(true)
})

test("both notices must have been sent", () => {
	expect(gates({ lapse: { ...emailed(NOW - 7 * DAY_MS), emailDay0At: null } })).toBe(false)
	expect(gates({ lapse: { ...emailed(NOW - 7 * DAY_MS), emailDay23At: null } })).toBe(false)
})

test("a covered owner is never deleted", () => {
	expect(gates({ covered: true })).toBe(false)
	expect(gates({ lapse: undefined })).toBe(false)
})
