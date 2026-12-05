import { afterAll, beforeEach, describe, expect, it } from "bun:test"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { readReceipts, receiptsPath } from "./feedback/receipts"
import { startStubIntake } from "./feedback/stub"
import { makeTempDir } from "./temp-dir"
import { capture, errorOf } from "./test-support"

const intake = startStubIntake()
afterAll(() => intake.close())
beforeEach(() => intake.reset())

function home(): string {
	return join(makeTempDir("traj-feedback-list-"), "home")
}

function env(trajHome: string, extra: Record<string, string | undefined> = {}) {
	return { TRAJ_HOME: trajHome, TRAJ_INTAKE_URL: intake.url, DO_NOT_TRACK: "1", ...extra }
}

/** Sends one feedback and returns the saved receipt, secret included. */
async function saved(trajHome: string) {
	const res = await capture(["feedback", "send", "A note", "--json"], env(trajHome))
	expect(res.code).toBe(0)
	const read = readReceipts({ TRAJ_HOME: trajHome })
	if (!Array.isArray(read)) throw new Error(read.body.message)
	return read[0]!
}

describe("openretire feedback list", () => {
	it("shows a saved receipt as held", async () => {
		const trajHome = home()
		const receipt = await saved(trajHome)
		const res = await capture(["feedback", "list", "--json"], env(trajHome))
		expect(res.code).toBe(0)
		expect(JSON.parse(res.out)).toEqual({
			receipts: [
				{
					id: receipt.id,
					kind: "feedback",
					sentOn: receipt.sentOn,
					expiresOn: receipt.expiresOn,
					state: "held",
				},
			],
		})
	})

	it("shows a receipt the service no longer holds as gone", async () => {
		const trajHome = home()
		const receipt = await saved(trajHome)
		await fetch(`${intake.url}/v1/receipts/delete`, {
			method: "POST",
			headers: { "Content-Type": "application/json", "X-Intake-Client": "traj/0.0.0" },
			body: JSON.stringify({ receipts: [{ id: receipt.id, secret: receipt.secret }] }),
		})
		const res = await capture(["feedback", "list", "--json"], env(trajHome))
		expect(JSON.parse(res.out).receipts[0].state).toBe("gone")
	})

	it("shows unknown, with a note, when the service is unreachable", async () => {
		const trajHome = home()
		await saved(trajHome)
		const res = await capture(
			["feedback", "list", "--json"],
			env(trajHome, { TRAJ_INTAKE_URL: "http://127.0.0.1:1" }),
		)
		expect(res.code).toBe(0)
		const body = JSON.parse(res.out)
		expect(body.receipts[0].state).toBe("unknown")
		expect(body.note).toContain("unknown")
	})

	it("refuses a corrupt receipts file instead of crashing", async () => {
		const trajHome = home()
		mkdirSync(trajHome, { recursive: true })
		writeFileSync(receiptsPath({ TRAJ_HOME: trajHome }), "not json")
		const res = await capture(["feedback", "list", "--json"], env(trajHome))
		expect(res.code).toBe(1)
		expect(errorOf(res)).toMatchObject({ code: "receipts_corrupt", exitCode: 1 })
	})
})

describe("openretire feedback delete", () => {
	it("deletes the receipt from the service and from the file", async () => {
		const trajHome = home()
		const receipt = await saved(trajHome)
		const res = await capture(["feedback", "delete", receipt.id, "--json"], env(trajHome))
		expect(res.code).toBe(0)
		expect(JSON.parse(res.out)).toEqual({ id: receipt.id, state: "deleted" })
		expect(readReceipts({ TRAJ_HOME: trajHome })).toEqual([])
		expect(intake.held().has(receipt.id)).toBe(false)
	})

	it("removes the local receipt when the service says it is already gone", async () => {
		const trajHome = home()
		const receipt = await saved(trajHome)
		await fetch(`${intake.url}/v1/receipts/delete`, {
			method: "POST",
			headers: { "Content-Type": "application/json", "X-Intake-Client": "traj/0.0.0" },
			body: JSON.stringify({ receipts: [{ id: receipt.id, secret: receipt.secret }] }),
		})
		const res = await capture(["feedback", "delete", receipt.id, "--json"], env(trajHome))
		expect(res.code).toBe(0)
		expect(JSON.parse(res.out)).toEqual({ id: receipt.id, state: "gone" })
		expect(readReceipts({ TRAJ_HOME: trajHome })).toEqual([])
	})

	it("refuses an id that was never saved, without calling the service", async () => {
		const res = await capture(
			["feedback", "delete", "0000000000000000000009", "--json"],
			env(home(), { TRAJ_INTAKE_URL: "http://127.0.0.1:1" }),
		)
		expect(res.code).toBe(4)
		expect(errorOf(res)).toMatchObject({ code: "receipt_not_found", exitCode: 4 })
	})
})
