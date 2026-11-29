import { readFileSync } from "node:fs"
import { expect, type Page } from "@playwright/test"
import { BASE_URL } from "./base-url"
import { chooseBeforeLoad, settle } from "./demo"

// The Net worth card reads the viewing month on demand (web ADR 0042). These helpers serve the Demo as the
// loopback Snapshot and answer its one `/reread` with the Demo's own generated month file, so the figures are
// the CLI's. Nothing writes: the session and the read are answered here.
const DEMO = readFileSync(new URL("../public/demo/snapshot.json", import.meta.url), "utf8")
const PAST = readFileSync(new URL("../public/demo/pnl/2025-06.json", import.meta.url), "utf8")
const AS_OF = readFileSync(new URL("../public/demo/pnl/2026-10.json", import.meta.url), "utf8")

type Answer = (month: string) => string

/** Serves the Demo Snapshot and answers the session and the P&L month read. */
export async function loopback(
	page: Page,
	answer: Answer = (month) => (month === "2026-10" ? AS_OF : PAST),
	hideAmounts = false,
): Promise<void> {
	await chooseBeforeLoad(page, { theme: "light", hideAmounts })
	await page.route(/\/snapshot\.json$/, (route) =>
		route.fulfill({ contentType: "application/json", body: DEMO }),
	)
	await page.route(/\/edit-session$/, (route) => route.fulfill({ json: { token: "browser" } }))
	await page.route(/\/reread$/, (route) => {
		const body = route.request().postDataJSON() as { pnlMonth?: { month: string } }
		expect(body.pnlMonth?.month).toMatch(/^\d{4}-\d{2}$/)
		return route.fulfill({
			contentType: "application/json",
			body: answer(body.pnlMonth?.month ?? ""),
		})
	})
}

export async function open(page: Page, path: string): Promise<void> {
	await page.goto(`${BASE_URL}${path}`)
	await settle(page, "light")
}
