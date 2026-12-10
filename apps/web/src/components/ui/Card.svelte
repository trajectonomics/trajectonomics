<script lang="ts">
import type { Snippet } from "svelte"
import { preferences } from "../../client/preferences.svelte.js"
import { formatMonth } from "../../lib/format"
import { pageIcon } from "../../lib/view/page-icon"
import type { IconName } from "../../lib/view/routes"
import { cx } from "./cx"
import Icon from "./Icon.svelte"
import Provenance from "./Provenance.svelte"
import SiteLink from "./SiteLink.svelte"

interface Props {
	title: string
	/** The page this card summarises. The card's heading links to it, with the query string kept. */
	href?: string | undefined
	/** The title's icon. Without one, a card with an `href` draws the page's own icon. */
	icon?: IconName | undefined
	/** The argv of the Read the card's figures come from. Shown in the footer. */
	argv?: readonly string[] | undefined
	/** Raw provenance beside the command, such as the tax rules an id names. */
	details?: Snippet | undefined
	/** The heading's level: a page's section heading is h2, and a card inside a section is h3. */
	level?: 2 | 3
	/** A summary card draws no fill, so the focus point above it stays the loudest thing on the page. */
	quiet?: boolean
	/** Classes for the card itself, such as the grid span of a wide card. */
	className?: string | undefined
	/** A viewing month, `YYYY-MM`, written under the title and added to the link; empty at the As-of month. */
	at?: string | undefined
	children: Snippet
}

let {
	title,
	href,
	icon,
	argv,
	details,
	level = 2,
	quiet = false,
	className,
	at = "",
	children,
}: Props = $props()
const heading = $derived(level === 3 ? "h3" : "h2")
const shown = $derived(icon ?? (href === undefined ? null : pageIcon(href)))
/** The card's page opens on the same month the card shows. */
const linked = $derived(
	href === undefined || at === "" ? href : `${href}${href.includes("?") ? "&" : "?"}at=${at}`,
)
</script>

<section
	data-card={title}
	class={cx(
		"relative flex min-w-0 flex-col rounded-lg border border-border p-4 shadow-sm sm:p-5",
		quiet ? "bg-transparent" : "bg-card",
		className,
	)}
>
	<header class="flex items-baseline justify-between gap-3">
		<svelte:element this={heading} class="flex min-w-0 items-center gap-1.5 text-base font-semibold">
			{#if shown !== null}<Icon name={shown} class="size-4 text-accent" />{/if}
			{#if linked}
				<SiteLink
					href={linked}
					class="after:absolute after:inset-0 after:rounded-lg after:content-[''] focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
					>{title}</SiteLink
				>
			{:else}
				{title}
			{/if}
		</svelte:element>
	</header>
	{#if at}
		<p data-card-at class="mt-1 text-xs text-muted-foreground">at {formatMonth(at)}</p>
	{/if}
	<div
		class="mt-4 flex-1 [&_[role=alert]]:relative [&_[role=alert]]:z-10 [&_[title]]:relative [&_[title]]:z-10 [&_pre]:relative [&_pre]:z-10"
	>
		{@render children()}
	</div>
	<!-- `details` is passed only when it would render. With the commands off and none, the footer goes too. -->
	{#if argv && (preferences.showCommands || details)}
		<footer class="relative mt-4 border-t border-border pt-3">
			<Provenance name={title} commands={[argv]} {details} />
		</footer>
	{/if}
</section>
