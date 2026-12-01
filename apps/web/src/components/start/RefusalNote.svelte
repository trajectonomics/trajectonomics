<script lang="ts">
import type { RefusalWords } from "../../lib/view/start/refusal"
import { HINT, PROBLEM } from "../guided/styles"

interface Props {
	/** The id a field's `aria-describedby` names, when the note sits under a field. */
	id?: string
	/** The refusal to say: its message, then the CLI's hint when it offers one. */
	refusal: RefusalWords
}

let { id, refusal }: Props = $props()
</script>

<div {id} role="alert" class="space-y-1">
	<p data-cli={refusal.fromCli ? "" : undefined} class={PROBLEM}>{refusal.message}</p>
	{#if refusal.hint !== null}
		<p data-cli={refusal.fromCli ? "" : undefined} class={HINT}>{refusal.hint}</p>
	{/if}
</div>
