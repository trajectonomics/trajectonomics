import { afterAll, describe, expect, test } from "bun:test"
import { createRawSnippet } from "svelte"
import { render } from "svelte/server"
import { demoSnapshotText } from "../../scripts/demo-snapshot"
import { setTestUrl } from "../../scripts/svelte/app-stub"
import { snapshotLoader } from "../client/browser"
import { replaceSnapshot } from "../client/snapshot.svelte"
import { type Snapshot, snapshot as snapshotSchema } from "../lib/contract"
import { formatDate } from "../lib/format"
import { navPath } from "../lib/view/routes"
import { LOADING } from "../lib/view/state"
import { VIEWING_PAGES } from "../lib/view/viewing-date/pages"
import Layout from "./+layout.svelte"

const DEMO: Snapshot = snapshotSchema.parse(JSON.parse(await demoSnapshotText()))

const page = createRawSnippet(() => ({ render: () => "<p>the page</p>" }))

// The Snapshot store is shared by every test file in the process, so it is put back as it was.
afterAll(() => {
	snapshotLoader.replace(LOADING)
	setTestUrl("http://127.0.0.1/")
})

describe("the layout, printed", () => {
	// The What-if bar renders only while a session holds a change and the server answers, so its markup is read.
	test("leaves the What-if bar out of paper", async () => {
		const source = await Bun.file(
			`${import.meta.dir}/../components/what-if/WhatIfBar.svelte`,
		).text()
		expect(source).toMatch(/<section aria-label="What-if session" class="print:hidden /)
	})

	test("names the plan, the As-of date and the terms on a page that is not Reports", () => {
		setTestUrl("http://127.0.0.1/projection/?demo=1&terms=real")
		replaceSnapshot(DEMO)
		const { body } = render(Layout, { props: { children: page } })
		const header = body.match(/<p data-print-header[^>]*>([^<]*)<\/p>/)
		expect(header).not.toBeNull()
		expect(header?.[1]).toContain(`As of ${formatDate(DEMO.params.asOf)}`)
		expect(header?.[1]).toContain("Today's money")
		expect(header?.[1]).toContain(DEMO.params.scenarios[0] ?? "no plan in the Demo snapshot")
		expect(body).toContain('<header class="print:hidden')
		expect(body).toMatch(/data-print-header[^>]*class="[^"]*\bhidden\b[^"]*\bprint:block\b/)
	})

	test("prints no month for a child page whose parent the navigation maps to a viewing page", () => {
		// Slice 6 wires Cash flow, and `/routing/` is opened from it while ignoring the date: only the page's own
		// path decides, not the parent the sidebar marks.
		const pages = VIEWING_PAGES as string[]
		pages.push("/cash-flow/")
		try {
			expect(navPath("/routing/")).toBe("/cash-flow/")
			setTestUrl("http://127.0.0.1/routing/?demo=1&at=2030-06")
			replaceSnapshot(DEMO)
			const { body } = render(Layout, { props: { children: page } })
			const header = body.match(/<p data-print-header[^>]*>([^<]*)<\/p>/)
			expect(header).not.toBeNull()
			expect(header?.[1]).not.toContain("Viewing")
		} finally {
			pages.pop()
		}
	})
})
