import AxeBuilder from "@axe-core/playwright"
import { expect, type Page, test } from "@playwright/test"
import { answerConsent, signUp } from "./people"

/** The WCAG tags every page's axe check runs, as `accessibility.e2e.ts` runs them. */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] as const

/** Other people's account ids, as the relay would list them as members (ADR 0008 §7). */
const OTHER = "k7q2m9x4t1r8v5n3b6c0d2f1g8h4j6s2"
const THIRD = "w3e9r7t5y1u8i4o2p6a0s9d3f7g1h5j8"

/** Space ids are 16 bytes of lowercase hex, as sync-core writes them. */
const OWNED = "a1".repeat(16)
const DELETED = "b2".repeat(16)
const SHARED = "c3".repeat(16)

/** The relay's answer for a person who owns one space, is in a deleted one and shares a third. */
function answerFor(me: string) {
	return {
		available: true,
		accountId: me,
		spaces: [
			{
				spaceId: OWNED,
				role: "owner",
				deleted: false,
				readable: true,
				members: [
					{ accountId: me, role: "owner" },
					{ accountId: OTHER, role: "writer" },
				],
			},
			{ spaceId: DELETED, role: "reader", deleted: true, readable: false, members: [] },
			{
				spaceId: SHARED,
				role: "writer",
				deleted: false,
				readable: true,
				members: [
					{ accountId: OTHER, role: "admin" },
					{ accountId: THIRD, role: "emergency" },
					{ accountId: me, role: "writer" },
				],
			},
		],
	}
}

/** Serves the Sync answer the page reads, in place of the relay, which a local Worker does not bind. */
async function serveSync(page: Page, answer: unknown): Promise<void> {
	await page.route("**/api/auth/account/sync", (route) => route.fulfill({ json: answer }))
}

for (const width of [360, 1280] as const) {
	test.describe(`the Sync panel with spaces, at ${width} px`, () => {
		test.use({ viewport: { width, height: 900 } })

		test("lists each space with its members and roles, and does not scroll sideways", async ({
			page,
		}) => {
			const user = await signUp(page)
			await answerConsent(page)
			await serveSync(page, answerFor(user.id))
			await page.goto("/account/")
			const panel = page.locator("#sync")
			const spaces = panel.locator(".sync-space")
			await expect(spaces).toHaveCount(3)

			// The first row: a short id with the full id in its title, the person's role, and a You tag.
			await expect(spaces.nth(0).locator(`[title="${OWNED}"]`)).toHaveText("a1a1a1a1…")
			await expect(spaces.nth(0)).toContainText("Your role: Owner")
			await expect(spaces.nth(0).locator(".sync-member").nth(0)).toContainText("You")

			// A deleted space says so, and says its members are not available.
			await expect(spaces.nth(1)).toContainText("Deleted")
			await expect(spaces.nth(1)).toContainText(
				"Members aren't available for this space right now.",
			)
			await expect(spaces.nth(1).locator(".sync-member")).toHaveCount(0)

			// The third row names every member's role, and no full account id is written out as text.
			await expect(spaces.nth(2).locator(".sync-member")).toHaveCount(3)
			await expect(spaces.nth(2)).toContainText("Emergency contact")
			await expect(panel).not.toContainText(OTHER)
			await expect(panel).not.toContainText(THIRD)

			const { scrollWidth, innerWidth } = await page.evaluate(() => ({
				scrollWidth: document.documentElement.scrollWidth,
				innerWidth: window.innerWidth,
			}))
			expect({ scrollWidth, innerWidth, fits: scrollWidth <= innerWidth }).toEqual({
				scrollWidth: expect.any(Number),
				innerWidth,
				fits: true,
			})
			await panel.screenshot({ path: `e2e/screenshots/sync-panel-${width}.png` })
		})

		test("passes axe with the list on the page", async ({ page }) => {
			const user = await signUp(page)
			await answerConsent(page)
			await serveSync(page, answerFor(user.id))
			await page.goto("/account/")
			await expect(page.locator("#sync .sync-space")).toHaveCount(3)
			const results = await new AxeBuilder({ page })
				.options({
					runOnly: { type: "tag", values: [...TAGS] },
					rules: { "target-size": { enabled: true } },
				})
				.analyze()
			const violations = results.violations.map(
				(violation) => `${violation.id} (${violation.impact}): ${violation.help}`,
			)
			expect(violations, "the account page with the Sync list passes every axe rule").toEqual([])
		})
	})
}
