import type { MascotPose } from "./mascot"
import { navPath } from "./routes"

/** The header's pose, keyed by the page's own path; a child page's parent is looked up next. */
const PAGE_POSES: Readonly<Record<string, MascotPose>> = {
	"/check-in/": "sit",
	"/net-worth/": "chart",
	"/reports/": "chart",
	"/projection/": "think",
	"/chance/": "think",
	"/milestones/": "peek",
	"/compare/": "same",
	"/cash-flow/": "open",
	"/tax/": "tax",
	"/optimize/allowances/": "tax",
	"/settings/tax/": "tax",
	"/ledger/": "local",
	"/settings/assumptions/": "sit",
	"/settings/display/": "sit",
	"/estate/": "sit",
	"/plans/": "open",
	"/plans/new/": "open",
	"/start/accounts/": "open",
}

/** The small mascot for a page's header, or null for Home, Health and Welcome, which keep their own. */
export function pageMascot(path: string): MascotPose | null {
	if (path === "/" || path === "/health/" || path === "/start/") return null
	return PAGE_POSES[path] ?? PAGE_POSES[navPath(path)] ?? "peek"
}
