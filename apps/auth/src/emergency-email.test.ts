import { describe, expect, it } from "bun:test"
import { handleEmergencyEmail } from "./emergency-email"
import {
	bodyOf,
	env,
	insertConsent,
	insertUser,
	mailbox,
	NOW,
} from "./marketing/marketing-fixtures"
import { migratedSqlite } from "./oauth/sqlite-d1"

const URL_ = "https://auth.internal/internal/emergency-email"

const RELEASE_AT = Date.parse("2027-01-15T08:30:00.000Z")
const USED_AT = Date.parse("2027-01-10T12:00:00.000Z")

function post(body: unknown): Request {
	return new Request(URL_, {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: typeof body === "string" ? body : JSON.stringify(body),
	})
}

const emergencyBody = {
	kind: "emergency-request",
	owner_id: "owner",
	requester_id: "requester",
	wait_days: 7,
	release_at: RELEASE_AT,
}

const kitBody = {
	kind: "kit-used",
	owner_id: "owner",
	holder_id: "holder",
	kit_name: "Desk drawer kit",
	used_at: USED_AT,
}

/** Captures the warnings the handler logs, so a test can prove no address reached them. */
async function captureWarnings(run: () => Promise<void>): Promise<string[]> {
	const warnings: string[] = []
	const original = console.warn
	console.warn = (...parts: unknown[]) => {
		warnings.push(parts.map(String).join(" "))
	}
	try {
		await run()
	} finally {
		console.warn = original
	}
	return warnings
}

