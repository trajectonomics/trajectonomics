import { ONE_PLAN_MVP } from "./mvp"
import { MONEY_GROUP } from "./nav-money"
import { OPTIMIZE_GROUP } from "./nav-optimize"
import type { NavGroup, Route } from "./routes"

/** The Settings group, shared by the full and the short navigation. */
const SETTINGS_GROUP: NavGroup = {
	heading: "Settings",
	collapsible: true,
	defaultOpen: false,
	routes: [
		{
			path: "/settings/tax/",
			label: "Tax profile",
			page: "TaxSettingsPage",
			icon: "sliders-horizontal",
			needsDocument: true,
		},
		{
			path: "/settings/assumptions/",
			label: "Assumptions",
			page: "AssumptionsPage",
			icon: "sliders-horizontal",
			needsDocument: true,
		},
		{
			path: "/settings/display/",
			label: "Display",
			page: "DisplaySettingsPage",
			icon: "sliders-horizontal",
		},
	],
}

/**
 * The navigation in order: the pages that belong to no group first (Overview, Record today, Net worth, Cash flow,
 * Chance of success and Tax), then the Plan group, the Optimize group, and the Records and Settings groups. The
 * pages that are opened from another page but are not listed here are still routable; `CHILD_PAGES` in
 * `routes.ts` marks the entry they belong to.
 */
export const FULL_NAV_GROUPS: readonly NavGroup[] = [
	{
		heading: null,
		routes: [
			{ path: "/", label: "Overview", page: "OverviewPage", icon: "house" },
			{ path: "/check-in/", label: "Record today", page: "CheckInPage", icon: "calendar" },
			{ path: "/net-worth/", label: "Net worth", page: "NetWorthPage", icon: "wallet" },
		],
	},
	MONEY_GROUP,
	{
		heading: "Plan",
		collapsible: true,
		defaultOpen: true,
		routes: [
			{ path: "/projection/", label: "Plan", page: "ProjectionPage", icon: "chart-line" },
			{
				path: "/milestones/",
				label: "Life dates",
				page: "MilestonesPage",
				icon: "milestone",
				needsMilestones: true,
			},
			{ path: "/compare/", label: "Compare plans", page: "ComparePage", icon: "git-compare" },
			{ path: "/reports/", label: "Reports", page: "ReportsPage", icon: "file-text" },
		],
	},
	OPTIMIZE_GROUP,
	{
		heading: "Records",
		collapsible: true,
		defaultOpen: false,
		routes: [
			{ path: "/ledger/", label: "Ledger", page: "LedgerPage", icon: "book-open" },
			{ path: "/health/", label: "Health", page: "HealthPage", icon: "activity" },
		],
	},
	SETTINGS_GROUP,
]

/** One route of the full navigation, reused by the short list instead of copying its fields. */
function shared(path: string): Route {
	const route = FULL_NAV_GROUPS.flatMap((group) => group.routes).find((one) => one.path === path)
	if (route === undefined) throw new Error(`No navigation route at ${path}`)
	return route
}

/** The seven pages a new person sees, then the collapsed Settings group (web ADR 0051). */
export const MVP_NAV_GROUPS: readonly NavGroup[] = [
	{
		heading: null,
		routes: [
			shared("/"),
			shared("/check-in/"),
			shared("/net-worth/"),
			shared("/projection/"),
			shared("/milestones/"),
			shared("/cash-flow/"),
			shared("/tax/"),
		],
	},
	SETTINGS_GROUP,
]

// One-plan MVP: hidden while ONE_PLAN_MVP is on (web ADR 0051).
export const NAV_GROUPS: readonly NavGroup[] = ONE_PLAN_MVP ? MVP_NAV_GROUPS : FULL_NAV_GROUPS
