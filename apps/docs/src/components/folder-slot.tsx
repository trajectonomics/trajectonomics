import { usePathname } from "fumadocs-core/framework"
import Link from "fumadocs-core/link"
import type { Folder, Item } from "fumadocs-core/page-tree"
import {
	SidebarFolder,
	SidebarFolderContent,
	useFolder,
	useFolderDepth,
	useSidebar,
} from "fumadocs-ui/components/sidebar/base"
import { CollapsibleTrigger } from "fumadocs-ui/components/ui/collapsible"
import type { MouseEvent, ReactNode } from "react"
import { Icon } from "./Icon"

/** The folder row's class list, kept from the notebook layout so nothing moves. */
const ITEM =
	"relative flex w-full flex-row items-center gap-2 rounded-lg p-2 text-start text-fd-muted-foreground wrap-anywhere [&_svg]:size-4 [&_svg]:shrink-0 transition-colors hover:bg-fd-accent/50 hover:text-fd-accent-foreground/80 data-[active=true]:bg-fd-primary/10 data-[active=true]:text-fd-primary"

/** A folder is active when its index page, or a page below it, is open. */
function activeOn(pathname: string, url: string): boolean {
	return pathname === url || pathname.startsWith(`${url}/`)
}

/** The brand chevron: Fumadocs finds it through `data-icon` to toggle the folder on a link click. */
function Chevron() {
	const { open } = useFolder()!
	return (
		<span data-icon="" className="ms-auto">
			<Icon
				name="chevron-down"
				className={`size-4 shrink-0 transition-transform${open ? "" : " -rotate-90 rtl:rotate-90"}`}
			/>
		</span>
	)
}

/** The folder trigger without an index page: the brand chevron replaces Fumadocs' own. */
function FolderTrigger({ item }: { readonly item: Folder }) {
	const { collapsible } = useFolder()!
	const depth = useFolderDepth()
	const style = { paddingInlineStart: `calc(${2 + 3 * (depth - 1)} * var(--spacing))` }
	if (collapsible === false)
		return (
			<div className={ITEM} style={style}>
				{item.icon}
				{item.name}
			</div>
		)
	return (
		<CollapsibleTrigger className={ITEM} style={style}>
			{item.icon}
			{item.name}
			<Chevron />
		</CollapsibleTrigger>
	)
}

/** The folder's index page, which also toggles the folder when its chevron is clicked. */
function FolderLink({ item, active }: { readonly item: Item; readonly active: boolean }) {
	const { open, setOpen, collapsible } = useFolder()!
	const depth = useFolderDepth()
	const { prefetch } = useSidebar()
	const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
		if (collapsible === false) return
		if (event.target instanceof Element && event.target.closest("[data-icon]") !== null) {
			event.preventDefault()
			setOpen(!open)
		} else setOpen(active ? !open : true)
	}
	return (
		<Link
			href={item.url}
			{...(item.external === undefined ? {} : { external: item.external })}
			{...(prefetch === undefined ? {} : { prefetch })}
			data-active={active}
			onClick={onClick}
			className={ITEM}
			style={{ paddingInlineStart: `calc(${2 + 3 * depth} * var(--spacing))` }}
		>
			{item.icon}
			{item.name}
			{collapsible === false ? null : <Chevron />}
		</Link>
	)
}

/**
 * The page-tree folder slot: Fumadocs' folder behaviour and content, with its folder chevrons
 * drawn from the brand instead of the library's own (packages/brand ADR 0007).
 */
export function BrandFolder({
	item,
	children,
}: {
	readonly item: Folder
	readonly children: ReactNode
}) {
	const pathname = usePathname()
	const active = item.index !== undefined && activeOn(pathname, item.index.url)
	return (
		<SidebarFolder
			{...(item.collapsible === undefined ? {} : { collapsible: item.collapsible })}
			active={active}
			{...(item.defaultOpen === undefined ? {} : { defaultOpen: item.defaultOpen })}
		>
			{item.index === undefined ? (
				<FolderTrigger item={item} />
			) : (
				<FolderLink item={item.index} active={active} />
			)}
			<SidebarFolderContent>{children}</SidebarFolderContent>
		</SidebarFolder>
	)
}
