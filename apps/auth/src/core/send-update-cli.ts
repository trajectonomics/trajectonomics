/**
 * Strict CLI argument parsing for `scripts/send-update.ts` (ADR 0009).
 *
 * Uses `parseArgs` with `strict: true` so a mistyped flag (such as `--dryrun`), a missing option
 * value or a stray positional argument fails closed instead of silently falling through to a live
 * send against production.
 */
import { parseArgs } from "node:util"

export const DEFAULT_AUTH_URL = "https://auth.trajectonomics.com"

export type SendUpdateCliArgs = {
	readonly file: string
	readonly url: string
	readonly testTo: string | undefined
	readonly testLanguage: "en" | "th" | undefined
	readonly postalAddress: string | undefined
	readonly dryRun: boolean
}

export type ParseSendUpdateResult =
	| { readonly ok: true; readonly args: SendUpdateCliArgs }
	| { readonly ok: false; readonly error: string }

type RawValues = ReturnType<typeof parseArgs>["values"]

function rawParse(
	argv: readonly string[],
): { ok: true; values: RawValues } | { ok: false; error: string } {
	try {
		const { values } = parseArgs({
			args: [...argv],
			strict: true,
			allowPositionals: false,
			options: {
				file: { type: "string" },
				url: { type: "string" },
				"test-to": { type: "string" },
				"test-lang": { type: "string" },
				"postal-address": { type: "string" },
				"dry-run": { type: "boolean", default: false },
			},
		})
		return { ok: true, values }
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error)
		return { ok: false, error: `send-update: ${message}` }
	}
}

function trimmedString(value: unknown): string | undefined {
	return typeof value === "string" ? value.trim() : undefined
}

function parseLanguage(value: unknown): "en" | "th" | undefined | "invalid" {
	if (value === undefined) return undefined
	return value === "en" || value === "th" ? value : "invalid"
}

function parseTestTo(
	values: RawValues,
	dryRun: boolean,
): { ok: true; value: string | undefined } | { ok: false; error: string } {
	const raw = values["test-to"]
	if (raw === undefined) return { ok: true, value: undefined }
	const trimmed = typeof raw === "string" ? raw.trim() : ""
	if (trimmed === "") return { ok: false, error: "send-update: --test-to must not be empty" }
	if (dryRun) return { ok: false, error: "send-update: --test-to and --dry-run cannot be combined" }
	return { ok: true, value: trimmed }
}

/** Parses `process.argv.slice(2)` for `scripts/send-update.ts`, failing closed on any mistake. */
export function parseSendUpdateArgs(argv: readonly string[]): ParseSendUpdateResult {
	const raw = rawParse(argv)
	if (!raw.ok) return raw
	const { values } = raw
	const file = trimmedString(values["file"]) ?? ""
	if (file === "") return { ok: false, error: "send-update: --file <path> is required" }
	const url = (trimmedString(values["url"]) ?? DEFAULT_AUTH_URL).replace(/\/$/, "")
	if (url === "") return { ok: false, error: "send-update: --url must not be empty" }
	const dryRun = values["dry-run"] === true
	const testTo = parseTestTo(values, dryRun)
	if (!testTo.ok) return testTo
	const testLanguage = parseLanguage(values["test-lang"])
	if (testLanguage === "invalid") {
		return { ok: false, error: "send-update: --test-lang must be 'en' or 'th'" }
	}
	const postalAddress =
		typeof values["postal-address"] === "string" ? values["postal-address"] : undefined
	return {
		ok: true,
		args: { file, url, testTo: testTo.value, testLanguage, postalAddress, dryRun },
	}
}
