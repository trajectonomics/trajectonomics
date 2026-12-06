/**
 * The flag readers `scripts/send-update.ts` parses with (ADR 0009).
 *
 * `parseArgs` runs with `strict: true`, so a mistyped flag, a missing value or a stray positional
 * fails closed here instead of falling through to a live send against production.
 */
import { parseArgs } from "node:util"

export type RawValues = ReturnType<typeof parseArgs>["values"]

/** Reads argv with every flag the script declares; an undeclared one is an error. */
export function rawParse(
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
				from: { type: "string" },
				"reply-to": { type: "string" },
				"dry-run": { type: "boolean", default: false },
			},
		})
		return { ok: true, values }
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error)
		return { ok: false, error: `send-update: ${message}` }
	}
}

export function trimmedString(value: unknown): string | undefined {
	return typeof value === "string" ? value.trim() : undefined
}

export function parseLanguage(value: unknown): "en" | "th" | undefined | "invalid" {
	if (value === undefined) return undefined
	return value === "en" || value === "th" ? value : "invalid"
}

export function parseTestTo(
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

/** An optional address flag, trimmed and refused when blank, so an empty line never ships. */
export function parseAddress(
	values: RawValues,
	flag: string,
): { ok: true; value: string | undefined } | { ok: false; error: string } {
	const raw = values[flag]
	if (raw === undefined) return { ok: true, value: undefined }
	const trimmed = trimmedString(raw) ?? ""
	if (trimmed === "") return { ok: false, error: `send-update: --${flag} must not be empty` }
	return { ok: true, value: trimmed }
}
