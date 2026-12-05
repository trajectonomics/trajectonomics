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
			]),
		).toEqual({
			ok: true,
			args: {
				file: "update.json",
				url: "http://localhost:8787",
				testTo: "owner@example.test",
				testLanguage: "th",
				postalAddress: "123 Main St",
				dryRun: false,
			},
		})
	})

	it("defaults url to auth.trajectonomics.com and dryRun to false", () => {
		expect(parseSendUpdateArgs(["--file", "update.json"])).toEqual({
			ok: true,
			args: {
				file: "update.json",
				url: DEFAULT_AUTH_URL,
				testTo: undefined,
				testLanguage: undefined,
				postalAddress: undefined,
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
})
