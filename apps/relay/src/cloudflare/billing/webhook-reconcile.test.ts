import { afterEach, expect, test } from "bun:test"
import { dayOf } from "./gates"
import { reconcilePlan, runReconcile } from "./reconcile"
import {
	freshDb,
	insertKnown,
	insertLapse,
	insertSeat,
	insertSub,
	NOW,
	PAID_FROM,
	PRODUCTS,
	rows,
	SECRET,
	stubFetch,
	subscriptionData,
} from "./test-billing"
import { hook } from "./test-calls"

/** The webhook and the daily reconcile, against a D1 stand-in and a stubbed Polar. */

let restore: (() => void) | undefined
afterEach(() => {
	restore?.()
	restore = undefined
})

const RECONCILE = { api: "https://polar.test", products: PRODUCTS, now: NOW }

test("the webhook refuses a bad signature, is off without a secret, and ignores other events", async () => {
	const { db, sql } = freshDb()
	const body = JSON.stringify({
		type: "subscription.active",
		data: subscriptionData("ana", "p-sync", "active", 2000),
	})
	expect((await hook(db, body, "whsec_b3RoZXI=", undefined)).status).toBe(404)
	expect((await hook(db, body, "whsec_b3RoZXI=", "a-different-secret")).status).toBe(401)
	const other = JSON.stringify({ type: "order.created", data: {} })
	expect((await hook(db, other, SECRET, SECRET)).status).toBe(202)
	expect(rows(sql, "SELECT id FROM subscriptions")).toEqual([])
})

test("a signed subscription.active stores the subscription, covers its holder and clears the lapse of its seats", async () => {
	const { db, sql } = freshDb()
	insertSeat(sql, "ana", "bo", 3)
	insertLapse(sql, "bo", PAID_FROM)
	const body = JSON.stringify({
		type: "subscription.active",
		data: subscriptionData("ana", "p-sync", "active", 2000),
	})
	expect((await hook(db, body, SECRET, SECRET)).status).toBe(202)
	expect(rows(sql, "SELECT id, holder, plan, status, modified_at FROM subscriptions")).toEqual([
		{ id: "sub_ana", holder: "ana", plan: "sync", status: "active", modified_at: 2000 },
	])
	expect(rows(sql, "SELECT account_id FROM known ORDER BY account_id")).toEqual([
		{ account_id: "ana" },
		{ account_id: "bo" },
	])
	expect(rows(sql, "SELECT account_id FROM lapses")).toEqual([])
})

test("an older delivery never overwrites a newer subscription, and a product not configured is ignored", async () => {
	const { db, sql } = freshDb()
	insertSub(sql, "sub_ana", "ana", "sync", "active", 2000)
	const older = JSON.stringify({
		type: "subscription.canceled",
		data: subscriptionData("ana", "p-sync", "canceled", 1000),
	})
	expect((await hook(db, older, SECRET, SECRET)).status).toBe(202)
	expect(rows(sql, "SELECT status FROM subscriptions")).toEqual([{ status: "active" }])
	const unknown = JSON.stringify({
		type: "subscription.active",
		data: subscriptionData("bo", "p-other", "active", 3000),
	})
	expect((await hook(db, unknown, SECRET, SECRET)).status).toBe(202)
	expect(rows(sql, "SELECT id FROM subscriptions").length).toBe(1)
})

test("a reconcile whose listing fails records nothing", async () => {
	const { db, sql } = freshDb()
	restore = stubFetch(() => new Response("nope", { status: 500 }))
	insertSub(sql, "sub_old", "ana", "sync", "active")
	expect(await runReconcile({ db, token: "t", ...RECONCILE })).toBe("failed")
	expect(rows(sql, "SELECT status FROM subscriptions")).toEqual([{ status: "active" }])
	expect(rows(sql, "SELECT * FROM reconciles")).toEqual([])
})

test("a malformed page fails the listing too, and a reconcile without a token is skipped", async () => {
	const { db } = freshDb()
	restore = stubFetch(() => Response.json({ items: [{ id: "x" }], pagination: { max_page: 1 } }))
	expect(await runReconcile({ db, token: "t", ...RECONCILE })).toBe("failed")
	expect(await runReconcile({ db, token: undefined, ...RECONCILE })).toBe("skipped")
})

test("a good listing ends what it no longer has, covers the entitled, lapses the rest, and marks today", async () => {
	const { db, sql } = freshDb()
	insertSub(sql, "sub_gone", "cy", "sync", "active", 1000)
	insertKnown(sql, "cy")
	insertKnown(sql, "bo")
	insertLapse(sql, "bo", PAID_FROM)
	restore = stubFetch(() =>
		Response.json({
			items: [subscriptionData("ana", "p-sync", "active", 2000)],
			pagination: { max_page: 1, total_count: 1 },
		}),
	)
	expect(await runReconcile({ db, token: "t", ...RECONCILE })).toBe("done")
	expect(rows(sql, "SELECT id, status FROM subscriptions ORDER BY id")).toEqual([
		{ id: "sub_ana", status: "active" },
		{ id: "sub_gone", status: "ended" },
	])
	expect(rows(sql, "SELECT account_id FROM lapses ORDER BY account_id")).toEqual([
		{ account_id: "bo" },
		{ account_id: "cy" },
	])
	expect(rows(sql, "SELECT day FROM reconciles")).toEqual([{ day: dayOf(NOW) }])
})

test("a holder whose subscription ended lapses its known accounts, and one that already lapsed keeps its row", () => {
	const decisions = reconcilePlan({
		listed: [],
		stored: [
			{ id: "a", holder: "ana", plan: "sync", status: "active", periodEnd: null, modifiedAt: 1 },
		],
		seats: [{ holder: "ana", accountId: "b", addedAt: 1 }],
		known: new Set(["b", "c", "ana"]),
		lapsed: new Set(["c"]),
	})
	expect(decisions.ended.map((sub) => sub.id)).toEqual(["a"])
	expect(decisions.grant).toEqual([])
	expect([...decisions.lapse].sort()).toEqual(["ana", "b"])
})

test("a subscription a reconcile marked ended comes back when Polar lists it again with the same modified_at", () => {
	const sub = { id: "a", holder: "ana", plan: "sync" as const, periodEnd: null, modifiedAt: 1 }
	const decisions = reconcilePlan({
		listed: [{ ...sub, status: "active" }],
		stored: [{ ...sub, status: "ended" }],
		seats: [],
		known: new Set(["ana"]),
		lapsed: new Set(),
	})
	expect(decisions.upserts).toEqual([{ ...sub, status: "active" }])
	expect(decisions.grant).toEqual([])
	expect(decisions.lapse).toEqual([])
})
