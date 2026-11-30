import { afterAll, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { shellPanels } from "../../client/shell.svelte.js"
import { spanControlFor } from "../../client/shell-span.svelte.js"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import ShellTopBar from "./ShellTopBar.svelte"

const mvpOnly = test.skipIf(!ONE_PLAN_MVP)

const noop = () => {}
const topBar = () =>
	render(ShellTopBar, { props: { names: ["base"], selected: "base", onPlan: noop } })

afterAll(() => {
	shellPanels.closeMenu()
})

describe("ShellTopBar", () => {
	test.skipIf(ONE_PLAN_MVP)("holds only the menu button and the plan switcher", () => {
		const { body } = topBar()
		expect(body).toContain('aria-controls="page-menu"')
		expect(body).toContain('aria-label="Open the menu"')
		expect(body).toContain('aria-label="Plan: base. Change plan"')
		for (const gone of [
			'aria-label="Hide amounts"',
			'aria-label="Display options"',
			"Figures as of",
			"31 Oct 2026",
		]) {
			expect(body, gone).not.toContain(gone)
		}
		expect(body).not.toContain(">Net worth<")
	})

	mvpOnly("holds only the menu button: the plan section is gone under the MVP", () => {
		const { body } = topBar()
		expect(body).toContain('aria-controls="page-menu"')
		expect(body).toContain('aria-label="Open the menu"')
		expect(body).not.toContain('aria-label="Plan: base. Change plan"')
		expect(body).not.toContain('aria-haspopup="menu"')
		for (const gone of [
			'aria-label="Hide amounts"',
			'aria-label="Display options"',
			"Figures as of",
			"31 Oct 2026",
		]) {
			expect(body, gone).not.toContain(gone)
		}
		expect(body).not.toContain(">Net worth<")
	})

	test("shows the Year / Month toggle only on the pages that honour the span", () => {
		const withToggle = render(ShellTopBar, {
			props: {
				names: ["base"],
				selected: "base",
				onPlan: noop,
				spanControl: spanControlFor("/cash-flow/", ""),
			},
		}).body
		expect(withToggle).toContain('name="span"')
		expect(withToggle).toContain("View by")
		expect(withToggle).toContain("Year")
		expect(withToggle).toContain("Month")
		expect(withToggle).toContain("px-2 py-1 text-xs")
		expect(withToggle).toContain("flex-wrap")
		for (const path of ["/", "/tax/", "/net-worth/"]) {
			const body = render(ShellTopBar, {
				props: {
					names: ["base"],
					selected: "base",
					onPlan: noop,
					spanControl: spanControlFor(path, ""),
				},
			}).body
			expect(body, path).not.toContain('name="span"')
			expect(body, path).not.toContain("flex-wrap")
		}
	})

	test("says on the menu button whether the drawer is open", () => {
		shellPanels.closeMenu()
		expect(topBar().body).toContain('aria-expanded="false"')
		shellPanels.openMenu()
		expect(topBar().body).toContain('aria-expanded="true"')
		shellPanels.closeMenu()
	})
})
