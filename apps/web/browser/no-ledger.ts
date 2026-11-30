import { spawn } from "node:child_process"
import { once } from "node:events"
import { fileURLToPath } from "node:url"
import { expect, type Page } from "@playwright/test"

/** The no-ledger server's one stdout line: where it is, and the scratch paths its ledger will live in. */
export interface NoLedgerServer {
	readonly url: string
	readonly home: string
	readonly traj: string
}

const APP = fileURLToPath(new URL("..", import.meta.url))

/** Spawns `browser/serve-no-ledger.ts` and reads its one JSON line; `stop` waits for its scratch sweep. */
export async function startNoLedger(): Promise<{
	server: NoLedgerServer
	stop: () => Promise<void>
}> {
	const child = spawn("bun", ["browser/serve-no-ledger.ts"], {
		cwd: APP,
		stdio: ["ignore", "pipe", "pipe"],
	})
	let out = ""
	let err = ""
	const stop = async (): Promise<void> => {
		if (child.exitCode !== null) return
		child.kill("SIGTERM")
		await once(child, "exit")
	}
	const server = await new Promise<NoLedgerServer>((resolve, reject) => {
		child.stdout.setEncoding("utf8")
		child.stderr.setEncoding("utf8")
		child.stdout.on("data", (chunk: string) => {
			out += chunk
			if (out.includes("\n")) resolve(JSON.parse(out.split("\n")[0] ?? "") as NoLedgerServer)
		})
		child.stderr.on("data", (chunk: string) => {
			err += chunk
		})
		child.on("exit", () => reject(new Error(`serve-no-ledger exited: ${err.trim()}`)))
	})
	return { server, stop }
}

/** Adds one account from its tile, and waits for the sentence that says the CLI wrote it. */
export async function addAccount(
	page: Page,
	tile: string,
	name: string,
	value: string,
): Promise<void> {
	await page.locator(`#start-tile-${tile}`).click()
	await page.locator("#start-name").fill(name)
	await page.locator("#start-value").fill(value)
	await page.getByRole("button", { name: "Add", exact: true }).click()
	await expect(page.getByText(`Added ${name}.`)).toBeVisible({ timeout: 60_000 })
}
