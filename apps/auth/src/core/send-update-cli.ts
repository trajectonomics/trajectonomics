/**
 * Strict CLI argument parsing for `scripts/send-update.ts` (ADR 0009).
 *
 * The flag readers live in `send-update-flags.ts` so each module stays small; this one decides
 * what a valid combination is, and fails closed on any mistake.
 */
import {
	parseAddress,
	parseLanguage,
	parseTestTo,
	type RawValues,
	rawParse,
	trimmedString,
} from "./send-update-flags"

export const DEFAULT_AUTH_URL = "https://platform.trajectonomics.com"

export type SendUpdateCliArgs = {
	readonly file: string
	readonly url: string
	readonly testTo: string | undefined
	readonly testLanguage: "en" | "th" | undefined
	readonly postalAddress: string | undefined
	readonly from: string | undefined
	readonly replyTo: string | undefined
	readonly dryRun: boolean
}

export type ParseSendUpdateResult =
	| { readonly ok: true; readonly args: SendUpdateCliArgs }
	| { readonly ok: false; readonly error: string }

/** The required content file and the endpoint origin, both trimmed and never blank. */
function parseTarget(
	values: RawValues,
): { ok: true; value: { file: string; url: string } } | { ok: false; error: string } {
	const file = trimmedString(values["file"]) ?? ""
	if (file === "") return { ok: false, error: "send-update: --file <path> is required" }
	const url = (trimmedString(values["url"]) ?? DEFAULT_AUTH_URL).replace(/\/$/, "")
	if (url === "") return { ok: false, error: "send-update: --url must not be empty" }
	return { ok: true, value: { file, url } }
}

/** Parses `process.argv.slice(2)` for `scripts/send-update.ts`, failing closed on any mistake. */
export function parseSendUpdateArgs(argv: readonly string[]): ParseSendUpdateResult {
	const raw = rawParse(argv)
	if (!raw.ok) return raw
	const { values } = raw
	const target = parseTarget(values)
	if (!target.ok) return target
	const dryRun = values["dry-run"] === true
	const testTo = parseTestTo(values, dryRun)
	if (!testTo.ok) return testTo
	const testLanguage = parseLanguage(values["test-lang"])
	if (testLanguage === "invalid") {
		return { ok: false, error: "send-update: --test-lang must be 'en' or 'th'" }
	}
	if (testLanguage !== undefined && testTo.value === undefined) {
		return { ok: false, error: "send-update: --test-lang requires --test-to" }
	}
	const postalAddress =
		typeof values["postal-address"] === "string" ? values["postal-address"] : undefined
	const from = parseAddress(values, "from")
	if (!from.ok) return from
	const replyTo = parseAddress(values, "reply-to")
	if (!replyTo.ok) return replyTo
	return {
		ok: true,
		args: {
			file: target.value.file,
			url: target.value.url,
			testTo: testTo.value,
			testLanguage,
			postalAddress,
			from: from.value,
			replyTo: replyTo.value,
			dryRun,
		},
	}
}
