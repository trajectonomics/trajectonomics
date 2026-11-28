import type { IconName } from "./routes"
import { navPath, routeAt } from "./routes"

/**
 * The icon of the page at a path, or null for a page the navigation does not list: a child page takes its
 * parent's icon, so "One future" draws the Chance of success page's target.
 */
export function pageIcon(path: string): IconName | null {
	return routeAt(navPath(path))?.icon ?? null
}
