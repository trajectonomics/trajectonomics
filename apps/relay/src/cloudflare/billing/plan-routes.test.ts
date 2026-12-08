import { afterEach, expect, test } from "bun:test"
import { freshDb, insertKnown, insertSeat, insertSub, rows, stubFetch } from "./test-billing"
import { plan } from "./test-calls"

/** The plan routes: seats, the plan a seated account sees, and checkout. */

let restore: (() => void) | undefined
afterEach(() => {
	restore?.()
	restore = undefined
})

test("a holder adds seats up to the size, then 409; a caller that is not a holder is 403", async () => {
	const { db, sql } = freshDb()
	insertSub(sql, "sub_ana", "ana", "sync", "active")
	insertKnown(sql, "ana")
	expect((await plan(db, "ana", "PUT", "/v1/plan/seats/bo")).status).toBe(200)
	const full = await plan(db, "ana", "PUT", "/v1/plan/seats/cy")
	expect(full).toEqual({ status: 409, body: { error: "plan-full", size: 2 } })
	expect((await plan(db, "bo", "PUT", "/v1/plan/seats/cy")).body).toEqual({ error: "not-holder" })
	const seated = await plan(db, "bo", "GET", "/v1/plan")
	expect(seated.body).toMatchObject({
		covered: true,
		entitled: true,
		plan: { holder: "ana", size: 2, seats: ["bo"] },
	})
})

test("a holder cannot seat itself", async () => {
	const { db, sql } = freshDb()
	insertSub(sql, "sub_ana", "ana", "sync", "active")
	expect((await plan(db, "ana", "PUT", "/v1/plan/seats/ana")).status).toBe(400)
})

test("removing a seat writes no lapse", async () => {
	const { db, sql } = freshDb()
	insertSub(sql, "sub_ana", "ana", "sync", "active")
	insertSeat(sql, "ana", "bo", 1)
	expect((await plan(db, "ana", "DELETE", "/v1/plan/seats/bo")).body).toEqual({
		holder: "ana",
		seats: [],
	})
	expect(rows(sql, "SELECT account_id FROM lapses")).toEqual([])
})

test("checkout: an unknown product is 404, no token is 503, and Polar's URL comes back with the caller as the customer", async () => {
	const { db } = freshDb()
	const missing = await plan(db, "ana", "POST", "/v1/plan/checkout", {
		plan: "founding",
		interval: "month",
	})
	expect(missing).toEqual({ status: 404, body: { error: "no-such-plan" } })
	const noToken = await plan(db, "ana", "POST", "/v1/plan/checkout", {
		plan: "sync",
		interval: "month",
	})
	expect(noToken.status).toBe(503)
	let sent = ""
	restore = stubFetch(async (_url, init) => {
		sent = String(init?.body)
		return Response.json({ url: "https://checkout.test/c1" })
	})
	const ok = await plan(
		db,
		"ana",
		"POST",
		"/v1/plan/checkout",
		{ plan: "sync", interval: "month" },
		{
			ip: "203.0.113.7",
			token: "polar-token",
		},
	)
	expect(ok).toEqual({ status: 200, body: { url: "https://checkout.test/c1" } })
	expect(JSON.parse(sent)).toMatchObject({
		products: ["p-sync"],
		external_customer_id: "ana",
		customer_ip_address: "203.0.113.7",
	})
})

test("checkout answers 503 when Polar does not answer", async () => {
	const { db } = freshDb()
	restore = stubFetch(() => new Response("down", { status: 500 }))
	const answer = await plan(
		db,
		"ana",
		"POST",
		"/v1/plan/checkout",
		{ plan: "sync", interval: "month" },
		{
			token: "polar-token",
		},
	)
	expect(answer).toEqual({ status: 503, body: { error: "billing-unavailable" } })
})

test("a seat of a holder whose subscription ended is not covered", async () => {
	const { db, sql } = freshDb()
	insertSub(sql, "sub_ana", "ana", "sync", "ended")
	insertSeat(sql, "ana", "bo", 1)
	const seated = await plan(db, "bo", "GET", "/v1/plan")
	expect(seated.body).toMatchObject({ covered: false, entitled: false, plan: null })
})
