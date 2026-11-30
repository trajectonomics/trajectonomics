import { describe, expect, test } from "bun:test"
import { defaultName, TILES, type Tile, tileOf } from "./tiles"

const EXPECTED: readonly Tile[] = [
	{
		id: "bank",
		label: "Bank account",
		type: "asset",
		defaultName: "Bank account",
		icon: "landmark",
		side: "have",
	},
	{ id: "cash", label: "Cash", type: "asset", defaultName: "Cash", icon: "wallet", side: "have" },
	{
		id: "funds",
		label: "Funds & shares (RMF, SSF, PVD)",
		type: "asset",
		defaultName: "Funds",
		icon: "chart-line",
		side: "have",
	},
	{
		id: "property",
		label: "Home or car",
		type: "asset",
		defaultName: "Home",
		icon: "house",
		side: "have",
	},
	{
		id: "other",
		label: "Something else",
		type: "asset",
		defaultName: "",
		icon: "file-text",
		side: "have",
	},
	{
		id: "card",
		label: "Credit card",
		type: "liability",
		defaultName: "Credit card",
		icon: "receipt",
		side: "owe",
	},
	{
		id: "loan",
		label: "Loan or mortgage",
		type: "liability",
		defaultName: "Loan",
		icon: "trending-down",
		side: "owe",
	},
]

describe("the start tiles", () => {
	test("map the seven kinds to their label, type, default name, icon and side", () => {
		expect(TILES).toEqual(EXPECTED)
	})

	test("are found by id", () => {
		for (const tile of EXPECTED) expect(tileOf(tile.id)).toEqual(tile)
	})

	test("keep a default name the ledger does not hold", () => {
		expect(defaultName("bank", [])).toBe("Bank account")
		expect(defaultName("other", [])).toBe("")
	})

	test("clear a default name an open account already holds", () => {
		expect(defaultName("bank", [{ name: "Bank account", archived: false }])).toBe("")
	})

	test("clear a default name a closed account holds", () => {
		expect(defaultName("card", [{ name: "Credit card", archived: true }])).toBe("")
	})

	test("keep a default name beside accounts of other names", () => {
		expect(defaultName("cash", [{ name: "Bank account", archived: false }])).toBe("Cash")
	})
})
