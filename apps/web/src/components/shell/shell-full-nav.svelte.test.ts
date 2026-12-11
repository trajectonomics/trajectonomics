import { expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { replaceSnapshot } from "../../client/snapshot.svelte"
import type { Snapshot } from "../../lib/contract"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import { LOADING } from "../../lib/view/state"
import SiteNavLinks from "./SiteNavLinks.svelte"

const noop = () => {}

test.skipIf(ONE_PLAN_MVP)(
	"lists the nine top-level entries under their headings, in order, in one labelled navigation",
	() => {
		setTestUrl("http://127.0.0.1/net-worth/")
		const { body } = render(SiteNavLinks, { props: { current: "/net-worth/", onNavigate: noop } })
		expect(body).toContain('<nav aria-label="Pages"')
		const order = [
			"Overview",
			"Net worth",
			"Cash flow",
			"Chance of success",
			"Tax",
			"Plan",
			"Life dates",
			"Compare plans",
			"Reports",
			"Optimize",
			"Withdrawals",
			"What heirs receive",
			"Records",
			"Ledger",
			"Health",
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
	},
)

test.skipIf(ONE_PLAN_MVP)("makes each heading a button that says whether its group is open", () => {
	setTestUrl("http://127.0.0.1/net-worth/")
	const { body } = render(SiteNavLinks, { props: { current: "/net-worth/", onNavigate: noop } })
	expect(body).toMatch(/<button[^>]*aria-expanded="true"[^>]*aria-controls="nav-pages-plan"/)
	expect(body).toMatch(/<button[^>]*aria-expanded="true"[^>]*aria-controls="nav-pages-optimize"/)
	expect(body).toMatch(/<button[^>]*aria-expanded="false"[^>]*aria-controls="nav-pages-records"/)
	expect(body).toMatch(/<button[^>]*aria-expanded="false"[^>]*aria-controls="nav-pages-settings"/)
})

test.skipIf(ONE_PLAN_MVP)(
	"keeps a closed group's list hidden, and shows the open groups' lists",
	() => {
		setTestUrl("http://127.0.0.1/net-worth/")
		const { body } = render(SiteNavLinks, { props: { current: "/net-worth/", onNavigate: noop } })
		expect(body).toMatch(/<ul id="nav-pages-plan"[^>]*>/)
		expect(body).toMatch(/<ul id="nav-pages-records"[^>]*\bhidden\b/)
	},
)

test.skipIf(ONE_PLAN_MVP)(
	"keeps a group holding the current page open, though it starts closed",
	() => {
		setTestUrl("http://127.0.0.1/net-worth/")
		const { body } = render(SiteNavLinks, { props: { current: "/health/", onNavigate: noop } })
		expect(body).toMatch(/<button[^>]*aria-expanded="true"[^>]*aria-controls="nav-pages-records"/)
		expect(body).not.toMatch(/<ul id="nav-pages-records"[^>]*\bhidden\b/)
		expect(body).toMatch(/<a[^>]*href="\/health\/"[^>]*aria-current="page"/)
	},
)

test.skipIf(ONE_PLAN_MVP)(
	"says on the Records heading how many of the ledger's health checks failed",
	() => {
		setTestUrl("http://127.0.0.1/net-worth/")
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
			const { body } = render(SiteNavLinks, {
				props: { current: "/net-worth/", onNavigate: noop },
			})
			expect(body).toContain('aria-label="1 thing to check"')
			expect(body).toContain("bg-accent")
		} finally {
			snapshotLoader.replace(LOADING)
		}
	},
)
