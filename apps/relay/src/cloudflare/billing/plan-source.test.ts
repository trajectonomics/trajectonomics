import { expect, test } from "bun:test"
import { resolvedOrUncovered } from "../plan"
import { DAY_MS, dayOf } from "./gates"
import { lapseGate, polarPlan } from "./plan-source"
import { billingFrom } from "./settings"
import {
	freshDb,
	insertKnown,
	insertLapse,
	insertSeat,
	insertSub,
	MAX_BYTES,
	NOW,
	PAID_FROM,
	rows,
	SETTINGS,
} from "./test-billing"

test("settings: products, the paid start and the API URL are read, and every bad entry is reported", () => {
	const ok = billingFrom({
		RELAY_PAID_FROM: "2026-12-01T00:00:00Z",
		RELAY_POLAR_PRODUCTS: "sync-month:p1, family-year:p2",
	})
	expect(ok.ok).toBe(true)
	if (ok.ok) {
		expect(ok.settings.paidFrom).toBe(Date.UTC(2026, 11, 1))
		expect(ok.settings.polarApi).toBe("https://api.polar.sh")
		expect(ok.settings.products).toEqual([
			{ plan: "sync", interval: "month", productId: "p1" },
			{ plan: "family", interval: "year", productId: "p2" },
		])
	}
	const bad = billingFrom({
		RELAY_PAID_FROM: "soon",
		RELAY_POLAR_PRODUCTS: "gold-month:p1,sync-week:p2",
		RELAY_POLAR_API: "http://polar.example",
	})
	expect(bad.ok).toBe(false)
	if (!bad.ok) expect(bad.errors.length).toBe(4)
})

test("billing off: the paid start is unset, so every account is covered", () => {
	const off = billingFrom({})
	expect(off.ok && off.settings.paidFrom).toBe(undefined)
})

test("the plan source covers a paid account and refuses an unpaid one after the paid start", async () => {
	const { db, sql } = freshDb()
	insertSub(sql, "s1", "ana", "sync", "active")
	const source = polarPlan(db, SETTINGS, MAX_BYTES)
	expect((await source.statusOf("ana", NOW)).covered).toBe(true)
	expect(await source.statusOf("bo", NOW)).toEqual({
		covered: false,
		sizeCap: MAX_BYTES,
		lapsedAt: null,
	})
	expect((await source.statusOf("bo", PAID_FROM - 1)).covered).toBe(true)
})

test("a seat is covered through its holder, and a known account with no lapse stays covered", async () => {
	const { db, sql } = freshDb()
	insertSub(sql, "s1", "ana", "family", "trialing")
	insertSeat(sql, "ana", "bo", 5)
	insertKnown(sql, "cy")
	const source = polarPlan(db, SETTINGS, MAX_BYTES)
	expect((await source.statusOf("bo", NOW)).covered).toBe(true)
	expect((await source.statusOf("cy", NOW)).covered).toBe(true)
})

test("the plan source answers from the cache for a minute, then reads again", async () => {
	const { db, sql } = freshDb()
	insertSub(sql, "s1", "ana", "sync", "active")
	const source = polarPlan(db, SETTINGS, MAX_BYTES)
	expect((await source.statusOf("ana", NOW)).covered).toBe(true)
	sql.query("DELETE FROM subscriptions").run()
	expect((await source.statusOf("ana", NOW + 30_000)).covered).toBe(true)
	expect((await source.statusOf("ana", NOW + 61_000)).covered).toBe(false)
})

test("an uncached plan source reads every call", async () => {
	const { db, sql } = freshDb()
	insertSub(sql, "s1", "ana", "sync", "active")
	const source = polarPlan(db, SETTINGS, MAX_BYTES, false)
	expect((await source.statusOf("ana", NOW)).covered).toBe(true)
	sql.query("DELETE FROM subscriptions").run()
	expect((await source.statusOf("ana", NOW + 1)).covered).toBe(false)
})

test("the lapse gate records an unpaid owner's lapse from the paid start, then allows deletion only past every gate", async () => {
	const { db, sql } = freshDb()
	const gate = lapseGate(db, SETTINGS)
	expect(await gate.refresh("bo", NOW)).toBe(false)
	expect(rows(sql, "SELECT account_id, lapsed_at FROM lapses")).toEqual([
		{ account_id: "bo", lapsed_at: PAID_FROM },
	])
	sql.query("INSERT INTO reconciles (key, day, at) VALUES ('last', ?, ?)").run(dayOf(NOW), NOW)
	sql
		.query("UPDATE lapses SET email_day0_at = ?, email_day23_at = ? WHERE account_id = 'bo'")
		.run(PAID_FROM, NOW - 7 * DAY_MS)
	expect(await gate.refresh("bo", NOW)).toBe(true)
	expect(await gate.refresh("bo", NOW - DAY_MS)).toBe(false)
})

test("a lapse that already started keeps its first start", async () => {
	const { db, sql } = freshDb()
	insertLapse(sql, "bo", PAID_FROM + DAY_MS)
	await lapseGate(db, SETTINGS).refresh("bo", NOW)
	expect(rows(sql, "SELECT lapsed_at FROM lapses")).toEqual([{ lapsed_at: PAID_FROM + DAY_MS }])
})

test("a plan the source did not read is not covered for the call: it never throws", () => {
	expect(resolvedOrUncovered(new Map()).statusOf("ana", NOW)).toEqual({
		covered: false,
		sizeCap: null,
	})
})
