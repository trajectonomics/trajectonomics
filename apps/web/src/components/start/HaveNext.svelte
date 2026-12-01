<script lang="ts">
import { START_WORDS as W } from "../../lib/view/start/words"
import { PRIMARY } from "../guided/styles"
import SiteLink from "../ui/SiteLink.svelte"

interface Props {
	/** Whether this page may write at all. */
	editable: boolean
	/** Whether a write is in flight, which disables Next. */
	busy: boolean
	/** Why Next is off, shown above it; null while it works. */
	blocked: string | null
	/** The Next button's words: the Tax step only with an income. */
	nextLabel: string
	/** The path Skip opens without writing. */
	skipHref: string
}

let { editable, busy, blocked, nextLabel, skipHref }: Props = $props()
</script>

{#if blocked !== null}
	<p id="have-next-blocked" class="text-sm">{blocked}</p>
{/if}
<div class="flex flex-wrap items-center gap-x-6 gap-y-3">
	{#if editable}
		<button
			type="submit"
			class={PRIMARY}
			disabled={busy || blocked !== null}
			aria-describedby={blocked === null ? undefined : "have-next-blocked"}
		>
			{busy ? W.saving : nextLabel}
		</button>
	{/if}
	<SiteLink href={skipHref} class="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
		>{W.skip}</SiteLink
	>
</div>
