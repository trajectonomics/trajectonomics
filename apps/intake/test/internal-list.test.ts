import { expect, test } from "bun:test"
import { type Harness, harness, TODAY } from "./support/env"
import { INTERNAL_HOST, jsonRequest, send } from "./support/request"
import { seed } from "./support/seed"

function list(h: Harness, sub: string) {
	return send(
		h,
		jsonRequest("/internal/v1/list", { sub }, { host: INTERNAL_HOST, omitClient: true }),
	)
}

test("list returns only the account's unexpired rows, without the secret hash", async () => {
	const h = harness({ notify: false })
	const mine = await seed(h.env.DB, { ownerSub: "sub-a", message: "Mine" })
	await seed(h.env.DB, { ownerSub: "sub-a", expiresOn: TODAY })
	await seed(h.env.DB, { ownerSub: "sub-b" })
	await seed(h.env.DB, { ownerSub: null })
	const withImage = await seed(h.env.DB, {
		kind: "donation",
		ownerSub: "sub-a",
		imageKey: "donation/synthetic.jpg",
	})
	const answer = await list(h, "sub-a")
	expect(answer.status).toBe(200)
	const submissions = answer.body["submissions"] as Record<string, unknown>[]
	expect(submissions.map((row) => row["id"])).toEqual([mine, withImage])
	expect(submissions[0]?.["message"]).toBe("Mine")
	expect(submissions[0]?.["hasImage"]).toBe(false)
	expect(submissions[1]?.["hasImage"]).toBe(true)
	expect(JSON.stringify(answer.body)).not.toContain("secret_hash")
	expect(JSON.stringify(answer.body)).not.toContain("image_key")
})

test("list never includes a row from another sub", async () => {
	const h = harness({ notify: false })
	await seed(h.env.DB, { ownerSub: "sub-b", message: "Not mine" })
	const answer = await list(h, "sub-a")
	expect(answer.body).toEqual({ submissions: [] })
})

test("a sub that is not an auth user id is 400", async () => {
	const answer = await send(
		harness({ notify: false }),
		jsonRequest(
			"/internal/v1/list",
			{ sub: "not a sub!" },
			{ host: INTERNAL_HOST, omitClient: true },
		),
	)
	expect(answer.status).toBe(400)
	expect(answer.body).toEqual({ error: "invalid_sub" })
})

test("list needs no X-Intake-Client and no rate limit", async () => {
	const h = harness({ notify: false })
	const answer = await list(h, "sub-a")
	expect(answer.status).toBe(200)
	expect(h.submitLimit.calls).toEqual([])
	expect(h.receiptLimit.calls).toEqual([])
})
