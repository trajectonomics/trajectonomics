import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { createRawSnippet } from "svelte"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import { LOADING } from "../../lib/view/state"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import PageShell from "./PageShell.svelte"

const body = createRawSnippet(() => ({ render: () => "<p>body</p>" }))

afterAll(() => {
	snapshotLoader.replace(LOADING)
	setTestUrl("http://127.0.0.1/")
})

beforeEach(() => replaceSnapshot(DEMO))

/** The shell as a page renders it at one path, with the page's own heading. */
function shell(path: string, title: string): string {
	setTestUrl(`http://127.0.0.1${path}?demo=1`)
	return render(PageShell, { props: { title, children: body } }).body
}

describe("PageShell's breadcrumb", () => {
	test("stands a child page under its parent entry, above the heading", () => {
		const html = shell("/income/", "Income")
		expect(html).toContain('aria-label="Breadcrumb"')
		expect(html).toContain('href="/projection/?demo=1"')
		expect(html).toContain(">Plan<")
		expect(html).toContain('aria-current="page"')
		expect(html.indexOf('aria-label="Breadcrumb"')).toBeLessThan(html.indexOf("<h1"))
	})

	test("draws no breadcrumb on a top-level page", () => {
		const html = shell("/net-worth/", "Net worth")
		expect(html).not.toContain('aria-label="Breadcrumb"')
		expect(html).toContain("<p>body</p>")
	})
})
