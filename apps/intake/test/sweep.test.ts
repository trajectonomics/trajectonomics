import { expect, test } from "bun:test"
import { sweep } from "../src/db/sweep"
import { harness, TODAY } from "./support/env"
import { seed, seedMany } from "./support/seed"

function count(h: ReturnType<typeof harness>): number {
	return (h.db.database.prepare("select count(*) as n from submission").get() as { n: number }).n
}

test("the sweep deletes 500 expired rows in one tick and the rest in the next", async () => {
	const h = harness({ notify: false })
	await seedMany(h.env.DB, 650, { kind: "donation", expiresOn: "2026-12-02" })
	const first = await sweep(h.env.DB, h.env.IMAGES, TODAY)
	expect(first).toBe(500)
	expect(count(h)).toBe(150)
	expect(h.db.batches().map((batch) => batch.length)).toEqual([100, 100, 100, 100, 100])
	const second = await sweep(h.env.DB, h.env.IMAGES, TODAY)
	expect(second).toBe(150)
	expect(count(h)).toBe(0)
	expect(h.db.batches().map((batch) => batch.length)).toEqual([100, 100, 100, 100, 100, 100, 50])
})

test("the sweep keeps an unexpired row", async () => {
	const h = harness({ notify: false })
	await seed(h.env.DB, { expiresOn: "2026-12-04" })
	expect(await sweep(h.env.DB, h.env.IMAGES, TODAY)).toBe(0)
	expect(count(h)).toBe(1)
})

test("the sweep deletes the R2 object before the row", async () => {
	const h = harness({ notify: false })
	await seedMany(h.env.DB, 3, { kind: "donation", expiresOn: "2026-12-02" }, (index) => ({
		imageKey: `donation/old-${index}.jpg`,
	}))
	h.images.objects.set("donation/old-0.jpg", { bytes: new Uint8Array([1]), type: "image/jpeg" })
	h.images.objects.set("donation/old-1.jpg", { bytes: new Uint8Array([1]), type: "image/jpeg" })
	const rowsAtDelete: number[] = []
	h.images.onDelete = () => {
		rowsAtDelete.push(count(h))
	}
	expect(await sweep(h.env.DB, h.env.IMAGES, TODAY)).toBe(3)
	expect(rowsAtDelete.length).toBeGreaterThan(0)
	expect(rowsAtDelete.every((rows) => rows > 0)).toBe(true)
	expect(h.images.objects.size).toBe(0)
	expect(count(h)).toBe(0)
})

test("a failed R2 delete leaves the rows and the objects for the next tick", async () => {
	const h = harness({ notify: false })
	await seedMany(h.env.DB, 3, { kind: "donation", expiresOn: "2026-12-02" }, (index) => ({
		imageKey: `donation/kept-${index}.jpg`,
	}))
	h.images.failDelete = true
	await expect(sweep(h.env.DB, h.env.IMAGES, TODAY)).rejects.toThrow("synthetic R2 failure")
	expect(count(h)).toBe(3)
	h.images.failDelete = false
	expect(await sweep(h.env.DB, h.env.IMAGES, TODAY)).toBe(3)
	expect(count(h)).toBe(0)
})
