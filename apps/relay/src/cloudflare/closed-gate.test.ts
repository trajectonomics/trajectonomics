import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { billingFrom } from "./billing/settings"
import { configFrom } from "./config"

/** Drops `//` and `/* *\/` comments, keeping string literals whole, so a `//` inside a URL survives. */
const COMMENT_OR_STRING = /("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g

/** The `vars` block of the real `wrangler.jsonc`. */
function deployedVars(): Record<string, string> {
	const text = readFileSync(join(import.meta.dir, "../../wrangler.jsonc"), "utf8")
	const json = text.replace(COMMENT_OR_STRING, (_match, str: string | undefined) => str ?? "")
	return (JSON.parse(json) as { vars: Record<string, string> }).vars
}

test("the deployed vars leave the gate closed: allow-list with nobody admitted", () => {
	const vars = deployedVars()
	expect(vars["RELAY_ALLOWED_ACCOUNTS"]).toBeUndefined()
	const result = configFrom(vars)
	expect(result.ok).toBe(true)
	if (!result.ok) return
	expect(result.config.stage).toBe("allow-list")
	expect(result.config.allowedAccounts.size).toBe(0)
})

test("the deployed vars leave billing off", () => {
	const result = billingFrom(deployedVars())
	expect(result.ok).toBe(true)
	if (!result.ok) return
	expect(result.settings.paidFrom).toBeUndefined()
})
