/**
 * The OpenJot screenshots the Site's page shows, and how to reach each in the Demo: the walkthrough's
 * three bands and the budget band, the two new feature-card bands, and six whole screens for the
 * gallery. `scripts/openjot-shots.ts` captures them; the sizes each file ships at are recorded in
 * `src/lib/site/openjot-shots.ts`.
 */
export const LABELS = {
	th: {
		summary: "สรุป",
		budget: "งบประมาณ",
		info: "ข้อมูล",
		wallet: "กระเป๋าเงิน",
		byTag: "ตามป้ายกำกับ",
		compare: "เปรียบเทียบ",
		addRecord: "เพิ่มรายการ",
		entertainment: "บันเทิง",
		bankSlips: "สแกนสลิปและธนาคาร",
	},
	en: {
		summary: "Summary",
		budget: "Budget",
		info: "Info",
		wallet: "Wallet",
		byTag: "By Tag",
		compare: "Compare",
		addRecord: "Add Record",
		entertainment: "Entertainment",
		bankSlips: "Bank Slips & Auto-Scan",
	},
} as const
export type ShotLanguage = keyof typeof LABELS
type Button = keyof (typeof LABELS)["en"]
type N = number
/**
 * One move inside the Demo before the shot: tap a button by its label (exact unless the label is
 * only part of the button's name, as on a record row), tap a home quick action by its
 * `data-quick-action`, or scroll the page by that many CSS pixels.
 */
export type Step =
	| { readonly button: Button; readonly exact?: boolean }
	| { readonly quick: string }
	| { readonly wheel: N }
export interface View {
	readonly screen: string
	readonly steps: readonly Step[]
	readonly x0: N
	readonly y0: N
	readonly y1: N
	readonly y0th: N | undefined
	readonly y1th: N | undefined
}
function band(s: string, steps: readonly Step[], x: N, a: N, z: N, p?: N, q?: N): View {
	return Object.freeze({ screen: s, steps, x0: x, y0: a, y1: z, y0th: p, y1th: q })
}

/** A whole screen: the 915 CSS px viewport at scale 2, for the gallery's phone frames. */
function full(s: string, steps: readonly Step[]): View {
	return band(s, steps, 0, 0, 1830)
}
export const VIEWS: readonly View[] = Object.freeze([
	band("scan", [{ button: "info" }], 0, 315, 1404, 285, 1364),
	band("records", [], 18, 1040, 1505),
	band("summary", [{ button: "summary" }], 0, 575, 1548),
	band("budget", [{ button: "budget" }], 0, 450, 1208),
	band("bankslips", [{ button: "info" }, { button: "bankSlips", exact: false }], 0, 200, 930),
	band("applock", [{ button: "info" }, { wheel: 900 }], 0, 80, 830, 170, 860),
	full("wallet", [{ button: "wallet" }]),
	full("debts", [{ quick: "debts" }]),
	full("bytag", [{ button: "summary" }, { button: "byTag", exact: false }]),
	full("compare", [{ button: "summary" }, { button: "compare", exact: false }]),
	full("addrecord", [{ button: "addRecord", exact: false }]),
	full("record", [{ button: "entertainment", exact: false }]),
])
