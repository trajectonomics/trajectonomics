import { expect, test } from "@playwright/test"
import { openDemo, SCREENSHOTS, THEMES } from "./demo"
import { measureOverflow } from "./fit"
import { PHONE_PX, WIDE_PX } from "./shell"

// Check in is the page a person opens on returning: today's picture first, and the plan only after it.

for (const [size, width] of [
	["a phone", PHONE_PX],
	["a desktop", WIDE_PX],
] as const) {
	for (const theme of THEMES) {
		test(`/check-in/ at ${width.width}px in the ${theme} theme: today's picture fits ${size}`, async ({
			page,
		}) => {
			await page.setViewportSize(width)
			await openDemo(page, "/check-in/", { theme })

			await expect(page).toHaveTitle("Check in · Trajectonomics")
			await expect(page.getByRole("heading", { level: 1, name: "Check in" })).toBeVisible()
			await expect(page.getByText("Where you stand as of 31 Oct 2026")).toBeVisible()
			await expect(page.locator("[data-focus-visual]")).toBeVisible()
			const line = page.locator("[data-check-in-line]")
			await expect(line).toBeVisible()
			const paths = await line
				.locator("path")
				.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("d") ?? ""))
			expect(paths, "the area, solid and dashed paths").toHaveLength(3)
			expect(paths.every((d) => d.startsWith("M"))).toBe(true)
			await expect(line.locator("path[stroke-dasharray]")).toHaveCount(1)
			await expect(line.getByText("Plan, Oct 2027")).toBeVisible()
			await expect(page.locator("[data-focus-heading]")).toContainText(
				"Net worth 1,214,900.00 THB as of 31 Oct 2026.",
			)
			if (theme === "light")
				await page
					.locator("[data-focus-section]")
					.screenshot({ path: `${SCREENSHOTS}/check-in-line/${width.width}.png` })
			await expect(
				page.getByRole("heading", { level: 2, name: "Where each account stands" }),
			).toBeVisible()
			await expect(page.getByRole("link", { name: "Now check your plan →" })).toBeVisible()

			const fit = await measureOverflow(page, true)
			expect(fit.scrollWidth, `${size}'s scroll width`).toBeLessThanOrEqual(fit.innerWidth)
			expect(fit.tables, `${size}'s tables`).toEqual([])
		})
	}
}

test("Check in sits second in the navigation, right after Overview", async ({ page }) => {
	await page.setViewportSize(WIDE_PX)
	await openDemo(page, "/check-in/", { theme: "light" })
	const nav = page.getByRole("navigation", { name: "Pages" })
	const links = await nav
		.getByRole("link")
		.evaluateAll((nodes) => nodes.map((node) => (node.textContent ?? "").trim()))
	expect(links.slice(0, 3)).toEqual(["Overview", "Check in", "Net worth"])
	await expect(nav.getByRole("link", { name: "Check in", exact: true })).toHaveAttribute(
		"aria-current",
		"page",
	)
})
