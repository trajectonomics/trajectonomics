import { describe, expect, test } from "bun:test"
import { createRawSnippet } from "svelte"
import { render } from "svelte/server"
import InfoTip from "./InfoTip.svelte"

const children = createRawSnippet(() => ({ render: () => "<p>Some words.</p>" }))

function shown(): string {
	return render(InfoTip, { props: { label: "How it works", children } }).body
}

describe("InfoTip", () => {
	test("starts closed with its accessible name and no popover body", () => {
		const body = shown()
		expect(body).toContain("data-info-tip")
		expect(body).toContain('aria-label="How it works"')
		expect(body).toContain('aria-expanded="false"')
		expect(body).not.toContain("data-info-tip-body")
	})

	test("keeps a print-only copy of the words, hidden from a screen reader", () => {
		const body = shown()
		expect(body).toContain('class="hidden text-sm print:block" aria-hidden="true"')
		expect(body).toContain("Some words.")
	})
})
