import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { preferences } from "../../client/preferences.svelte.js"
import { HIDE_AMOUNTS_ENABLED } from "../../lib/view/preferences"
import DisplaySettingsPage from "./DisplaySettingsPage.svelte"

let savedYearStart: number

beforeEach(() => {
	savedYearStart = preferences.yearStart
})

afterEach(() => {
	preferences.yearStart = savedYearStart
})

describe("the Display settings page", () => {
	test("heads the page Display and offers the display switches", () => {
		const { body } = render(DisplaySettingsPage, {})
		expect(body).toContain('<h1 id="page-title"')
		expect(body).toContain(">Display</h1>")
		expect(body).toContain("Show openretire commands")
		expect(body).not.toContain("Light theme")
		expect(body).toContain('aria-pressed="false"')
	})

	test("offers no Hide amounts switch while the feature is off (#927)", () => {
		expect(HIDE_AMOUNTS_ENABLED).toBe(false)
		expect(render(DisplaySettingsPage, {}).body).not.toContain("Hide amounts")
	})

	test("offers a native select labelled Year starts in, with a line saying what it does", () => {
		const body = render(DisplaySettingsPage, {}).body
		expect(body).toContain('<label for="year-start"')
		expect(body).toContain(">Year starts in</label>")
		expect(body).toContain('<select id="year-start"')
		expect(body).toContain("Cash flow groups its years from this month.")
	})

	test("offers all twelve months, January first and December last", () => {
		preferences.yearStart = 1
		const options = [
			...render(DisplaySettingsPage, {}).body.matchAll(
				/<option value="(\d+)"[^>]*>([^<]+)<\/option>/g,
			),
		].map((match) => [match[1], match[2]])
		expect(options).toHaveLength(12)
		expect(options[0]).toEqual(["1", "January"])
		expect(options[11]).toEqual(["12", "December"])
		expect(options.map(([value]) => value)).toEqual(
			Array.from({ length: 12 }, (_, index) => String(index + 1)),
		)
	})

	test("selects the month a viewer stored", () => {
		preferences.yearStart = 4
		const body = render(DisplaySettingsPage, {}).body
		expect(body).toContain('<option value="4" selected="">April</option>')
		expect(body).not.toContain('<option value="1" selected="">')
	})
})
