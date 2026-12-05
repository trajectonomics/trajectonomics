import { expect, test } from "bun:test"
import type { Harness } from "./support/env"
import { harness } from "./support/env"
import { INTERNAL_HOST, jsonRequest, send } from "./support/request"
import { seedMany } from "./support/seed"

function forget(h: Harness, sub: string) {
	return send(
		h,
		jsonRequest("/internal/v1/forget", { sub }, { host: INTERNAL_HOST, omitClient: true }),
	)
}

test("forget deletes all 150 owned rows and their images in chunks of 100", async () => {
	const h = harness({ notify: false })
	const owned = await seedMany(h.env.DB, 150, { kind: "donation", ownerSub: "sub-a" }, (index) => ({
		imageKey: index % 10 === 0 ? `donation/owned-${index}.jpg` : null,
	}))
	for (const id of owned) {
		const row = h.db.database.prepare("select image_key from submission where id = ?").get(id) as {
			image_key: string | null
		}
		if (row.image_key !== null) {
			h.images.objects.set(row.image_key, { bytes: new Uint8Array([1]), type: "image/jpeg" })
		}
	}
	await seedMany(h.env.DB, 5, { ownerSub: "sub-b" })
	const answer = await forget(h, "sub-a")
	expect(answer.status).toBe(200)
	expect(answer.body).toEqual({ deleted: 150 })
	const remaining = h.db.database.prepare("select owner_sub from submission").all() as {
		owner_sub: string
	}[]
	expect(remaining).toHaveLength(5)
	expect(remaining.every((row) => row["owner_sub"] === "sub-b")).toBe(true)
	expect(h.images.objects.size).toBe(0)
	const sizes = h.db.batches().map((batch) => batch.length)
	expect(sizes).toEqual([100, 50])
})

test("forget on an account with nothing left deletes zero", async () => {
	const answer = await forget(harness({ notify: false }), "sub-a")
	expect(answer.body).toEqual({ deleted: 0 })
})
