/**
 * Sends one product update through `POST /api/marketing/send` (ADR 0009).
 *
 * The content file is the endpoint's JSON body: `updateId`, the `en` and `th` templates, and any
 * optional `postalAddress`, `from` or `replyTo`. The send secret comes from the environment, never
 * from the file.
 *
 * Usage:
 *   MARKETING_SEND_SECRET=… bun scripts/send-update.ts --file update.json [--url <origin>]
 *     [--test-to <email>] [--test-lang en|th] [--dry-run] [--postal-address <address>]
 */
import { readFileSync } from "node:fs"

const args = process.argv.slice(2)

function argument(name: string): string | undefined {
	const index = args.indexOf(name)
	return index < 0 ? undefined : args[index + 1]
}

/** Prints a failure and exits non-zero, typed `never` so a check narrows the value it refused. */
function fail(message: string): never {
	console.error(message)
	process.exit(2)
	throw new Error("unreachable")
}

const file = argument("--file")
if (file === undefined || file === "") fail("send-update: --file <path> is required")
const secret = process.env["MARKETING_SEND_SECRET"]
if (secret === undefined || secret.trim() === "") {
	fail("send-update: MARKETING_SEND_SECRET is not set")
}
let content: Record<string, unknown>
try {
	content = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>
} catch (error) {
	fail(`send-update: ${file} is not valid JSON (${String(error)})`)
}

const testTo = argument("--test-to")
const testLang = argument("--test-lang")
const postalAddress = argument("--postal-address")
const payload: Record<string, unknown> = { ...content }
if (testTo !== undefined) payload["testTo"] = testTo
if (testLang !== undefined) payload["testLanguage"] = testLang
if (postalAddress !== undefined) payload["postalAddress"] = postalAddress
if (args.includes("--dry-run")) payload["dryRun"] = true

const url = (argument("--url") ?? "https://auth.trajectonomics.com").replace(/\/$/, "")
const response = await fetch(`${url}/api/marketing/send`, {
	method: "POST",
	headers: {
		authorization: `Bearer ${secret}`,
		"content-type": "application/json",
	},
	body: JSON.stringify(payload),
})
const text = await response.text()
let printable = text
try {
	printable = JSON.stringify(JSON.parse(text), null, 2)
} catch {
	// A non-JSON error page is printed as it came.
}
console.log(`${response.status} ${response.statusText}`)
console.log(printable)
if (!response.ok) process.exit(1)
