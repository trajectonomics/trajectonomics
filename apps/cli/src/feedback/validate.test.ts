import { describe, expect, it } from "bun:test"
import { isAppError } from "../errors"
import { prepareFeedback } from "./prepare"
import { checkedEmail, checkedMessage } from "./validate"

const ENV = { TRAJ_INTAKE_CLIENT: undefined, TRAJ_INTAKE_URL: undefined }

function codeOf(outcome: unknown): string {
	return isAppError(outcome) ? outcome.body.code : "ok"
}

function bodyOf(overrides: Record<string, string | undefined> = {}) {
	return prepareFeedback({ message: "Hello", ...overrides }, ENV, "1.0.0", "linux", "x64")
}

/** The body of a preparation that must succeed; a failure fails the test by code. */
function validBody(overrides: Record<string, string | undefined> = {}) {
	const prepared = bodyOf(overrides)
	if (isAppError(prepared)) throw new Error(prepared.body.code)
	return prepared.body
}

describe("the feedback message", () => {
	it("is trimmed", () => {
		expect(checkedMessage("  hi there \n")).toBe("hi there")
	})

	for (const empty of ["", "   ", "\n\t"]) {
		it(`refuses an empty message ${JSON.stringify(empty)}`, () => {
			expect(codeOf(checkedMessage(empty))).toBe("feedback_empty")
		})
	}

	it("takes 4000 characters and refuses 4001", () => {
		expect(checkedMessage("x".repeat(4000))).toHaveLength(4000)
		expect(codeOf(checkedMessage("x".repeat(4001)))).toBe("feedback_too_long")
	})

	it("keeps newlines and tabs", () => {
		expect(checkedMessage("line one\nline\ttwo")).toBe("line one\nline\ttwo")
	})

	for (const text of ["a\u0000b", "a\u0007b", "a\u007fb", "a\u0085b"]) {
		it(`refuses the control character in ${JSON.stringify(text)}`, () => {
			expect(codeOf(checkedMessage(text))).toBe("feedback_control_chars")
		})
	}
})

describe("the reply email", () => {
	it("takes plain ASCII addresses", () => {
		expect(checkedEmail("nok@example.com")).toBe("nok@example.com")
		expect(checkedEmail("a.b+c@sub.example.co")).toBe("a.b+c@sub.example.co")
		expect(checkedEmail("NOK@Example.COM")).toBe("NOK@Example.COM")
	})

	for (const email of [
		"",
		"a@b",
		"a,b@c.co",
		"<a@b.co>",
		"a@b.co\r\nBcc: x@y.co",
		"nök@example.com",
		"a b@c.co",
		"a@b.c",
		"a@@b.co",
		`${"a".repeat(243)}@example.com`,
	]) {
		it(`refuses ${JSON.stringify(email)}`, () => {
			expect(codeOf(checkedEmail(email))).toBe("feedback_bad_email")
		})
	}
})

describe("the prepared body", () => {
	it("is exactly the closed body the service takes", () => {
		expect(validBody()).toEqual({
			app: "traj",
			appVersion: "1.0.0",
			platform: "linux x64",
			lang: "en",
			message: "Hello",
			replyEmail: null,
		})
	})

	it("names desktop and its version when the desktop app sets the client", () => {
		const prepared = prepareFeedback(
			{ message: "Hello" },
			{ TRAJ_INTAKE_CLIENT: "desktop/0.3.0" },
			"9.9.9",
			"linux",
			"x64",
		)
		if (isAppError(prepared)) throw new Error(prepared.body.code)
		expect(prepared).toMatchObject({ client: { app: "desktop", header: "desktop/0.3.0" } })
	})

	it("keeps the reply email and a null platform when unknown", () => {
		expect(validBody({ replyEmail: "nok@example.com" })).toMatchObject({
			replyEmail: "nok@example.com",
		})
		const unknown = prepareFeedback({ message: "Hello" }, ENV, "1.0.0", "", "")
		if (isAppError(unknown)) throw new Error(unknown.body.code)
		expect(unknown.body.platform).toBeNull()
	})

	it("refuses a body over eight kilobytes even at 4000 characters", () => {
		const thai = "ก".repeat(3000)
		expect(codeOf(bodyOf({ message: thai }))).toBe("feedback_too_long")
	})

	it("refuses an invalid client before looking at the message", () => {
		expect(
			codeOf(
				prepareFeedback({ message: "" }, { TRAJ_INTAKE_CLIENT: "nope" }, "1.0.0", "linux", "x64"),
			),
		).toBe("intake_client_invalid")
	})
})
