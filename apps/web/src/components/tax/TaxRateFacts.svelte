<script lang="ts">
import type { RateSteps } from "../../lib/view/tax/rate-steps"
import Money from "../ui/Money.svelte"

interface Props {
	steps: RateSteps
}

let { steps }: Props = $props()
</script>

<!-- The rates the CLI stated for the year, stacked beside the chart on a wide screen. -->
<div data-tax-rate-facts class="flex shrink-0 flex-col gap-1 text-sm sm:gap-3">
	<p class="whitespace-nowrap">Your rate <span class="font-semibold tabular-nums">{steps.yourRate}</span></p>
	{#if steps.share !== null}
		<p><span class="font-semibold tabular-nums">{steps.share}</span> of income paid in tax</p>
	{/if}
	{#if steps.next !== null}
		<p class="whitespace-nowrap">
			<Money amount={steps.next.amount} compact /> more before <span
				class="font-semibold tabular-nums">{steps.next.rate}</span
			>
		</p>
	{/if}
</div>
