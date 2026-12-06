import { describe, expect, it } from "bun:test"
import { DEFAULT_AUTH_URL, parseSendUpdateArgs } from "./send-update-cli"

describe("parseSendUpdateArgs", () => {
	it("parses valid flags in both space-separated and equals forms", () => {
		expect(
			parseSendUpdateArgs([
				"--file=update.json",
				"--test-to=owner@example.test",
				"--test-lang=th",
				"--url=http://localhost:8787/",
				"--postal-address",
				"123 Main St",
				"--from",
				"Trajectonomics <news@updates.trajectonomics.com>",
				"--reply-to=hello@trajectonomics.com",
			]),
		).toEqual({
			ok: true,
			args: {
				file: "update.json",
				url: "http://localhost:8787",
				testTo: "owner@example.test",
				testLanguage: "th",
				postalAddress: "123 Main St",
				from: "Trajectonomics <news@updates.trajectonomics.com>",
				replyTo: "hello@trajectonomics.com",
				dryRun: false,
			},
		})
	})

	it("defaults url to platform.trajectonomics.com and dryRun to false", () => {
		expect(parseSendUpdateArgs(["--file", "update.json"])).toEqual({
			ok: true,
			args: {
				file: "update.json",
				url: DEFAULT_AUTH_URL,
				testTo: undefined,
				testLanguage: undefined,
				postalAddress: undefined,
				from: undefined,
				replyTo: undefined,
				dryRun: false,
			},
		})
	})

	it("rejects unknown flags so a typo like --dryrun never triggers a live send", () => {
		const result = parseSendUpdateArgs(["--file", "update.json", "--dryrun"])
		expect(result.ok).toBe(false)
	})

	it("rejects missing option values such as bare --test-to", () => {
		const result = parseSendUpdateArgs(["--file", "update.json", "--test-to"])
		expect(result.ok).toBe(false)
	})

	it("rejects --test-to combined with --dry-run", () => {
		const result = parseSendUpdateArgs([
			"--file",
			"update.json",
			"--test-to",
			"owner@example.test",
			"--dry-run",
		])
		expect(result.ok).toBe(false)
	})

	it("rejects invalid --test-lang and stray positional arguments", () => {
		expect(parseSendUpdateArgs(["--file", "update.json", "--test-lang", "fr"]).ok).toBe(false)
		expect(parseSendUpdateArgs(["--file", "update.json", "extra"]).ok).toBe(false)
	})

	it("refuses --test-lang without --test-to, so a test flag never becomes a live send", () => {
		const result = parseSendUpdateArgs(["--file", "update.json", "--test-lang", "en"])
		expect(result).toEqual({ ok: false, error: "send-update: --test-lang requires --test-to" })
	})

	it("trims --from and --reply-to and rejects a blank one", () => {
		const parsed = parseSendUpdateArgs([
			"--file",
			"update.json",
			"--from",
			"  Trajectonomics <news@updates.trajectonomics.com>  ",
			"--reply-to",
			"hello@trajectonomics.com",
		])
		expect(parsed).toMatchObject({
			ok: true,
			args: { from: "Trajectonomics <news@updates.trajectonomics.com>" },
		})
		expect(parseSendUpdateArgs(["--file", "update.json", "--from", "  "]).ok).toBe(false)
		expect(parseSendUpdateArgs(["--file", "update.json", "--reply-to", ""]).ok).toBe(false)
	})
})
