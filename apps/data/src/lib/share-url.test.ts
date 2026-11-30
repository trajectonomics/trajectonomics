import { describe, expect, test } from "bun:test"
import { shareUrl } from "./share-url"

describe("shareUrl", () => {
	test("keeps only the chart's parameters and drops the hash", () => {
		expect(shareUrl("?plans=all&utm=x&fbclid=y#plans")).toBe("?plans=all")
	})

	test("keeps every allowed parameter, in a stable order", () => {
		expect(
			shareUrl(
				"https://trajectonomics.com/data/?fbclid=1&unit=usd&limits=mix&window=thirtyDays&models=a&asOf=2026-11-30&plans=all&gclid=2#plans",
			),
		).toBe(
			"https://trajectonomics.com/data/?limits=mix&window=thirtyDays&unit=usd&plans=all&models=a&asOf=2026-11-30",
		)
	})

	test("a link with nothing allowed loses its query and fragment", () => {
		expect(shareUrl("/data/?utm=x#plans")).toBe("/data/")
		expect(shareUrl("/data/")).toBe("/data/")
	})
})
