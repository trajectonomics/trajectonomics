import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import CompositionBar from "./CompositionBar.svelte"

describe("CompositionBar", () => {
	const segments = [
		{ label: "Bank", amount: "606000.00", value: 606000 },
		{ label: "Fund", amount: "660000.00", value: 660000 },
	]

	test("lists each part with its CLI amount and states no computed share", () => {
		const { body } = render(CompositionBar, {
			props: { label: "Assets by account", segments, currency: "THB", hidden: false },
		})
		expect(body).toContain("606,000.00")
		expect(body).toContain("THB")
		expect(body).not.toContain("%")
	})

	test("hides each amount while keeping the labels", () => {
		const { body } = render(CompositionBar, {
			props: { label: "Assets by account", segments, hidden: true },
		})
		expect(body).not.toContain("606,000.00")
		expect(body).toContain("Bank")
	})

	test("colours each segment from the chart palette in a fixed order", () => {
		const { body } = render(CompositionBar, {
			props: { label: "Assets by account", segments, hidden: false },
		})
		expect(body).toContain("bg-chart-1")
		expect(body).toContain("bg-chart-2")
		expect(body).not.toContain("bg-primary")
	})

	test("is an image with its label and a 2 px gap between segments", () => {
		const { body } = render(CompositionBar, {
			props: { label: "Assets by account", segments, hidden: false },
		})
		expect(body).toContain('role="img"')
		expect(body).toContain("gap-[2px]")
	})
})
