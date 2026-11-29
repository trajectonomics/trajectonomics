<script lang="ts">
import type { Snippet } from "svelte"
import type { IconName } from "../../lib/view/routes"
import Icon from "../ui/Icon.svelte"

interface Props {
	/** The section's id, which names it for a screen reader and anchors a link to it. */
	id: string
	title: string
	/** The heading's icon, from the navigation's set. The heading's word names the section, so the icon adds no tone. */
	icon?: IconName | undefined
	/** One short sentence on what the section shows. The rest of its words sit under About the ledger. */
	intro?: string
	children: Snippet
}

let { id, title, icon, intro, children }: Props = $props()
</script>

<!-- A titled section of a page: a heading, its short intro, and the body of its Reads. -->
<section aria-labelledby={id} class="space-y-4">
	<header>
		<h2 {id} class="flex items-center gap-1.5 text-lg font-semibold tracking-tight">
			{#if icon !== undefined}<Icon name={icon} class="size-4 text-accent" />{/if}
			{title}
		</h2>
		{#if intro}
			<p class="mt-1 max-w-prose text-sm text-muted-foreground">{intro}</p>
		{/if}
	</header>
	{@render children()}
</section>
