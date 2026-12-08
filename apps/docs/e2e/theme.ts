import type { Page } from "@playwright/test"
import { expect } from "./fixtures"

/** The storage key and value next-themes reads before the first script of a page runs. */
const STORAGE_KEY = "theme"
const STORED_DARK = "dark"

/** Fumadocs' theme switch marks its control with this attribute; no page may render one. */
const THEME_TOGGLE = "[data-theme-toggle]"

/** What a reader's browser ends up with: the attribute the CSS keys on, the class Fumadocs keys on, and the rendering mode. */
export interface ThemeState {
	readonly theme: string | null
	readonly hasDarkClass: boolean
	readonly colorScheme: string
}

/** Seed a stored `dark` preference before any of the page's own scripts run, to prove the forced Theme ignores it. */
export async function seedStoredDarkTheme(page: Page): Promise<void> {
	await page.addInitScript(
		(seed: { key: string; value: string }) => {
			window.localStorage.setItem(seed.key, seed.value)
		},
		{ key: STORAGE_KEY, value: STORED_DARK },
	)
}

/** The Theme state the open page has reached. */
export async function themeState(page: Page): Promise<ThemeState> {
	return page.evaluate(() => {
		const root = document.documentElement
		return {
			theme: root.getAttribute("data-theme"),
			hasDarkClass: root.classList.contains("dark"),
			colorScheme: getComputedStyle(root).colorScheme,
		}
	})
}

/** Assert the open page renders the one Theme the Docs Portal ships, light, and offers no control that switches it. */
export async function expectLightTheme(page: Page): Promise<void> {
	const state = await themeState(page)
	expect(state.theme, "the Theme on <html>").toBe("light")
	expect(state.hasDarkClass, "the dark class on <html>").toBe(false)
	expect(state.colorScheme, "the rendering mode").toBe("light")
	await expect(page.locator(THEME_TOGGLE)).toHaveCount(0)
	await expect(page.getByRole("button", { name: /toggle theme/i })).toHaveCount(0)
}
