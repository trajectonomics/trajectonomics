<script lang="ts">
import type { Snippet } from "svelte"
import type { MascotPose } from "../../lib/view/mascot"
import Mascot from "./Mascot.svelte"

interface Props {
	/** A short heading, such as "No transactions in this period". */
	title: string
	/** A pose drawn above the title, such as "open" for an empty list. */
	mascot?: MascotPose | undefined
	children?: Snippet
}

let { title, mascot, children }: Props = $props()
</script>

<section class="rounded-lg border border-dashed border-border p-6">
	{#if mascot !== undefined}<div class="mb-3"><Mascot pose={mascot} size="md" /></div>{/if}
	<h2 class="text-base font-semibold">{title}</h2>
	{#if children}
		<div class="mt-2 text-sm text-muted-foreground">{@render children()}</div>
	{/if}
</section>
