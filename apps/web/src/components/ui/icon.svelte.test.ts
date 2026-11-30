import { describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import Icon from "./Icon.svelte"

describe("Icon", () => {
	const house = render(Icon, { props: { name: "house" } }).body

	test("draws the brand's Slab Cut parts in fill, with no stroke", () => {
		expect(house).toContain(
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"',
		)
		expect(house).not.toMatch(/\bstroke[=-]/)
		expect(house).toContain("<path")
		expect(house).toContain("<rect")
		expect(house).toContain('class="accent"')
	})

	test("stays decoration and keeps the caller's class", () => {
		expect(house).toContain('aria-hidden="true"')
		expect(house).toContain('focusable="false"')
		const sized = render(Icon, { props: { name: "house", class: "size-4" } }).body
		expect(sized).toContain('class="size-4"')
	})
})
