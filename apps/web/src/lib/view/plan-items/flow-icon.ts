/**
 * The icon of a Flow's card, from the one field the CLI states for its kind: an expense's category, or an
 * income's earned share. A Flow the CLI states neither for draws none, so the page never guesses a kind.
 */

/** An icon a Flow's card may draw, besides the navigation's own. */
export type FlowIconName =
	| "briefcase"
	| "car"
	| "circle"
	| "graduation-cap"
	| "house"
	| "key"
	| "utensils"

/** The category words the Expenses page knows, each with its icon; any other stated category draws a circle. */
const CATEGORY_ICONS: Readonly<Record<string, FlowIconName>> = {
	housing: "house",
	home: "house",
	rent: "house",
	mortgage: "house",
	food: "utensils",
	groceries: "utensils",
	dining: "utensils",
	education: "graduation-cap",
	school: "graduation-cap",
	transport: "car",
	car: "car",
	travel: "car",
}

/** The fields the CLI states that decide a Flow's icon. */
export interface FlowIconFields {
	/** An expense's free-text category; the CLI states none on another kind. */
	readonly category?: string | undefined
	/** Whether an income is earned; the CLI states it on every income. */
	readonly earned?: boolean | undefined
}

/**
 * The icon of a Flow's card: an expense's category word (housing a house, food utensils, any other word a
 * circle), or an income's earned share (a briefcase for earned, a key for passive). Null when the CLI states
 * neither field, so no icon claims a kind the plan does not state.
 */
export function flowIconOf(kind: "income" | "expense", flow: FlowIconFields): FlowIconName | null {
	if (kind === "expense") {
		const category = flow.category?.trim().toLowerCase()
		if (category === undefined || category === "") return null
		return CATEGORY_ICONS[category] ?? "circle"
	}
	if (flow.earned === undefined) return null
	return flow.earned ? "briefcase" : "key"
}
