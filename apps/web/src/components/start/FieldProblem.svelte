<script lang="ts">
import type { RefusalWords } from "../../lib/view/start/refusal"
import { PROBLEM } from "../guided/styles"
import RefusalNote from "./RefusalNote.svelte"

interface Props {
	/** The id the field's `aria-describedby` names. */
	id: string
	/** What the client found wrong, shown when the refusal names no field. */
	problem: string | null
	/** The CLI's or the page's refusal of this field. */
	refusal: RefusalWords | null
}

let { id, problem, refusal }: Props = $props()
</script>

{#if refusal !== null}
	<RefusalNote {id} {refusal} />
{:else if problem !== null}
	<p {id} role="alert" class={PROBLEM}>{problem}</p>
{/if}
