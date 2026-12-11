import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { editSession, STALE_PLAN } from "../../client/edit.svelte.js"
import { currentSearch } from "../../client/location.svelte.js"
import { preferences } from "../../client/preferences.svelte.js"
import { realFetch } from "../../client/what-if.test-support"
import { actionSource } from "../../lib/view/action-source"
import { keepEdit } from "../../lib/view/assumed/keep"
import { planAssumed } from "../../lib/view/assumed/snapshot"
import { LOADING } from "../../lib/view/state"
import { DEMO } from "../../lib/view/what-if/fixtures.test-support"
import { body, ITEMS } from "./section.test-support"

const GONE = { code: "not_found", exitCode: 3, message: "No plan is named base." }
const STALE = { code: "scenario_changed", exitCode: 3, message: "The CLI's stale words." }

/** The accessible names of the Keep buttons the markup holds. */
const keeps = (html: string): string[] =>
	[...html.matchAll(/<button[^>]*aria-label="(Keep [^"]*)"/g)].map((found) => found[1] ?? "")

/**
 * Presses Keep on the inflation line exactly as `KeepButton` does — the keeper and the line are the ones the
 * section derives from the same Snapshot `body` renders, and the Edit and its source are the button's own —
 * with the server refusing it with `error`. The Edit that was sent is pinned before the refusal is read back.
 */
async function refused(error: object): Promise<string> {
	const snapshot = structuredClone(DEMO)
	const read = snapshot.reads.documents["base"]
	if (read?.ok !== true) throw new Error("the Demo has no base plan")
	read.data.scenario.assumed = ITEMS
	const view = planAssumed(snapshot, "base", currentSearch())
	const line = view?.groups
		.flatMap((group) => group.lines)
		.find((one) => one.keep?.path === "economy.inflation")
	if (view === null || view === undefined || line?.keep === undefined)
		throw new Error("the inflation line has no Keep")
	const keeper = { plan: "base", contentHash: view.contentHash }
	const edit = keepEdit(keeper.plan, keeper.contentHash, line.keep)
	expect(edit).toEqual({
		kind: "apply-overrides",
		name: "base",
		contentHash: keeper.contentHash,
		sets: [{ path: "economy.inflation", value: 0 }],
		removals: [],
		additions: [],
	})
	let sent: unknown
	editSession.token = "token"
	globalThis.fetch = (async (_url: string, init?: RequestInit) => {
		sent = JSON.parse(String(init?.body))
		return new Response(JSON.stringify({ ok: false, error }))
	}) as unknown as typeof fetch
	expect(await editSession.run(edit, actionSource("keep", keeper.plan, line.key))).toBe(false)
	expect(sent).toEqual(edit)
	return body(ITEMS, "base", true)
}

beforeAll(() => setTestUrl("http://127.0.0.1/projection/?scenario=base"))
afterEach(() => {
	globalThis.fetch = realFetch
	editSession.token = null
	editSession.clear()
	editSession.source = "form"
})
afterAll(() => {
	snapshotLoader.replace(LOADING)
	setTestUrl("http://127.0.0.1/")
})

describe("Keep on the Plan page's list", () => {
	test("is not drawn where nothing can be written", () => {
		expect(body(ITEMS)).not.toContain("<button")
	})

	test("is on each value the template wrote and on nothing else, and never says an amount", () => {
		preferences.hidden = false
		const names = keeps(body(ITEMS, "base", true))
		expect(names).toHaveLength(4)
		expect(names[0]).toBe("Keep Inflation: 0% a year")
		expect(names[1]).toEndWith(" 1.5% a year")
		expect(names[2]).toEndWith(" 7% interest")
		expect(names[3]).toEndWith(" amount")
		expect(names.join(" ")).not.toContain("52")
	})

	test("says its refusal once, on the line that sent it", async () => {
		const html = await refused(GONE)
		expect(html.split(GONE.message)).toHaveLength(2)
		const line = html.split("<li").find((one) => one.includes('aria-label="Keep Inflation'))
		expect(line).toContain(GONE.message)
	})

	test("says a plan that moved on with Reload", async () => {
		const html = await refused(STALE)
		expect(html.split(STALE_PLAN)).toHaveLength(2)
		expect(html).toContain(">Reload</button>")
	})
})
