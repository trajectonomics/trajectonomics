<script lang="ts">
import type { RefusalWords } from "../../lib/view/start/refusal"
import { HINT } from "../guided/styles"
import FormAlert from "../ui/FormAlert.svelte"

interface Props {
	/** A refusal that names no field of the form. */
	refusal: RefusalWords
}

let { refusal }: Props = $props()
</script>

<FormAlert message={refusal.message} fromCli={refusal.fromCli} />
{#if refusal.hint !== null}
	<p data-cli={refusal.fromCli ? "" : undefined} class={HINT}>{refusal.hint}</p>
{/if}
