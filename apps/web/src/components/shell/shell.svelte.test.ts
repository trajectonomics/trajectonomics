import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { createRawSnippet } from "svelte"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { preferences } from "../../client/preferences.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import type { Snapshot } from "../../lib/contract"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import { LOADING } from "../../lib/view/state"
import SiteLink from "../ui/SiteLink.svelte"
import PreferenceControls from "./PreferenceControls.svelte"
import SiteBrand from "./SiteBrand.svelte"
import SiteNavLinks from "./SiteNavLinks.svelte"

const mvpOnly = test.skipIf(!ONE_PLAN_MVP)

const label = createRawSnippet(() => ({ render: () => "Net worth" }))
const noop = () => {}

describe("SiteNavLinks", () => {
	beforeEach(() => setTestUrl("http://127.0.0.1/net-worth/"))

	mvpOnly(
		"lists the seven pages and the closed Settings group, in order, in one labelled navigation",
		() => {
			const { body } = render(SiteNavLinks, { props: { current: "/net-worth/", onNavigate: noop } })
			expect(body).toContain('<nav aria-label="Pages"')
			const order = [
				"Overview",
				"Record today",
				"Net worth",
				"Plan",
				"Life dates",
				"Cash flow",
				"Tax",
				"Settings",
				"Tax profile",
				"Assumptions",
				"Display",
			]
			const at = (text: string) => body.indexOf(text)
			for (const [index, text] of order.entries()) {
				expect(at(text), text).toBeGreaterThan(-1)
				if (index > 0) expect(at(text), text).toBeGreaterThan(at(order[index - 1] ?? ""))
			}
			for (const gone of [
				"Compare plans",
				"Reports",
				"Optimize",
				"Records",
				"Withdrawals",
				"What heirs receive",
				"Ledger",
				"Health",
			])
				expect(body, gone).not.toContain(gone)
		},
	)

	mvpOnly("only the Settings heading is a button, and it says the group is closed", () => {
		const { body } = render(SiteNavLinks, { props: { current: "/net-worth/", onNavigate: noop } })
		expect(body).toMatch(/<button[^>]*aria-expanded="false"[^>]*aria-controls="nav-pages-settings"/)
		for (const heading of ["plan", "optimize", "records"])
			expect(body, heading).not.toContain(`aria-controls="nav-pages-${heading}"`)
	})

	test("keeps the Settings list hidden while its group starts closed", () => {
		const { body } = render(SiteNavLinks, { props: { current: "/net-worth/", onNavigate: noop } })
		expect(body).toMatch(/<ul id="nav-pages-settings"[^>]*\bhidden\b/)
	})

	test("keeps Settings open when the current page is in it", () => {
		const { body } = render(SiteNavLinks, {
			props: { current: "/settings/display/", onNavigate: noop },
		})
		expect(body).toMatch(/<button[^>]*aria-expanded="true"[^>]*aria-controls="nav-pages-settings"/)
		expect(body).not.toMatch(/<ul id="nav-pages-settings"[^>]*\bhidden\b/)
		expect(body).toMatch(/<a[^>]*href="\/settings\/display\/"[^>]*aria-current="page"/)
	})

	test("marks the current page with aria-current, and only that page", () => {
		const { body } = render(SiteNavLinks, { props: { current: "/net-worth/", onNavigate: noop } })
		const anchor = [...body.matchAll(/<a\b[^>]*>/g)]
			.map((match) => match[0])
			.find((tag) => tag.includes('href="/net-worth/"'))
		expect(anchor).toBeDefined()
		expect(anchor).toContain('aria-current="page"')
		expect(body.match(/aria-current="page"/g)?.length).toBe(1)
	})

	test("fills the sidebar and pins its last group, Settings, to the bottom", () => {
		const { body } = render(SiteNavLinks, { props: { current: "/net-worth/", onNavigate: noop } })
		expect(body).toMatch(/<nav[^>]*class="flex flex-1 flex-col gap-5"/)
		expect(body.match(/\bmt-auto\b/g), "only the last group is pushed down").toHaveLength(1)
		const settings = body.lastIndexOf('<div class="mt-auto">')
		expect(settings).toBeGreaterThan(-1)
		expect(body.slice(settings)).toContain('aria-controls="nav-pages-settings"')
	})

	test("keeps the scenario and demo parameters on every link, so the plan stays chosen", () => {
		setTestUrl("http://127.0.0.1/net-worth/?demo=1&scenario=retire-early")
		const { body } = render(SiteNavLinks, { props: { current: "/", onNavigate: noop } })
		expect(body).toContain('href="/tax/?demo=1&amp;scenario=retire-early"')
		expect(body).toContain('href="/projection/?demo=1&amp;scenario=retire-early"')
	})

	test("does not list the pages that left the navigation, though their routes stay", () => {
		const { body } = render(SiteNavLinks, { props: { current: "/", onNavigate: noop } })
		for (const path of ["/income/", "/expenses/", "/assets-and-debts/", "/fi/", "/routing/"]) {
			expect(body).not.toContain(`href="${path}"`)
		}
	})

	mvpOnly("has no Records heading for the ledger's health checks", () => {
		const checks = [{ name: "writable", status: "fail", detail: "not writable" }]
		const doctor = {
			ok: false,
			cliVersion: "0.0.0",
			directory: { path: "~/.traj", exists: true, writable: false },
			database: { path: "~/.traj/traj.db", exists: true, bytes: 0, schemaVersion: 2, head: 2 },
			rows: { entity: 0, account: 0, tx: 0, posting: 0, scenario: 0 },
			checks,
		}
		const snapshot = {
			reads: { doctor: { ok: true, argv: ["doctor"], data: doctor } },
		} as unknown as Snapshot
		try {
			replaceSnapshot(snapshot)
			const { body } = render(SiteNavLinks, { props: { current: "/net-worth/", onNavigate: noop } })
			if (ONE_PLAN_MVP) expect(body).toContain('aria-label="1 thing to check"')
			else expect(body).not.toContain('aria-label="1 thing to check"')
			expect(body).not.toContain("Records")
		} finally {
			snapshotLoader.replace(LOADING)
		}
	})

	test("lists the Milestones page only when the selected plan's projection has milestones", () => {
		const shown = render(SiteNavLinks, { props: { current: "/", onNavigate: noop } }).body
		expect(shown).toContain('href="/milestones/"')
		const hidden = render(SiteNavLinks, {
			props: { current: "/", onNavigate: noop, milestones: false },
		}).body
		expect(hidden).not.toContain('href="/milestones/"')
		expect(hidden).toContain('href="/projection/"')
	})
})

