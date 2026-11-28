<script lang="ts">
import type { Future } from "../../lib/view/chance/futures"
import StateIcon from "../ui/StateIcon.svelte"

interface Props {
	future: Future
}

/** How a future ended, in words: the month the money ran out, or that it lasted to the Horizon. */
let { future }: Props = $props()
</script>

{#if future.ranOut !== null}
	<span class="inline-flex items-center gap-1 font-medium text-warning"
		><StateIcon state={future.state} />Ran out in {future.ranOut}</span
	>
{:else}
	<span class="inline-flex items-center gap-1 text-success"
		><StateIcon state={future.state} />Lasted</span
	>
{/if}
