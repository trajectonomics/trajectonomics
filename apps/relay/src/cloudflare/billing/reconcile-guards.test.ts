import { afterEach, expect, test } from "bun:test"
import { reconcilePlan, runReconcile } from "./reconcile"
import {
	freshDb,
	insertKnown,
	insertSub,
	NOW,
	PRODUCTS,
	rows,
	SECRET,
	stubFetch,
	subscriptionData,
} from "./test-billing"
import { hook } from "./test-calls"

/** The webhook's body cap and the reconcile's write guards: a webhook between the snapshot and the batch, and paging. */

let restore: (() => void) | undefined
afterEach(() => {
	restore?.()
	restore = undefined
})

const RECONCILE = { api: "https://polar.test", products: PRODUCTS, now: NOW }

test("a webhook over 256 KiB is 413, and a body at the limit is read", async () => {
	const { db } = freshDb()
	expect((await hook(db, "x".repeat(256 * 1024 + 1), SECRET, SECRET)).status).toBe(413)
	expect((await hook(db, "x".repeat(256 * 1024), SECRET, SECRET)).status).toBe(400)
})

test("an older webhook never revives an ended row, but a reconcile listing it with the same modified_at does", async () => {
	const { db, sql } = freshDb()
	insertSub(sql, "sub_ana", "ana", "sync", "ended", 2000)
	const older = JSON.stringify({
		type: "subscription.active",
		data: subscriptionData("ana", "p-sync", "active", 2000),
	})
	expect((await hook(db, older, SECRET, SECRET)).status).toBe(202)
	expect(rows(sql, "SELECT status FROM subscriptions")).toEqual([{ status: "ended" }])
	expect(rows(sql, "SELECT account_id FROM known")).toEqual([])
	restore = stubFetch(() =>
		Response.json({
			items: [subscriptionData("ana", "p-sync", "active", 2000)],
			pagination: { max_page: 1, total_count: 1 },
		}),
	)
	expect(await runReconcile({ db, token: "t", ...RECONCILE })).toBe("done")
	expect(rows(sql, "SELECT status FROM subscriptions")).toEqual([{ status: "active" }])
	expect(rows(sql, "SELECT account_id FROM known")).toEqual([{ account_id: "ana" }])
})

test("a reconcile grants only the entitled accounts that are not covered yet", () => {
	const decisions = reconcilePlan({
		listed: [
			{ id: "a", holder: "ana", plan: "sync", status: "active", periodEnd: null, modifiedAt: 1 },
		],
		stored: [],
		seats: [{ holder: "ana", accountId: "bo", addedAt: 1 }],
		known: new Set(["ana", "bo"]),
		lapsed: new Set(["bo"]),
	})
	expect(decisions.grant).toEqual(["bo"])
})

test("a webhook stored between the snapshot and the batch is not lapsed or ended by a stale listing", async () => {
	const { db, sql } = freshDb()
	insertSub(sql, "sub_ana", "ana", "sync", "active", 1000)
	insertKnown(sql, "ana")
	insertKnown(sql, "bo")
	restore = stubFetch(() => {
		// The webhook lands after the snapshot and before the batch: ana renews, bo pays for the first time.
		sql.query("UPDATE subscriptions SET modified_at = 3000 WHERE id = 'sub_ana'").run()
		insertSub(sql, "sub_bo", "bo", "sync", "active", 3000)
		return Response.json({ items: [], pagination: { max_page: 1, total_count: 0 } })
	})
	expect(await runReconcile({ db, token: "t", ...RECONCILE })).toBe("done")
	expect(rows(sql, "SELECT id, status, modified_at FROM subscriptions ORDER BY id")).toEqual([
		{ id: "sub_ana", status: "active", modified_at: 3000 },
		{ id: "sub_bo", status: "active", modified_at: 3000 },
	])
	expect(rows(sql, "SELECT account_id FROM lapses")).toEqual([])
})

test("a listing whose items differ from total_count records nothing", async () => {
	const { db, sql } = freshDb()
	insertSub(sql, "sub_old", "ana", "sync", "active")
	restore = stubFetch(() =>
		Response.json({
			items: [subscriptionData("ana", "p-sync", "active", 2000)],
			pagination: { max_page: 1, total_count: 2 },
		}),
	)
	expect(await runReconcile({ db, token: "t", ...RECONCILE })).toBe("failed")
	expect(rows(sql, "SELECT status FROM subscriptions")).toEqual([{ status: "active" }])
	expect(rows(sql, "SELECT * FROM reconciles")).toEqual([])
})
