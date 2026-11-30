import {
	SidebarCollapseTrigger as FumaCollapseTrigger,
	SidebarProvider as FumaProvider,
	Sidebar as FumaSidebar,
	SidebarTrigger as FumaTrigger,
	useSidebar as fumaUseSidebar,
} from "fumadocs-ui/layouts/notebook/slots/sidebar"
import type { ComponentProps } from "react"
import { Icon } from "./Icon"

/**
 * The notebook sidebar's two header controls. Fumadocs keeps the click behaviour, aria names and
 * placement; the slots replace the glyph Fumadocs passes as their child with the brand's `menu`.
 * The button's `[&_svg]:size-4.5` is the one sizing rule, so the icon adds no class of its own.
 */
export function BrandSidebarTrigger(props: ComponentProps<"button">) {
	return (
		<FumaTrigger {...props}>
			<Icon name="menu" />
		</FumaTrigger>
	)
}

export function BrandSidebarCollapseTrigger(props: ComponentProps<"button">) {
	return (
		<FumaCollapseTrigger {...props}>
			<Icon name="menu" />
		</FumaCollapseTrigger>
	)
}

/** The complete sidebar slot: only its two header glyphs change. */
export const sidebarSlots = {
	provider: FumaProvider,
	root: FumaSidebar,
	trigger: BrandSidebarTrigger,
	collapseTrigger: BrandSidebarCollapseTrigger,
	useSidebar: fumaUseSidebar,
}
