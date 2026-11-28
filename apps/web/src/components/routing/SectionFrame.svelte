<script lang="ts">
import type { Snippet } from "svelte"
import type { IconName } from "../../lib/view/routes"
import Icon from "../ui/Icon.svelte"

interface Props {
	id: string
	title: string
	/** The heading's icon, from the navigation's set. The heading's word names the section, so the icon adds no tone. */
	icon: IconName
	/** One sentence on what the section means. */
	intro: string
	/** The rows and their controls. */
	children: Snippet
	/** What the section did over the plan. */
	figure: Snippet
}

let { id, title, icon, intro, children, figure }: Props = $props()
</script>

<!-- One section: its rows on the left, and beside them what it did over the plan; they stack on a phone. -->
<section aria-labelledby={id} class="grid gap-6 border-b border-border pb-8 lg:grid-cols-2">
	<div class="min-w-0 space-y-3">
		<h2 {id} class="flex items-center gap-1.5 text-base font-semibold">
			<Icon name={icon} class="size-4 shrink-0 text-accent" />
			{title}
		</h2>
		<details class="text-sm text-muted-foreground">
			<summary class="cursor-pointer hover:text-foreground">How this list works</summary>
			<p>{intro}</p>
		</details>
		{@render children()}
	</div>
	<div class="min-w-0 space-y-2">
		<h3 class="text-sm font-medium">What it did over the plan</h3>
		{@render figure()}
	</div>
</section>
