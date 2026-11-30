import { twMerge } from "cn"
import { buttonVariants } from "fumadocs-ui/components/ui/button"
import { useCopyButton } from "fumadocs-ui/utils/use-copy-button"
import type { ComponentPropsWithoutRef, FC } from "react"
import { createElement } from "react"
import { Icon } from "./Icon"

type Level = "h1" | "h2" | "h3" | "h4" | "h5" | "h6"
type HeadingProps = ComponentPropsWithoutRef<"h2">

/**
 * Fumadocs' heading anchor, redrawn with the brand's `hash` and `check` glyphs: `hash` reads as a
 * permalink, not as an external link, and `check` confirms the anchor was copied.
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
			className={twMerge(
				buttonVariants({ variant: "ghost", size: "icon-xs" }),
				"not-prose shrink-0 text-fd-muted-foreground opacity-0 transition-opacity group-hover/heading:opacity-100 focus-visible:opacity-100",
			)}
			onClick={onCopy}
		>
			<Icon name={checked ? "check" : "hash"} />
			<span className="sr-only">{checked ? "Copied anchor link" : "Copy anchor link"}</span>
		</button>,
	)
}

/** One MDX heading component per level, each with the brand's anchor glyph. */
export function brandHeading(as: Level): FC<HeadingProps> {
	return (props) => <Heading as={as} {...props} />
}
