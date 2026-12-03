import { afterAll, beforeEach, describe, expect, it } from "bun:test"
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { receiptsPath } from "./feedback/receipts"
import { startStubIntake } from "./feedback/stub"
import { fileMode } from "./store/testing"
import { makeTempDir } from "./temp-dir"
import { capture, errorOf } from "./test-support"

const intake = startStubIntake()
afterAll(() => intake.close())
beforeEach(() => intake.reset())

/** A data directory inside a fresh temporary folder; the commands create it when they write. */
function home(): string {
	return join(makeTempDir("traj-feedback-send-"), "home")
}

function env(trajHome: string, extra: Record<string, string | undefined> = {}) {
	return { TRAJ_HOME: trajHome, TRAJ_INTAKE_URL: intake.url, DO_NOT_TRACK: "1", ...extra }
}

describe("openretire feedback preview", () => {
	it("prints the exact body and writes nothing", async () => {
		const trajHome = home()
		const res = await capture(
			["feedback", "preview", "  Hello  ", "--reply-email", "nok@example.com", "--json"],
			env(trajHome),
		)
		expect(res.code).toBe(0)
		expect(JSON.parse(res.out)).toEqual({
			app: "traj",
			appVersion: expect.any(String),
			platform: expect.any(String),
			lang: "en",
			message: "Hello",
			replyEmail: "nok@example.com",
		})
		expect(existsSync(trajHome)).toBe(false)
	})

	it("prints the notice in the human format", async () => {
		const res = await capture(["feedback", "preview", "Hello"], env(home()))
		expect(res.code).toBe(0)
		expect(res.out).toContain("emailed to the team and kept 180 days at most")
		expect(res.out).toContain("Nothing was sent.")
	})
})

describe("openretire feedback send", () => {
	it("saves the receipt, prints it without the secret, and keeps the file to its owner", async () => {
		const trajHome = home()
		const res = await capture(["feedback", "send", "  Hello  ", "--json"], env(trajHome))
		expect(res.code).toBe(0)
		const shown = JSON.parse(res.out)
		expect(shown).toMatchObject({ message: "Hello", app: "traj", kind: "feedback" })
		expect(shown.id).toHaveLength(22)
		expect(shown.expiresOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
		expect(shown.sentOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
		expect(shown.secret).toBeUndefined()
		const saved = JSON.parse(await Bun.file(receiptsPath({ TRAJ_HOME: trajHome })).text()) as {
			receipts: { id: string; secret: string }[]
		}
		expect(saved.receipts).toHaveLength(1)
		expect(saved.receipts[0]?.id).toBe(shown.id)
		expect(res.out).not.toContain(saved.receipts[0]?.secret)
		expect(res.err).not.toContain(saved.receipts[0]?.secret)
		expect(fileMode(receiptsPath({ TRAJ_HOME: trajHome }))).toBe(0o600)
	})

	it("takes the desktop app's client and version from TRAJ_INTAKE_CLIENT", async () => {
		const res = await capture(
			["feedback", "send", "Hello", "--json"],
			env(home(), { TRAJ_INTAKE_CLIENT: "desktop/0.3.0" }),
		)
		expect(res.code).toBe(0)
		expect(JSON.parse(res.out)).toMatchObject({ app: "desktop", appVersion: "0.3.0" })
	})

	it("refuses a bad message before writing anything", async () => {
		const trajHome = home()
		const res = await capture(["feedback", "send", "   ", "--json"], env(trajHome))
		expect(res.code).toBe(2)
		expect(errorOf(res)).toMatchObject({ code: "feedback_empty", exitCode: 2 })
		expect(existsSync(trajHome)).toBe(false)
	})

	it("reports an unreachable service as an offline failure and saves no receipt", async () => {
		const trajHome = home()
		const res = await capture(
			["feedback", "send", "Hello", "--json"],
			env(trajHome, { TRAJ_INTAKE_URL: "http://127.0.0.1:1" }),
		)
		expect(res.code).toBe(3)
		expect(errorOf(res)).toMatchObject({ code: "intake_offline", exitCode: 3 })
		// The receipts file is proved writable before the send, so it exists, but holds nothing.
		const path = receiptsPath({ TRAJ_HOME: trajHome })
		expect(existsSync(path)).toBe(true)
		expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ receipts: [] })
	})

	it("sends nothing when the receipts file cannot be read", async () => {
		const trajHome = home()
		mkdirSync(trajHome, { recursive: true })
		writeFileSync(join(trajHome, "intake-receipts.json"), "not json")
		const stub = startStubIntake()
		try {
			const res = await capture(
				["feedback", "send", "Hello", "--json"],
				env(trajHome, { TRAJ_INTAKE_URL: stub.url }),
			)
			expect(errorOf(res)).toMatchObject({ code: "receipts_corrupt" })
			expect(stub.held().size).toBe(0)
		} finally {
			stub.close()
		}
	})

	it("sends nothing when the receipts file cannot be written", async () => {
		const trajHome = home()
		mkdirSync(trajHome, { recursive: true })
		chmodSync(trajHome, 0o500)
		const stub = startStubIntake()
		try {
			const res = await capture(
				["feedback", "send", "Hello", "--json"],
				env(trajHome, { TRAJ_INTAKE_URL: stub.url }),
			)
			expect(errorOf(res)).toMatchObject({ code: "permission_denied" })
			expect(stub.held().size).toBe(0)
		} finally {
			chmodSync(trajHome, 0o700)
			stub.close()
		}
	})
})
