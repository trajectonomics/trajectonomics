import { twMerge } from "cn"
import { buttonVariants } from "fumadocs-ui/components/ui/button"
import { useSearchContext } from "fumadocs-ui/contexts/search"
import type {
	FullSearchTriggerProps,
	SearchTriggerProps,
} from "fumadocs-ui/layouts/shared/slots/search-trigger"
import { Icon } from "./Icon"

/**
 * Fumadocs' search slots, redrawn with the brand's `search` glyph. The buttons keep their data
 * attributes, names, sizes and hotkeys; only the library's own magnifier is replaced.
 */
export function BrandSearchTrigger({
	hideIfDisabled,
	className,
	size = "icon-sm",
	color,
	variant = color ?? "ghost",
	...props
}: SearchTriggerProps) {
	const { setOpenSearch, enabled } = useSearchContext()
	if (hideIfDisabled === true && !enabled) return null
	return (
		<button
			{...props}
			type="button"
			data-search=""
			aria-label="Open Search"
			className={twMerge(buttonVariants({ size, variant }), className)}
			onClick={() => setOpenSearch(true)}
		>
			<Icon name="search" />
		</button>
	)
}

/** The wide trigger: the same field, with the brand glyph before its word and shortcut keys. */
export function BrandFullSearchTrigger({
	hideIfDisabled,
	className,
	...props
}: FullSearchTriggerProps) {
	const { enabled, hotKey, setOpenSearch } = useSearchContext()
	if (hideIfDisabled === true && !enabled) return null
	return (
		<button
			{...props}
			type="button"
			data-search-full=""
			className={twMerge(
				"inline-flex items-center gap-2 rounded-lg border bg-fd-secondary/50 p-1.5 ps-2 text-sm text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
				className,
			)}
			onClick={() => setOpenSearch(true)}
		>
			<Icon name="search" className="size-4" />
			Search
			<div className="ms-auto inline-flex gap-0.5">
				{hotKey.map((key, at) => (
					<kbd key={at} className="rounded-md border bg-fd-background px-1.5">
						{key.display}
					</kbd>
				))}
			</div>
		</button>
	)
}
