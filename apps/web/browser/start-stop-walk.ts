// Step Stop and Your life on the first-run walk (design PR 12): the CLI's FI age is the default, the chosen age is the
// Milestone the save writes, Your life draws it, and the Dashboard opens without sending the visit back to Welcome.
import { expect, type Page } from "@playwright/test"
import type { Fi } from "../src/lib/contract"
import { formatMonth } from "../src/lib/format/date"
import { defaultHolder } from "../src/lib/view/start/defaults"
import { fiStopAge, stopChoices, stopDefault } from "../src/lib/view/start/stop"
import { focusPointProblems } from "./focus-point"
import { expectNoSideScroll } from "./guided-plan"
import type { NoLedgerServer } from "./no-ledger"
import { scratchTraj } from "./scratch-cli"

/** The As-of and horizon the no-ledger server's snapshot states. */
const AS_OF = "2026-11-30"
const HORIZON = "2053-12-31"

/** The plan's stored stop, as `scenario show` states it. */
interface StoredStop {
	readonly scenario: {
		readonly household?: {
			readonly anchors?: readonly { readonly path: string; readonly age?: number }[]
		} | null
		readonly document?: {
			readonly milestones?: readonly {
				readonly id?: string
				readonly criteria?: readonly { readonly on?: string }[]
			}[]
		}
	}
}

/**
 * Walks Stop and Your life at one width: the default is the CLI's FI age, 1280 chooses 60, the save stores the age,
 * and the Dashboard opens at the server's root. `shoot` takes a screenshot under the run's own directory.
 */
export async function walkStopAndLife(
	page: Page,
	server: NoLedgerServer,
	width: number,
	shoot: (name: string) => Promise<void>,
): Promise<void> {
	await expect(page.getByRole("heading", { name: "When could you stop working?" })).toBeVisible()
	const fi = (await scratchTraj(server.traj, server.home, [
		"fi",
		"--scenario=My plan",
		"--as-of",
		AS_OF,
		"--horizon",
		HORIZON,
	])) as Fi
	const holder = defaultHolder(AS_OF)
	const expected =
		stopDefault(stopChoices(holder, AS_OF, null), null, fiStopAge(fi.fi, holder.born)) ?? 60
	await expect(page.locator("#stop-age")).toHaveValue(String(expected))
	await expect(
		page.getByText("Nobody in your plan earns from work, so nothing stops at this age."),
	).toBeVisible()

	if (width === 1280) {
		await page.locator("#stop-age").selectOption("60")
		await expect(page.locator("aside [data-stop-timeline]")).toContainText("Stop at 60 · Jun 2063")
	} else {
		await expect(page.locator("[data-start-strip]")).toContainText(`Stop at ${expected} · `)
	}
	await shoot("stop.png")
	expect(await page.evaluate(focusPointProblems), "Stop").toEqual([])
	await expectNoSideScroll(page)

	const age = width === 1280 ? 60 : expected
	await page.getByRole("button", { name: "See my life" }).click()
	await expect(page).toHaveURL(/\/start\/life\/$/, { timeout: 120_000 })
	const shown = (await scratchTraj(server.traj, server.home, [
		"scenario",
		"show",
		"My plan",
	])) as StoredStop
	expect(shown.scenario.household?.anchors).toContainEqual(
		expect.objectContaining({ path: "milestones.stop-work.criteria.age.on", age }),
	)
	const on = shown.scenario.document?.milestones?.find((milestone) => milestone.id === "stop-work")
		?.criteria?.[0]?.on
	if (on === undefined) throw new Error("the stop-work Milestone states no date")
	await expect(page.locator("[data-life-timeline]")).toContainText(
		`Stop at ${age} · ${formatMonth(on)}`,
	)
	await expect(page.getByRole("link", { name: "Open my Dashboard" })).toBeVisible()
	await shoot("life.png")
	expect(await page.evaluate(focusPointProblems), "Your life").toEqual([])
	await expectNoSideScroll(page)

	await page.getByRole("link", { name: "Open my Dashboard" }).click()
	await expect(page).toHaveURL(server.url)
	await page.waitForTimeout(500)
	await expect(page).toHaveURL(server.url)
}
