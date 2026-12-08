import { describe, expect, it } from "bun:test"
import { checkPassword } from "./password"

describe("checkPassword", () => {
	it("accepts a passphrase of at least 12 characters that scores 4", () => {
		expect(checkPassword("Ocelot-Harbor-Quill-9162")).toEqual({ ok: true })
	})

	it("refuses a common password that scores below 4, and never repeats it", () => {
		const outcome = checkPassword("password1234")
		expect(outcome.ok).toBe(false)
		if (outcome.ok) throw new Error("the password was accepted")
		expect(outcome.code).toBe("sync_password_weak")
		expect(outcome.reason).toContain("scores 1 out of 4")
		expect(outcome.reason).not.toContain("password1234")
	})

	it("refuses a strong password that is shorter than 12 characters", () => {
		const outcome = checkPassword("Tq7#vL2!pK")
		expect(outcome.ok).toBe(false)
		if (outcome.ok) throw new Error("the password was accepted")
		expect(outcome.reason).toContain("10 characters")
	})

	it("counts characters after NFC, so the decomposed and composed forms of one Thai password agree", () => {
		const composed = "กู่-Ocelot-Harbor-Quill-9162"
		const decomposed = "กู่-Ocelot-Harbor-Quill-9162"
		expect(decomposed.normalize("NFC")).toBe(composed)
		expect(checkPassword(decomposed)).toEqual({ ok: true })
		expect(checkPassword(composed)).toEqual({ ok: true })
	})

	it("refuses a password longer than it scores, before zxcvbn runs on it", () => {
		const outcome = checkPassword("Ocelot-Harbor-Quill-9162 ".repeat(50))
		expect(outcome.ok).toBe(false)
		if (outcome.ok) throw new Error("the password was accepted")
		expect(outcome.reason).toContain("the most this CLI takes is 1024")
	})

	it("refuses a string with a lone surrogate, which has no UTF-8 form", () => {
		const outcome = checkPassword("Ocelot-Harbor-Quill-9162\uD800")
		expect(outcome.ok).toBe(false)
		if (outcome.ok) throw new Error("the password was accepted")
		expect(outcome.reason).toContain("not valid Unicode")
	})
})
