import type { NavGroup } from "./routes"

/** The Optimize group: what the plan could do with its withdrawals and its estate. */
export const OPTIMIZE_GROUP: NavGroup = {
	heading: "Optimize",
	collapsible: true,
	defaultOpen: true,
	routes: [
		{
			path: "/optimize/withdrawals/",
			label: "Withdrawals",
			page: "WithdrawalsPage",
			icon: "wallet",
			needsDocument: true,
		},
		{
			path: "/estate/",
			label: "What heirs receive",
			page: "EstatePage",
			icon: "landmark",
			needsDocument: true,
		},
	],
}
