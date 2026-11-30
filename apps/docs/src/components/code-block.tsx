import { twMerge } from "cn"
import { CodeBlock, Pre } from "fumadocs-ui/components/codeblock"
import { buttonVariants } from "fumadocs-ui/components/ui/button"
import { useCopyButton } from "fumadocs-ui/utils/use-copy-button"
import type { ComponentProps } from "react"
import { useRef } from "react"
import { Icon } from "./Icon"

/**
 * Fumadocs' code block with its copy control redrawn. `Actions` is the supported slot around the
 * control, so the library's own copy/check is switched off and this one supplies the brand's.
 */
export function SlabCodeBlock(props: ComponentProps<typeof CodeBlock>) {
	const figure = useRef<HTMLElement>(null)
	const [checked, onClick] = useCopyButton(() => {
		const pre = figure.current?.getElementsByTagName("pre").item(0)
		if (pre === null || pre === undefined) return
		const clone = pre.cloneNode(true) as HTMLElement
		clone.querySelectorAll(".nd-copy-ignore").forEach((node) => {
			node.replaceWith("\n")
		})
		return navigator.clipboard.writeText(clone.textContent ?? "")
	})
	return (
		<CodeBlock
			{...props}
			ref={figure}
			allowCopy={false}
			Actions={({ className, children }) => (
				<div className={`empty:hidden ${className ?? ""}`}>
					{children}
					<button
						type="button"
						data-checked={checked ? "" : undefined}
						aria-live="polite"
						className={twMerge(
							buttonVariants({
								className: "hover:text-fd-accent-foreground data-checked:text-fd-accent-foreground",
								size: "icon-xs",
							}),
						)}
						onClick={onClick}
					>
						<Icon name={checked ? "check" : "copy"} />
						<span className="sr-only">{checked ? "Copied text" : "Copy text"}</span>
					</button>
				</div>
			)}
		>
			<Pre>{props.children}</Pre>
		</CodeBlock>
	)
}
