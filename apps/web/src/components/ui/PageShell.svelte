<script lang="ts">
import type { Snippet } from "svelte"
import { currentPathname } from "../../client/location.svelte.js"
import { currentSnapshot } from "../../client/snapshot.svelte.js"
import type { Snapshot } from "../../lib/contract"
import { navPath, routeAt, routePath } from "../../lib/view/routes"
import PageFrame from "./PageFrame.svelte"
import SiteLink from "./SiteLink.svelte"

interface Props {
	/** The page's heading, such as "Net worth". */
	title: string
	/** Renders the page from the ready Snapshot. */
	children: Snippet<[Snapshot]>
	/** Decoration placed beside the heading, such as the Overview's mascot. */
	leading?: Snippet | undefined
	/** A control placed at the heading's right, such as a link the page offers besides its body. */
	actions?: Snippet | undefined
	/** The viewing date's picker, which needs the ready figures to know its range. */
	viewing?: Snippet<[Snapshot]> | undefined
}

let { title, children, leading, actions, viewing }: Props = $props()
const pathname = $derived(currentPathname())
/** The parent navigation entry a child page stands under, or null on a top-level page. */
const parent = $derived.by(() => {
	const own = routePath(pathname)
	const nav = navPath(own)
	return nav === own ? null : nav
})
const parentLabel = $derived(parent === null ? null : (routeAt(parent)?.label ?? null))
</script>

{#if parent !== null && parentLabel !== null}
	<nav aria-label="Breadcrumb" class="mb-4 text-sm text-muted-foreground">
		<ol class="flex flex-wrap items-center gap-2">
			<li>
				<SiteLink
					href={parent}
					class="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
					>{parentLabel}</SiteLink
				>
			</li>
			<li aria-hidden="true">&gt;</li>
			<li aria-current="page" class="font-medium text-foreground">{title}</li>
		</ol>
	</nav>
{/if}
<PageFrame
	{title}
	{leading}
	state={currentSnapshot()}
	pathname={pathname}
	{children}
	{actions}
	{viewing}
/>
