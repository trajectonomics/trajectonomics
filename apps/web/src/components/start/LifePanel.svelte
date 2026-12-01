<script lang="ts">
import type { Snippet } from "svelte"
import { STOP_WORDS } from "../../lib/view/start/stop-words"
import SiteLink from "../ui/SiteLink.svelte"

interface Props {
	/** The panel's title, such as "Work". */
	title: string
	/** The step its Change link opens. */
	changeHref: string
	/** The Change link's accessible name, which names the answer it changes. */
	changeLabel: string
	/** The step's picture, drawn in the panel's body. */
	children: Snippet
}

let { title, changeHref, changeLabel, children }: Props = $props()
</script>

<!-- One titled card of Your life: its step's picture, and the way back to change that answer. -->
<article class="rounded-lg border border-border bg-card">
	<div class="flex items-center justify-between gap-2 px-4 pt-4">
		<h2 class="text-sm font-semibold">{title}</h2>
		<SiteLink
			href={changeHref}
			aria-label={changeLabel}
			class="text-xs underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			>{STOP_WORDS.change}</SiteLink
		>
	</div>
	<div class="h-72 overflow-hidden lg:h-80">
		{@render children()}
	</div>
</article>
