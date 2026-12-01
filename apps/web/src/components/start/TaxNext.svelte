<script lang="ts">
import { START_STEP_WORDS } from "../../lib/view/start/steps"
import { START_WORDS as W } from "../../lib/view/start/words"
import { PRIMARY } from "../guided/styles"
import SiteLink from "../ui/SiteLink.svelte"

interface Props {
	/** Whether this page may write at all. */
	editable: boolean
	/** Whether a write is in flight, which disables Next. */
	busy: boolean
	/** The path Skip opens without writing; null while the plan already states a tax. */
	skipHref: string | null
}

let { editable, busy, skipHref }: Props = $props()
</script>

<div class="flex flex-wrap items-center gap-x-6 gap-y-3">
	{#if editable}
		<button type="submit" class={PRIMARY} disabled={busy}>
			{busy ? W.saving : START_STEP_WORDS.tax.nextLabel}
		</button>
	{/if}
	{#if skipHref !== null}
		<SiteLink
			href={skipHref}
			class="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			>{W.skip}</SiteLink
		>
	{/if}
</div>
