import { describe, expect, test } from "bun:test"
import { disabledTitle, INSTALL_URL } from "../components/hosted/message"
import { DEMO } from "../lib/view/what-if/fixtures.test-support"
import { fetchBreakdown } from "./breakdown-remote"
import { chanceHref, futureHref } from "./chance-links"
import { postEdit, postPreview } from "./edit-post"
import { editSession } from "./edit-session.svelte"
import { setupButton } from "./focus-setup"
import { withBase, withSearch } from "./links"
import { HOSTED_BASE } from "./overrides"
import { fetchPnlMonth } from "./pnl-month-remote"
import { postReread } from "./reread"
import { navPath, pageTitle, routePath } from "./routes"
import { drawerEditsShown, editsShown } from "./shown"
import { DEMO_SNAPSHOT_PATH, isDemo, snapshotUrl } from "./snapshot-url"
import { readWhatIf } from "./what-if-remote"

describe("the hosted twins", () => {
	test("read the Demo snapshot under the base path and no other, whatever the query says", () => {
		expect(DEMO_SNAPSHOT_PATH).toBe("/demo/demo/snapshot.json")
		for (const search of ["", "?demo=1", "?demo=0", "?snapshot=/snapshot.json", "?scenario=base"]) {
			expect(snapshotUrl(search)).toBe(DEMO_SNAPSHOT_PATH)
			expect(isDemo(search)).toBe(true)
		}
	})

	test("put every link under the base path once", () => {
		expect(withBase("/tax/")).toBe("/demo/tax/")
		expect(withBase("/demo/tax/")).toBe("/demo/tax/")
		expect(withSearch("/", "")).toBe("/demo/")
		expect(withSearch("/tax/", "?scenario=base")).toBe("/demo/tax/?scenario=base")
		expect(withBase("#check-ledger")).toBe("#check-ledger")
		expect(withSearch("#check-ledger", "?scenario=base")).toBe("#check-ledger")
		expect(chanceHref("", "base")).toBe("/demo/chance/?scenario=base")
		expect(futureHref("", "base", 3)).toBe("/demo/chance/path/?scenario=base&index=3")
	})

	test("keep a link's own scenario over the page's, with the page's other parameters", () => {
		expect(withSearch("/tax/?scenario=separate", "?scenario=base&demo=1")).toBe(
			"/demo/tax/?scenario=separate&demo=1",
		)
		expect(withSearch("/", "?demo=1&at=2030-01", ["at"])).toBe("/demo/?demo=1")
	})

	test("find a page by its path with or without the base path", () => {
		expect(navPath("/demo/net-worth/")).toBe("/net-worth/")
		expect(navPath("/demo/chance/path/")).toBe("/chance/")
		expect(pageTitle("/demo/net-worth/")).toBe("Net worth")
		expect(pageTitle("/net-worth/")).toBe("Net worth")
		expect(pageTitle("/demo/plans/")).toBe("Plans")
		expect(pageTitle("/demo/plans/new/")).toBe("New plan")
		expect(routePath("/demo/tax/")).toBe("/tax/")
		expect(routePath("/demo/routing/")).toBe("/routing/")
		expect(routePath("/tax/")).toBe("/tax/")
	})

	test("draw the Edit controls, and refuse every Edit with no request", async () => {
		expect(editsShown(null, "")).toBe(true)
		expect(drawerEditsShown()).toBe(false)
		expect(editSession.token).toBeNull()
		expect(await editSession.run({ kind: "delete-plan", name: "base" })).toBe(false)
		expect(await editSession.preview({ kind: "delete-plan", name: "base" })).toBeNull()
		expect(await editSession.reread()).toBe(false)
		expect(await editSession.addPlan("x")).toBe(false)
		await expect(postEdit("t", { kind: "delete-plan", name: "base" })).rejects.toThrow()
		expect((await postPreview("t", { kind: "delete-plan", name: "base" })).ok).toBe(false)
		expect((await postReread("t", {})).ok).toBe(false)
		expect(typeof (await readWhatIf({} as never, null, () => true))).toBe("string")
	})

	test("point the setup action at the install, where a visitor can make a plan", () => {
		expect(setupButton()).toEqual({
			label: "Start a plan",
			href: INSTALL_URL,
			external: true,
		})
		expect(setupButton("first")).toEqual({
			label: "Set up a first plan",
			href: "/demo/start/you/",
			external: false,
		})
	})

	test("say on a switched-off control what it would do and where to do it", () => {
		expect(disabledTitle("Add account")).toBe(
			"Add account: switched off in this demo. Install OpenRetire and run openretire dashboard to do this to your own plan.",
		)
	})

	test("reads one year's file under the Demo root, and says when a file cannot be read", async () => {
		const realFetch = globalThis.fetch
		const origin = "http://127.0.0.1"
		Object.defineProperty(globalThis, "location", {
			value: { href: `${origin}${HOSTED_BASE}/`, origin },
			configurable: true,
			writable: true,
		})
		const projection = DEMO.reads.projections["base"]
		if (!projection?.ok) throw new Error("the Demo lacks a projection of base")
		const paths: string[] = []
		globalThis.fetch = (async (url: unknown) => {
			paths.push((url as URL).pathname)
			return new Response(
				JSON.stringify({ ok: true, breakdown: { argv: [], ok: true, data: projection.data } }),
			)
		}) as unknown as typeof fetch
		try {
			const reply = await fetchBreakdown(
				{ plan: "base", yearStart: 4, year: 2030 },
				"token",
				"?demo=1",
			)
			expect(reply.kind).toBe("read")
			expect(paths).toEqual([`${HOSTED_BASE}/demo/breakdown/base/1/2030.json`])
			globalThis.fetch = (async () =>
				new Response("{}", { status: 500 })) as unknown as typeof fetch
			expect(await fetchBreakdown({ plan: "base", yearStart: 1, year: 2030 }, null, "")).toEqual({
				kind: "failed",
				message: "The Dashboard could not load this year. Try again.",
				retry: true,
			})
		} finally {
			globalThis.fetch = realFetch
			delete (globalThis as { location?: Location }).location
		}
	})

	test("reads one month's P&L file under the Demo root, and says when it cannot be read", async () => {
		const realFetch = globalThis.fetch
		const origin = "http://127.0.0.1"
		Object.defineProperty(globalThis, "location", {
			value: { href: `${origin}${HOSTED_BASE}/`, origin },
			configurable: true,
			writable: true,
		})
		const pnl = DEMO.reads.pnl
		if (!pnl.ok) throw new Error("the Demo lacks a P&L read")
		const paths: string[] = []
		globalThis.fetch = (async (url: unknown) => {
			paths.push((url as URL).pathname)
			return new Response(JSON.stringify({ ok: true, pnl }))
		}) as unknown as typeof fetch
		try {
			const reply = await fetchPnlMonth({ month: "2025-06" }, "token", "?demo=1")
			expect(reply.kind).toBe("read")
			expect(paths).toEqual([`${HOSTED_BASE}/demo/pnl/2025-06.json`])
			globalThis.fetch = (async () =>
				new Response("{}", { status: 500 })) as unknown as typeof fetch
			expect(await fetchPnlMonth({ month: "2026-12" }, null, "")).toEqual({
				kind: "failed",
				message: "The Dashboard could not load this month. Try again.",
				retry: true,
			})
		} finally {
			globalThis.fetch = realFetch
			delete (globalThis as { location?: Location }).location
		}
	})
})
