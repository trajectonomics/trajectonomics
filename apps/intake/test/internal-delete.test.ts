import { expect, test } from "bun:test"
import { type Harness, harness, TODAY } from "./support/env"
import { INTERNAL_HOST, jsonRequest, send } from "./support/request"
import { seed } from "./support/seed"

function remove(h: Harness, sub: string, ids: string[]) {
	return send(
		h,
		jsonRequest("/internal/v1/delete", { sub, ids }, { host: INTERNAL_HOST, omitClient: true }),
	)
}

test("internal delete removes only the ids the account owns", async () => {
	const h = harness({ notify: false })
	const mine = await seed(h.env.DB, {
		kind: "donation",
		ownerSub: "sub-a",
		imageKey: "donation/mine.jpg",
	})
	const other = await seed(h.env.DB, { ownerSub: "sub-b", kind: "donation" })
	h.images.objects.set("donation/mine.jpg", { bytes: new Uint8Array([1]), type: "image/jpeg" })
	const answer = await remove(h, "sub-a", [mine, other])
	expect(answer.status).toBe(200)
	expect(answer.body).toEqual({ deleted: [mine] })
	expect(h.images.objects.has("donation/mine.jpg")).toBe(false)
	const rows = h.db.database.prepare("select id from submission order by rowid").all() as {
		id: string
	}[]
	expect(rows.map((row) => row["id"])).toEqual([other])
})

test("internal delete leaves an expired owned row alone and reports nothing deleted", async () => {
	const h = harness({ notify: false })
	const expired = await seed(h.env.DB, { ownerSub: "sub-a", expiresOn: TODAY })
	const answer = await remove(h, "sub-a", [expired])
	expect(answer.body).toEqual({ deleted: [] })
	expect(h.db.database.prepare("select count(*) as n from submission").get()).toEqual({ n: 1 })
})

test("internal delete refuses more than 100 ids", async () => {
	const ids = Array.from({ length: 101 }, () => "a".repeat(22))
	const answer = await remove(harness({ notify: false }), "sub-a", ids)
	expect(answer.status).toBe(400)
	expect(answer.body).toEqual({ error: "invalid_ids" })
})
