import AxeBuilder from "@axe-core/playwright"
import { expect, type Page, test } from "@playwright/test"
import { answerConsent, signUp } from "./people"

/** The WCAG tags every page's axe check runs, as `accessibility.e2e.ts` runs them. */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] as const

/** One live issued token, as the MCP status read answers it (ADR 0013). */
const STATUS = {
	available: true,
	tokens: [
		{
			issuedAt: "2026-12-01T00:00:00.000Z",
			expiresAt: "2027-05-30T00:00:00.000Z",
			revokedAt: null,
			lastUsedAt: "2026-12-10T00:00:00.000Z",
			active: true,
		},
	],
	events: [{ kind: "issued", at: "2026-12-01T00:00:00.000Z" }],
}

/** Serves the MCP and Activity answers the panels read, in place of the bindings a local Worker does not hold. */
async function serveConsole(page: Page): Promise<void> {
	await page.route("**/api/auth/account/mcp", async (route) => {
		if (route.request().method() === "POST") {
			await route.fulfill({ json: { ...STATUS, token: "mcp_test-token-for-the-reveal" } })
		} else {
			await route.fulfill({ json: STATUS })
		}
	})
	await page.route("**/api/auth/account/activity", (route) =>
		route.fulfill({
			json: {
				events: [{ kind: "mcp-issued", at: "2026-12-01T00:00:00.000Z" }],
			},
		}),
	)
}

for (const width of [360, 1280] as const) {
	test.describe(`the account console, at ${width} px`, () => {
		test.use({ viewport: { width, height: 900 } })

		test("the sidebar reaches MCP and Activity, and issuing reveals the token once", async ({
			page,
		}) => {
			await signUp(page)
			await answerConsent(page)
			await serveConsole(page)
			await page.goto("/account/")

			// The sidebar names the sections, and MCP is one of them.
			const nav = page.locator(".console-nav")
			await expect(nav.getByRole("link", { name: "MCP" })).toHaveAttribute("href", "#mcp")
			await expect(nav.getByRole("link", { name: "Activity" })).toHaveAttribute("href", "#activity")

			// The live token reads as active, with its dates and last use.
			const panel = page.locator("#mcp")
			await expect(panel).toContainText("Active")
			await expect(panel).toContainText("Issued")
			await expect(panel).toContainText("Last used")

			// Issuing replaces the token and shows the fresh one exactly once.
			await panel.getByRole("button", { name: "Replace token" }).click()
			await expect(panel.locator(".mcp-token-value")).toHaveText("mcp_test-token-for-the-reveal")
			await expect(panel).toContainText("shown only once")

			// The Activity log carries the issuance event.
			const activity = page.locator("#activity")
			await expect(activity).toContainText("Issued an MCP token")

			const { scrollWidth, innerWidth } = await page.evaluate(() => ({
				scrollWidth: document.documentElement.scrollWidth,
				innerWidth: window.innerWidth,
			}))
			expect({ scrollWidth, innerWidth, fits: scrollWidth <= innerWidth }).toEqual({
				scrollWidth: expect.any(Number),
				innerWidth,
				fits: true,
			})
			await panel.screenshot({ path: `e2e/screenshots/console-mcp-${width}.png` })
			await activity.screenshot({ path: `e2e/screenshots/console-activity-${width}.png` })
		})

		test("passes axe with the console on the page", async ({ page }) => {
			await signUp(page)
			await answerConsent(page)
			await serveConsole(page)
			await page.goto("/account/")
			await expect(page.locator("#mcp")).toContainText("Active")
			const results = await new AxeBuilder({ page })
				.options({
					runOnly: { type: "tag", values: [...TAGS] },
					rules: { "target-size": { enabled: true } },
				})
				.analyze()
			const violations = results.violations.map(
				(violation) => `${violation.id} (${violation.impact}): ${violation.help}`,
			)
			expect(violations, "the account console passes every axe rule").toEqual([])
		})
	})
}
