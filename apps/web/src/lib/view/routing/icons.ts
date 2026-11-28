import type { IconName } from "../routes"

/** The four sections of the Routing page, by the id their heading carries. */
export type RoutingSection = "surplus" | "contribute" | "withdraw" | "moves"

/** The icon each section's heading draws, from the navigation's own set. */
const SECTION_ICONS: Readonly<Record<RoutingSection, IconName>> = {
	surplus: "trending-up",
	contribute: "wallet",
	withdraw: "trending-down",
	moves: "git-compare",
}

/** The icon a Routing section's heading draws. The heading's words say the rest, so the icon adds no tone. */
export function routingSectionIcon(section: RoutingSection): IconName {
	return SECTION_ICONS[section]
}
