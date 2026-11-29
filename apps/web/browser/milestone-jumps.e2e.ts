import { expect, test } from "@playwright/test"
import { openDemo, THEMES } from "./demo"
import { fits, serveChanged } from "./milestone-jumps"

// The reached Milestones that jump the viewing date (web ADR 0037). The Demo states two reached Milestones and
// one never reached; the checks that change those rows serve a modified snapshot, as marker-labels.e2e.ts does.

for (const theme of THEMES) {
	for (const width of [360, 1280]) {
		test(`the Milestones menu picks a reached month at ${width}px in ${theme}`, async ({
			page,
		}) => {
			await page.setViewportSize({ width, height: 800 })
			await openDemo(page, "/cash-flow/", { theme })
			const button = page.getByRole("button", { name: "Milestones" })
			await expect(button).toHaveCount(1)
			await button.click()
			const menu = page.getByRole("menu", { name: "Milestones" })
			await expect(menu.getByRole("menuitem", { name: "Car paid off, Jan 2031" })).toBeVisible()
			await expect(menu.getByRole("menuitem", { name: "10M net worth, Mar 2039" })).toBeVisible()
			await expect(menu.locator('[role="menuitem"][aria-disabled="true"]')).toHaveCount(1)
			await fits(page)
			await page.keyboard.press("ArrowDown")
			await page.keyboard.press("Enter")
			await expect(page).toHaveURL(/[?&]at=2039-03/)
			await expect(button).toBeFocused()
			// ArrowUp on the closed button opens on the last item, even though it is the unreached one.
			await page.keyboard.press("ArrowUp")
			await expect(menu.getByRole("menuitem").last()).toBeFocused()
			await page.keyboard.press("Escape")
			await expect(button).toBeFocused()
			// After ArrowUp and Escape, Enter still opens on the month on screen, never the last item.
			await page.keyboard.press("Enter")
			await expect(menu.getByRole("menuitem", { name: "10M net worth, Mar 2039" })).toBeFocused()
			await page.keyboard.press("Escape")
			await fits(page)
		})
	}
}

test("a chip sets the month, and the slider speaks the Milestone's name", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/", { theme: "light" })
	await page.getByRole("button", { name: "Car paid off, Jan 2031" }).click()
	await expect(page).toHaveURL(/[?&]at=2031-01/)
	await expect(page.getByRole("slider", { name: "Viewing date" })).toHaveAttribute(
		"aria-valuetext",
		/, Car paid off$/,
	)
})

test("a press beside a Milestone dot snaps to its month", async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/", { theme: "light" })
	const dot = page.locator('[data-milestone-dot="2031-01"]')
	await expect(dot).toHaveCount(1)
	const dotBox = await dot.boundingBox()
	const slider = page.getByRole("slider", { name: "Viewing date" })
	const box = await slider.boundingBox()
	if (dotBox === null || box === null) throw new Error("the dot and slider have boxes")
	await page.mouse.move(dotBox.x + dotBox.width / 2 + 4, box.y + box.height / 2)
	await page.mouse.down()
	await page.mouse.up()
	await expect(page).toHaveURL(/[?&]at=2031-01/)
})

test("two Milestones in one month share a dot and a spoken name", async ({ page }) => {
	await serveChanged(page, (snapshot) => {
		const rows =
			snapshot.reads.projections.base.data.tables.find((t) => t.name === "milestones")?.rows ?? []
		Object.assign(rows.find((row) => row.id === "net-worth-ten-million") ?? {}, {
			date: "2031-01-30",
		})
	})
	await page.setViewportSize({ width: 1280, height: 800 })
	await openDemo(page, "/?at=2031-01", { theme: "light" })
	await expect(page.getByText("Something went wrong")).toHaveCount(0)
	await expect(page.locator('[data-milestone-dot="2031-01"]')).toHaveCount(1)
	await expect(page.getByRole("slider", { name: "Viewing date" })).toHaveAttribute(
		"aria-valuetext",
		/, Car paid off, 10M net worth$/,
	)
})

// Exactly 62 characters: long enough that putting it on the visible rule would scroll a 360px phone.
const LONG_LABEL = "A milestone name far too long for a phone to show in one line."

test("a 62-character Milestone name does not scroll a phone sideways", async ({ page }) => {
	expect(LONG_LABEL).toHaveLength(62)
	await serveChanged(page, (snapshot) => {
		const first = snapshot.reads.documents.base.data.scenario.document.milestones.find(
			(milestone) => milestone.id === "car-paid-off",
		)
		if (first === undefined) throw new Error("the Demo has a car Milestone")
		first.displayLabel = LONG_LABEL
	})
	await page.setViewportSize({ width: 360, height: 800 })
	await openDemo(page, "/?at=2031-01", { theme: "light" })
	await expect(page.getByRole("button", { name: `${LONG_LABEL}, Jan 2031` })).toBeVisible()
	await fits(page)
})
