import { usePathname } from "fumadocs-core/framework"
import Link from "fumadocs-core/link"
import type { FooterProps } from "fumadocs-ui/layouts/notebook/page/slots/footer"
import { useFooterItems } from "fumadocs-ui/utils/use-footer-items"
import { Icon } from "./Icon"

type Items = NonNullable<FooterProps["items"]>
type Page = NonNullable<Items["previous"]>

/** Fumadocs' previous/next page footer with the brand's chevrons. */
function FooterItem({ item, index }: { readonly item: Page; readonly index: number }) {
	return (
		<Link
			href={item.url}
			className="flex flex-col gap-2 rounded-lg border p-4 text-sm transition-colors hover:bg-fd-accent/80 hover:text-fd-accent-foreground @max-lg:col-span-full"
		>
			<div
				className={`inline-flex items-center gap-1.5 font-medium${index === 1 ? " flex-row-reverse" : ""}`}
			>
				<Icon
					name={index === 0 ? "chevron-left" : "chevron-right"}
					className="-mx-1 size-4 shrink-0 rtl:rotate-180"
				/>
				<p>{item.name}</p>
			</div>
			<p className="text-fd-muted-foreground truncate">
				{item.description ?? (index === 0 ? "Previous Page" : "Next Page")}
			</p>
		</Link>
	)
}

/** The page footer slot: the same two cards, only their chevrons come from the brand. */
export function BrandFooter({ items, children, className, ...props }: FooterProps) {
	const list = useFooterItems()
	const pathname = usePathname()
	const found: Items =
		items ??
		(() => {
			const at = list.findIndex(
				(item) => pathname === item.url || pathname.startsWith(`${item.url}/`),
			)
			const result: Items = {}
			if (at === -1) return result
			const previous = list[at - 1]
			const next = list[at + 1]
			if (previous !== undefined) result.previous = previous
			if (next !== undefined) result.next = next
			return result
		})()
	const { previous, next } = found
	return (
		<>
			<div
				className={`@container grid gap-4 ${previous && next ? "grid-cols-2" : "grid-cols-1"} ${className ?? ""}`}
				{...props}
			>
				{previous === undefined ? null : <FooterItem item={previous} index={0} />}
				{next === undefined ? null : <FooterItem item={next} index={1} />}
			</div>
			{children}
		</>
	)
}
