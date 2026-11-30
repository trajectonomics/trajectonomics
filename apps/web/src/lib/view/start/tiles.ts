import type { IconName } from "../routes"
import type { TakenName } from "./form"

/** The kinds of account a person can start with. */
export type TileId = "bank" | "cash" | "funds" | "property" | "other" | "card" | "loan"

/** One button of the Have and Owe groups: the account it makes and the icon it draws. */
export interface Tile {
	readonly id: TileId
	readonly side: "have" | "owe"
	readonly type: "asset" | "liability"
	readonly label: string
	readonly defaultName: string
	readonly icon: IconName
}

/** Every tile, the Have group first in the order the screen draws it. */
export const TILES: readonly Tile[] = [
	{
		id: "bank",
		side: "have",
		type: "asset",
		label: "Bank account",
		defaultName: "Bank account",
		icon: "landmark",
	},
	{ id: "cash", side: "have", type: "asset", label: "Cash", defaultName: "Cash", icon: "wallet" },
	{
		id: "funds",
		side: "have",
		type: "asset",
		label: "Funds & shares (RMF, SSF, PVD)",
		defaultName: "Funds",
		icon: "chart-line",
	},
	{
		id: "property",
		side: "have",
		type: "asset",
		label: "Home or car",
		defaultName: "Home",
		icon: "house",
	},
	{
		id: "other",
		side: "have",
		type: "asset",
		label: "Something else",
		defaultName: "",
		icon: "file-text",
	},
	{
		id: "card",
		side: "owe",
		type: "liability",
		label: "Credit card",
		defaultName: "Credit card",
		icon: "receipt",
	},
	{
		id: "loan",
		side: "owe",
		type: "liability",
		label: "Loan or mortgage",
		defaultName: "Loan",
		icon: "trending-down",
	},
]

/** The tile of an id. */
export function tileOf(id: TileId): Tile {
	const tile = TILES.find((one) => one.id === id)
	if (tile === undefined) throw new Error(`no start tile ${id}`)
	return tile
}

/** The name a tile starts the field with, or "" when the ledger already holds that name (open or closed). */
export function defaultName(id: TileId, names: readonly TakenName[]): string {
	const name = tileOf(id).defaultName
	return name === "" || names.some((taken) => taken.name === name) ? "" : name
}