describe("PreferenceControls", () => {
	const switchState = (body: string, label: string) =>
		body.match(new RegExp(`<button[^>]*aria-pressed="(true|false)"[^>]*>\\s*${label}`))?.[1]

	afterEach(() => {
		preferences.showCommands = false
	})

	test("gives each switch its name and says whether it is on, with no Hide amounts switch while that feature is off", () => {
		const { body } = render(PreferenceControls, {})
		expect(body).toContain("Show openretire commands")
		expect(body).not.toContain("Hide amounts")
		expect(body).not.toContain("Light theme")
		expect(body).toContain('aria-pressed="false"')
	})

	test("says whether the openretire commands are shown", () => {
		preferences.showCommands = false
		expect(switchState(render(PreferenceControls, {}).body, "Show openretire commands")).toBe(
			"false",
		)
		preferences.showCommands = true
		expect(switchState(render(PreferenceControls, {}).body, "Show openretire commands")).toBe(
			"true",
		)
	})
})

describe("SiteBrand", () => {
	beforeEach(() => setTestUrl("http://127.0.0.1/"))

	test("is the link back to the Overview, with the artwork hidden from the reader", () => {
		const { body } = render(SiteBrand, { props: { artwork: '<svg focusable="false"></svg>' } })
		expect(body).toContain('href="/"')
		expect(body).toContain('aria-hidden="true"')
		expect(body).toContain("<svg")
		expect(body).toContain("OpenRetire")
	})
})

describe("SiteLink", () => {
	beforeEach(() => setTestUrl("http://127.0.0.1/net-worth/?demo=1"))

	test("keeps the query string of the page, so ?demo=1 follows the reader", () => {
		const { body } = render(SiteLink, { props: { href: "/ledger/", children: label } })
		expect(body).toContain('href="/ledger/?demo=1"')
	})

	test("adds no query string when the page has none", () => {
		setTestUrl("http://127.0.0.1/net-worth/")
		const { body } = render(SiteLink, { props: { href: "/ledger/", children: label } })
		expect(body).toContain('href="/ledger/"')
	})
})
