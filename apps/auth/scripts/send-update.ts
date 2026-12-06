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
 *     [--from <address>] [--reply-to <address>]
 */
import { readFileSync } from "node:fs"
import { parseSendUpdateArgs } from "../src/core/send-update-cli"

/** Prints a failure and exits non-zero, typed `never` so a check narrows the value it refused. */
function fail(message: string): never {
	console.error(message)
	process.exit(2)
	throw new Error("unreachable")
}

const parsed = parseSendUpdateArgs(process.argv.slice(2))
if (!parsed.ok) fail(parsed.error)
const cli = parsed.args

const secret = process.env["MARKETING_SEND_SECRET"]
if (secret === undefined || secret.trim() === "") {
	fail("send-update: MARKETING_SEND_SECRET is not set")
}
let content: Record<string, unknown>
try {
	content = JSON.parse(readFileSync(cli.file, "utf8")) as Record<string, unknown>
} catch (error) {
	fail(`send-update: ${cli.file} is not valid JSON (${String(error)})`)
}

const payload: Record<string, unknown> = { ...content }
if (cli.testTo !== undefined) payload["testTo"] = cli.testTo
if (cli.testLanguage !== undefined) payload["testLanguage"] = cli.testLanguage
if (cli.postalAddress !== undefined) payload["postalAddress"] = cli.postalAddress
if (cli.from !== undefined) payload["from"] = cli.from
if (cli.replyTo !== undefined) payload["replyTo"] = cli.replyTo
if (cli.dryRun) payload["dryRun"] = true

const response = await fetch(`${cli.url}/api/marketing/send`, {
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
