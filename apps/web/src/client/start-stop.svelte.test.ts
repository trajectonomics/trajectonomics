import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { navigations, setTestUrl } from "../../scripts/svelte/app-stub"
import { coupleBody } from "../lib/edit/setup-couple-fixtures.test-support"
import { STOP_ROW } from "../lib/edit/setup-refusal"
import { stopSnapshot } from "../lib/view/start/stop-fixtures.test-support"
import { editSession } from "./edit.svelte.js"
import { forgetRetryBase, retryBaseLive, startAnswersOf } from "./setup-retry.svelte.js"
import { replaceSnapshot } from "./snapshot.svelte.js"
import { startStop } from "./start-stop.svelte.js"

const H = (digit: string): string => `jcs1:sha256:${digit.repeat(64)}`
const BODY = coupleBody({ stopAge: 33 })
const START = stopSnapshot(BODY, {
	contentHash: H("a"),
	householdHash: H("b"),
	stopDate: "2036-06-30",
})
const MOVED = stopSnapshot(BODY, {
	contentHash: H("c"),
	householdHash: H("d"),
	stopDate: "2036-06-30",
})
const STRIPPED = stopSnapshot(BODY, { contentHash: H("c"), householdHash: H("d") })

const realFetch = globalThis.fetch
/** A posted body, read only for the fields these tests check. */
type Posted = { kind?: string; stopAge?: number | null; expect?: unknown }
let posted: Posted[] = []
let answers: unknown[] = []

beforeEach(() => {
	setTestUrl("http://127.0.0.1/start/stop/")
	replaceSnapshot(START)
	editSession.token = "token"
	editSession.clear()
	editSession.busy = false
	editSession.savedUnread = false
	startStop.reset()
	forgetRetryBase()
	navigations.length = 0
	posted = []
	answers = []
	globalThis.fetch = (async (_url: string, init?: RequestInit) => {
		posted.push(JSON.parse(String(init?.body ?? "{}")) as Posted)
		return Response.json(answers[Math.min(posted.length - 1, answers.length - 1)])
	}) as unknown as typeof fetch
})

afterEach(() => {
	globalThis.fetch = realFetch
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	editSession.clear()
	startStop.reset()
	forgetRetryBase()
})

describe("step Stop's Next", () => {
	test("posts one save-setup with only the chosen age changed, then opens Your life", async () => {
		startStop.choose(START, 40)
		answers = [{ ok: true, snapshot: MOVED }]
		await startStop.save(START)
		const body = startAnswersOf(START)
		expect(posted).toHaveLength(1)
		expect(posted[0]?.kind).toBe("save-setup")
		expect(posted[0]?.stopAge).toBe(40)
		expect({ ...posted[0], stopAge: body.stopAge }).toEqual(body)
		expect(navigations).toContain("/start/life/")
		expect(startStop.changed(START)).toBe(false)
	})

	test("opens Your life without a write when the stored age is unchanged", async () => {
		await startStop.save(START)
		expect(posted).toEqual([])
		expect(navigations).toContain("/start/life/")
	})

	test("still writes the kept answers when a retry base is live", async () => {
		startStop.choose(START, 40)
		answers = [
			{
				ok: false,
				error: { code: "database_busy", exitCode: 2, message: "Busy." },
				snapshot: MOVED,
				resumable: true,
			},
			{ ok: true, snapshot: MOVED },
		]
		await startStop.save(START)
		expect(posted).toHaveLength(1)
		expect(retryBaseLive(MOVED)).toBe(true)
		startStop.reset()
		await startStop.save(MOVED)
		expect(posted).toHaveLength(2)
		expect(posted[1]?.stopAge).toBe(40)
		expect(posted[1]?.expect).toEqual(startAnswersOf(MOVED).expect)
		expect(navigations).toContain("/start/life/")
	})

	test("writes an unchanged age when the plan has no stop-work", async () => {
		answers = [{ ok: true, snapshot: MOVED }]
		await startStop.save(STRIPPED)
		expect(posted).toHaveLength(1)
		expect(posted[0]?.stopAge).toBe(33)
		expect(navigations).toContain("/start/life/")
	})
})

describe("step Stop's refusals", () => {
	test("lands a stop-work refusal on the stop row, and keeps the draft through the re-read", async () => {
		startStop.choose(START, 40)
		answers = [
			{
				ok: false,
				error: {
					code: "invalid_edit",
					exitCode: 1,
					message: "The stop age is not valid.",
					path: "milestones.stop-work.criteria.age.on",
				},
				snapshot: MOVED,
			},
		]
		await startStop.save(START)
		expect(startStop.refusal?.row).toBe(STOP_ROW)
		expect(startStop.draftOf(MOVED)).toBe(40)
		expect(startStop.changed(MOVED)).toBe(true)
	})

	test("lands another row's refusal above Next", async () => {
		startStop.choose(START, 40)
		answers = [
			{
				ok: false,
				error: {
					code: "invalid_edit",
					exitCode: 1,
					message: "The salary is not valid.",
					path: "flows.in-1.amount",
				},
				snapshot: MOVED,
			},
		]
		await startStop.save(START)
		expect(startStop.refusal?.row).not.toBe(STOP_ROW)
		expect(startStop.refusal?.message).toBe("The salary is not valid.")
	})

	test("blocks a stored age that has passed, with no request", async () => {
		const passed = { ...BODY, stopAge: 20 }
		const snapshot = stopSnapshot(passed, { contentHash: H("a"), householdHash: H("b") })
		replaceSnapshot(snapshot)
		await startStop.save(snapshot)
		expect(posted).toEqual([])
		expect(startStop.problem).toBe("This age has already passed. Pick a later one.")
	})
})
