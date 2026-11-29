<script lang="ts">
import type { TaxBody } from "../../lib/view/tax"
import TaxCurrent from "./TaxCurrent.svelte"

type Levies = Extract<TaxBody, { kind: "levies" }>

interface Props {
	/** One Return's tax years as the body view model states them, or the plan's one body when it does not file separately. */
	body: Levies
	currency: string
}

let { body, currency }: Props = $props()
</script>

<!-- One Return: the tax year in view and how its tax was reached. Earlier years are on the Plan's Tax tab. -->
{#if body.current}<TaxCurrent year={body.current} {currency} />{/if}
