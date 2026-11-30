import { buttonVariants } from "fumadocs-ui/components/ui/button"
import { useCopyButton } from "fumadocs-ui/utils/use-copy-button"
import type { ComponentPropsWithoutRef, FC } from "react"
import { createElement } from "react"
import { Icon } from "./Icon"

type Level = "h1" | "h2" | "h3" | "h4" | "h5" | "h6"
type HeadingProps = ComponentPropsWithoutRef<"h2">

/**
 * Fumadocs' heading anchor, redrawn with the brand's `arrow-up-right` and `check` glyphs: the set
 * has no chain-link, so the nearest control glyph carries the "copy this anchor" action.
 */
function Heading({ as, ...props }: HeadingProps & { readonly as: Level }) {
	const [checked, onCopy] = useCopyButton(() => {
		if (props.id === undefined) return
		const url = new URL(window.location.href)
		url.hash = props.id
		return navigator.clipboard.writeText(url.href)
	})
	if (props.id === undefined) return createElement(as, props)
	return createElement(
		as,
		{
			...props,
			className: `group/heading flex scroll-m-28 flex-row items-center gap-1 ${props.className ?? ""}`,
		},
		<a data-card="" href={`#${props.id}`}>
			{props.children}
		</a>,
		<button
			type="button"
			aria-live="polite"
			className={`${buttonVariants({ variant: "ghost", size: "icon-xs" })} not-prose shrink-0 text-fd-muted-foreground opacity-0 transition-opacity group-hover/heading:opacity-100 focus-visible:opacity-100`}
			onClick={onCopy}
		>
			<Icon name={checked ? "check" : "arrow-up-right"} />
			<span className="sr-only">{checked ? "Copied anchor link" : "Copy anchor link"}</span>
		</button>,
	)
}

/** One MDX heading component per level, each with the brand's anchor glyph. */
export function brandHeading(as: Level): FC<HeadingProps> {
	return (props) => <Heading as={as} {...props} />
}
