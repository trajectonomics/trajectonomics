<script lang="ts">
import InfoTip from "../ui/InfoTip.svelte"

interface Props {
	/** The projection's own notes about the figures on this page. */
	notes: readonly string[]
}

let { notes }: Props = $props()
</script>

<!-- The CLI's notes are here when wanted, but never crowd the tax year in view. -->
{#if notes.length > 0}
	<InfoTip label="About these tax figures">
		<ul class="list-disc space-y-1 pl-5 text-muted-foreground">
			{#each notes as note, index (index)}
				<li data-cli>{note}</li>
			{/each}
		</ul>
	</InfoTip>
{/if}
