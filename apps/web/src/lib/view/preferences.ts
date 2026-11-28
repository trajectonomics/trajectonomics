/**
 * Whether the Hide amounts switch is on (#927). It is off: the top bar's eye is gone, and a value stored earlier is
 * ignored, so nobody is left with masked amounts and no way back. The masking components and `parseHideAmounts` stay
 * for the share feature (#926); turn the switch back on by setting this to `true`.
 */
export const HIDE_AMOUNTS_ENABLED = false

/** The localStorage key of the theme: "light" or "dark". Absent means follow the system. */
export const THEME_KEY = "traj.theme"

/** The localStorage key of hide-amounts: "1" when on, "0" when off. */
export const HIDE_KEY = "traj.hideAmounts"

/** The localStorage key of the traj commands under Details: "1" when on, "0" when off; anything else is off. */
export const COMMANDS_KEY = "traj.showCommands"

/** The localStorage key of the month a Reporting year starts in: "1" to "12"; anything else is January. */
export const YEAR_START_KEY = "traj.yearStart"

/** The two Themes. Each is a `data-theme` value on `<html>`. */
export type Theme = "light" | "dark"

/** A stored theme, or null for anything that is not one. */
export function parseTheme(raw: string | null): Theme | null {
	return raw === "light" || raw === "dark" ? raw : null
}

/** The Theme in effect: the stored one, or the system's preference when nothing valid is stored. */
export function resolveTheme(stored: string | null, prefersDark: boolean): Theme {
	return parseTheme(stored) ?? (prefersDark ? "dark" : "light")
}

/** Whether amounts are hidden: only a stored "1" hides them. */
export function parseHideAmounts(raw: string | null): boolean {
	return raw === "1"
}

/** The stored form of hide-amounts. */
export function serializeHideAmounts(hidden: boolean): string {
	return hidden ? "1" : "0"
}

/** Whether the traj commands are shown: only a stored "1" shows them. */
export function parseShowCommands(raw: string | null): boolean {
	return raw === "1"
}

/** The stored form of the traj commands switch. */
export function serializeShowCommands(on: boolean): string {
	return on ? "1" : "0"
}

/** The month a Reporting year starts in: only the strings "1" to "12" name one. */
export function parseYearStart(raw: string | null): number {
	if (raw === null || !/^(?:[1-9]|1[0-2])$/.test(raw)) return 1
	return Number(raw)
}

/** The stored form of a Reporting year's start month. */
export function serializeYearStart(month: number): string {
	return String(month)
}