describe("POST /internal/emergency-email", () => {
	it("answers 405 with Allow: POST for any other method", async () => {
		const database = migratedSqlite()
		const response = await handleEmergencyEmail(new Request(URL_, { method: "GET" }), env(database))
		expect(response.status).toBe(405)
		expect(response.headers.get("allow")).toBe("POST")
	})

	it("answers 400 for a body that is not JSON, and for a field that fails", async () => {
		const database = migratedSqlite()
		const notJson = await handleEmergencyEmail(post("{not json"), env(database))
		expect(notJson.status).toBe(400)
		expect(await bodyOf(notJson)).toEqual({ error: "invalid_body" })

		const badWait = await handleEmergencyEmail(
			post({ ...emergencyBody, wait_days: 31 }),
			env(database),
		)
		expect(badWait.status).toBe(400)
		expect(await bodyOf(badWait)).toEqual({ error: "invalid_wait_days" })
	})

	it("answers 404 when the owner has no account or no email", async () => {
		const database = migratedSqlite()
		insertUser(database, "requester")
		const missing = await handleEmergencyEmail(post(emergencyBody), env(database))
		expect(missing.status).toBe(404)
		expect(await bodyOf(missing)).toEqual({ error: "owner_not_found" })

		insertUser(database, "owner", "")
		const blank = await handleEmergencyEmail(post(emergencyBody), env(database))
		expect(blank.status).toBe(404)
	})

	it("answers 503 without sending when the email binding is absent", async () => {
		const database = migratedSqlite()
		insertUser(database, "owner")
		const response = await handleEmergencyEmail(post(emergencyBody), env(database))
		expect(response.status).toBe(503)
		expect(await bodyOf(response)).toEqual({ error: "email_not_configured" })
	})

	it("sends an emergency request to the owner from the onboarded sender, or EMERGENCY_FROM_ADDRESS", async () => {
		const database = migratedSqlite()
		insertUser(database, "owner", "owner@example.test")
		insertUser(database, "requester", "requester@example.test")
		const mail = mailbox()
		const response = await handleEmergencyEmail(
			post(emergencyBody),
			env(database, { email: mail.binding }),
		)
		expect(response.status).toBe(200)
		expect(await bodyOf(response)).toEqual({ sent: true })
		expect(mail.sent).toHaveLength(1)
		const [message] = mail.sent
		expect(message?.to).toBe("owner@example.test")
		expect(message?.from).toEqual({
			name: "Trajectonomics",
			email: "release@updates.trajectonomics.com",
		})
		expect(message?.replyTo).toEqual("hello@trajectonomics.com")
		expect(message?.subject).toBe("Someone asked for emergency access to your data")
		expect(message?.text).toContain("requester (account ID: requester)")

		const customMail = mailbox()
		const customEnv = {
			...env(database, { email: customMail.binding }),
			EMERGENCY_FROM_ADDRESS: "Trajectonomics <security@trajectonomics.com>",
		}
		const customRes = await handleEmergencyEmail(post(emergencyBody), customEnv)
		expect(customRes.status).toBe(200)
		expect(customMail.sent[0]?.from).toEqual({
			name: "Trajectonomics",
			email: "security@trajectonomics.com",
		})
	})

	it("sends a kit-used email with the holder's display name when it has one", async () => {
		const database = migratedSqlite()
		insertUser(database, "owner", "owner@example.test")
		insertUser(database, "holder")
		database.query('update "user" set "name" = ? where "id" = ?').run("Holder Nok", "holder")
		const mail = mailbox()
		const response = await handleEmergencyEmail(
			post(kitBody),
			env(database, { email: mail.binding }),
		)
		expect(response.status).toBe(200)
		expect(mail.sent[0]?.text).toContain(
			"Emergency kit 'Desk drawer kit' was used by Holder Nok (account ID: holder).",
		)
	})

	it("sends the owner an email even with no marketing opt-in, since it is transactional", async () => {
		const database = migratedSqlite()
		insertUser(database, "owner", "owner@example.test")
		insertConsent(database, { id: "c-out", userId: "owner", optedIn: false })
		const mail = mailbox()
		const response = await handleEmergencyEmail(
			post(kitBody),
			env(database, { email: mail.binding }),
		)
		expect(response.status).toBe(200)
		expect(mail.sent).toHaveLength(1)
	})

	it("sends the owner Thai when their latest consent answer is Thai, and English otherwise", async () => {
		const database = migratedSqlite()
		insertUser(database, "owner", "owner@example.test")
		insertConsent(database, {
			id: "c-old",
			userId: "owner",
			optedIn: true,
			language: "th",
			givenAt: "2026-01-01",
		})
		insertConsent(database, {
			id: "c-new",
			userId: "owner",
			optedIn: true,
			language: "en",
			givenAt: NOW,
		})
		const mail = mailbox()
		await handleEmergencyEmail(post(kitBody), env(database, { email: mail.binding }))
		expect(mail.sent[0]?.subject).toBe("An emergency kit was used on your account")

		insertUser(database, "thai-owner", "thai-owner@example.test")
		insertConsent(database, { id: "c-th", userId: "thai-owner", optedIn: false, language: "th" })
		await handleEmergencyEmail(
			post({ ...kitBody, owner_id: "thai-owner" }),
			env(database, { email: mail.binding }),
		)
		expect(mail.sent[1]?.subject).toBe("มีการใช้ชุดฉุกเฉินในบัญชีของคุณ")
	})

	it("sends the account id alone when the other account has a blank name", async () => {
		const database = migratedSqlite()
		insertUser(database, "owner", "owner@example.test")
		insertUser(database, "requester")
		database.query('update "user" set "name" = ? where "id" = ?').run("   ", "requester")
		const mail = mailbox()
		await handleEmergencyEmail(post(emergencyBody), env(database, { email: mail.binding }))
		expect(mail.sent[0]?.text).toContain("Requested by: account ID: requester")
	})

	it("answers 502 when the send fails, and logs no address", async () => {
		const database = migratedSqlite()
		insertUser(database, "owner", "owner@example.test")
		const mail = mailbox()
		mail.setFailing(true)
		let response: Response | undefined
		const warnings = await captureWarnings(async () => {
			response = await handleEmergencyEmail(post(kitBody), env(database, { email: mail.binding }))
		})
		expect(response?.status).toBe(502)
		expect(await bodyOf(response as Response)).toEqual({ error: "email_send_failed" })
		expect(warnings).toHaveLength(1)
		expect(warnings.join("\n")).not.toContain("owner@example.test")
		expect(warnings.join("\n")).toContain("owner")
	})
})
