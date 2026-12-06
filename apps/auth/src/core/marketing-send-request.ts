/** What `POST /api/marketing/send` accepts: a slug update id and both language templates. */
import type { ConsentLanguage } from "./marketing-consent-rules"
import type { MarketingSendRequestError, MarketingTemplate } from "./marketing-send-rules"

export type MarketingSendRequest = {
	readonly updateId: string
	readonly en: MarketingTemplate
	readonly th: MarketingTemplate
	readonly postalAddress: string | undefined
	readonly from: string | undefined
	readonly replyTo: string | undefined
	readonly dryRun: boolean
	readonly testTo: string | undefined
	readonly testLanguage: ConsentLanguage
}

const UPDATE_ID = /^[a-z0-9][a-z0-9._-]{0,127}$/i

/** Every top-level key a request may carry, so a typo like `dryrun` fails closed. */
const KNOWN_KEYS: readonly string[] =
	"updateId en th postalAddress from replyTo dryRun testTo testLanguage".split(" ")

function isWritten(value: unknown): value is string {
	return typeof value === "string" && value.trim() !== ""
}

function templateOf(value: unknown): MarketingTemplate | null {
	if (typeof value !== "object" || value === null) return null
	const record = value as Record<string, unknown>
	if (!isWritten(record["subject"]) || !isWritten(record["text"]) || !isWritten(record["html"])) {
		return null
	}
	return { subject: record["subject"], text: record["text"], html: record["html"] }
}

type OptionalRule = {
	readonly key: string
	readonly error: MarketingSendRequestError
	readonly valid: (value: unknown) => boolean
}

const OPTIONAL_RULES: readonly OptionalRule[] = [
	{
		key: "postalAddress",
		error: "invalid_postal_address",
		valid: (value) => typeof value === "string",
	},
	{ key: "from", error: "invalid_from", valid: isWritten },
	{ key: "replyTo", error: "invalid_reply_to", valid: isWritten },
	{ key: "dryRun", error: "invalid_dry_run", valid: (value) => typeof value === "boolean" },
	{
		key: "testTo",
		error: "invalid_test_to",
		valid: (value) => typeof value === "string" && value.includes("@"),
	},
	{
		key: "testLanguage",
		error: "invalid_test_language",
		valid: (value) => value === "en" || value === "th",
	},
]

function updateIdOf(record: Record<string, unknown>): string | null {
	const value = record["updateId"]
	return typeof value === "string" && UPDATE_ID.test(value) ? value : null
}

function optionalError(record: Record<string, unknown>): MarketingSendRequestError | null {
	const unknown = Object.keys(record).find((key) => !KNOWN_KEYS.includes(key))
	if (unknown !== undefined) return "unknown_field"
	for (const rule of OPTIONAL_RULES) {
		const value = record[rule.key]
		if (value !== undefined && !rule.valid(value)) return rule.error
	}
	return null
}

export function parseSendRequest(
	body: unknown,
):
	| { readonly ok: true; readonly request: MarketingSendRequest }
	| { readonly ok: false; readonly error: MarketingSendRequestError } {
	if (typeof body !== "object" || body === null) return { ok: false, error: "invalid_body" }
	const record = body as Record<string, unknown>
	const updateId = updateIdOf(record)
	if (updateId === null) return { ok: false, error: "invalid_update_id" }
	const en = templateOf(record["en"])
	if (en === null) return { ok: false, error: "invalid_en" }
	const th = templateOf(record["th"])
	if (th === null) return { ok: false, error: "invalid_th" }
	const error = optionalError(record)
	if (error !== null) return { ok: false, error }
	const dryRun = (record["dryRun"] as boolean | undefined) ?? false
	const testTo = record["testTo"] as string | undefined
	if (dryRun && testTo !== undefined) return { ok: false, error: "test_to_with_dry_run" }
	return {
		ok: true,
		request: {
			updateId,
			en,
			th,
			postalAddress: record["postalAddress"] as string | undefined,
			from: record["from"] as string | undefined,
			replyTo: record["replyTo"] as string | undefined,
			dryRun,
			testTo,
			testLanguage: (record["testLanguage"] as ConsentLanguage | undefined) ?? "en",
		},
	}
}
