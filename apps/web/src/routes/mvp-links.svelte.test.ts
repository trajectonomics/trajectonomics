import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { demoSnapshotText } from "../../scripts/demo-snapshot"
import { setTestUrl } from "../../scripts/svelte/app-stub"
import { snapshotLoader } from "../client/browser"
import { replaceSnapshot } from "../client/snapshot.svelte"
import { snapshot as snapshotSchema } from "../lib/contract"
import { hiddenByMvp, MVP_HIDDEN_PATHS, ONE_PLAN_MVP } from "../lib/view/mvp"
import { emptyLedger } from "../lib/view/start/fixtures.test-support"
import { LOADING } from "../lib/view/state"
import Layout from "./+layout.svelte"
import { pageSnippet, pagesOfRoutes } from "./words.test-support"

const DEMO = snapshotSchema.parse(JSON.parse(await demoSnapshotText()))
const ALL = await pagesOfRoutes()
const VISIBLE = ALL.filter((page) => !hiddenByMvp(page.path))

/** Every `<a href>` in rendered markup, with its query string still on it. */
function hrefs(body: string): string[] {
	return [...body.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((match) => match[1] ?? "")
}

/** The path part of an in-page link, before its query string or fragment, with the hosted `/demo` base removed. */
function pathOf(href: string): string {
	const path = href.split(/[?#]/)[0] ?? ""
	if (path === "/demo") return "/"
	return path.startsWith("/demo/") ? path.slice("/demo".length) : path
}

beforeEach(() => {
	replaceSnapshot(DEMO)
	setTestUrl("http://127.0.0.1/?demo=1&scenario=base")
})

afterAll(() => {
	snapshotLoader.replace(LOADING)
	setTestUrl("http://127.0.0.1/")
})

describe.skipIf(!ONE_PLAN_MVP)("the MVP's visible pages and shell", () => {
	test("the hidden list covers every route file a hidden page uses", () => {
		expect(
			ALL.map((page) => page.path)
				.filter(hiddenByMvp)
				.sort(),
		).toEqual([...MVP_HIDDEN_PATHS].sort())
	})

	test("a hosted link under the /demo base is checked against the hidden paths", () => {
		expect(hiddenByMvp(pathOf("/demo/compare/"))).toBe(true)
		expect(hiddenByMvp(pathOf("/demo/compare/?demo=1"))).toBe(true)
		expect(hiddenByMvp(pathOf("/demo/"))).toBe(false)
	})

	test("no rendered link on a visible page points at a hidden path", () => {
		for (const page of VISIBLE) {
			setTestUrl(`http://127.0.0.1${page.path}?demo=1&scenario=base`)
			for (const href of hrefs(render(page.page).body)) {
				expect(hiddenByMvp(pathOf(href)), `${page.path} links to ${href}`).toBe(false)
			}
		}
	})

	test("the shell's sidebar and top bar render no hidden link", () => {
		const body = render(Layout, { props: { children: pageSnippet } }).body
		for (const href of hrefs(body)) {
			expect(hiddenByMvp(pathOf(href)), `the shell links to ${href}`).toBe(false)
		}
	})

	test("the top bar renders no plan button or plan menu", () => {
		const body = render(Layout, { props: { children: pageSnippet } }).body
		for (const mark of ['aria-label="Plan: ', 'aria-haspopup="menu"', 'aria-label="Plans"'])
			expect(body, mark).not.toContain(mark)
	})

	test("the start screens offer the one setup flow, and no second plan", () => {
		const start = VISIBLE.filter((page) => page.path.startsWith("/start/"))
		expect(start.map((page) => page.path)).toEqual(
			expect.arrayContaining([
				"/start/",
				"/start/you/",
				"/start/work/",
				"/start/spending/",
				"/start/have/",
				"/start/tax/",
				"/start/stop/",
				"/start/life/",
			]),
		)
		for (const page of start) {
			setTestUrl(`http://127.0.0.1${page.path}?demo=1&scenario=base`)
			for (const href of hrefs(render(page.page).body).map(pathOf)) {
				expect(href, `${page.path} offers no first plan again`).not.toBe("/plans/new/")
				expect(hiddenByMvp(href), `${page.path} links to ${href}`).toBe(false)
			}
		}
		replaceSnapshot(emptyLedger())
		setTestUrl("http://127.0.0.1/start/you/?demo=1")
		const step = start.find((page) => page.path === "/start/you/")
		if (step === undefined) throw new Error("no You page")
		const body = render(step.page).body
		// Step You is the setup's form now: its one way forward is the Next button, not a link.
		expect(body).toContain("Who's in your plan?")
		expect(body).toContain("Saving is off here")
		expect(body).not.toMatch(/<a\b[^>]*href="[^"]*\/start\/work\//)
		expect(body).not.toMatch(/<a\b[^>]*href="[^"]*\/plans\/new\//)
	})
})
