<script lang="ts">
import type { RateStep } from "../../lib/view/tax/rate-steps"
import Money from "../ui/Money.svelte"

interface Props {
	steps: readonly RateStep[]
	currency: string
}

let { steps, currency }: Props = $props()
const reached = $derived(steps.filter((step) => step.reached))
</script>

<!-- The exact figures the chart only shades, for a reader who wants them and for a screen reader. -->
<details class="text-sm">
	<summary
		class="w-fit cursor-pointer text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
		>Taxed at each rate</summary
	>
	<div class="relative max-w-full overflow-x-auto">
		<table class="mt-2 w-full text-left text-xs">
			<thead>
				<tr>
					<th scope="col" class="pr-3 font-medium">Rate</th>
					<th scope="col" class="pr-3 font-medium">Taxed</th>
					<th scope="col" class="font-medium">Tax</th>
				</tr>
			</thead>
			<tbody>
				{#each reached as step (step.key)}
					<tr>
						<th scope="row" class="pr-3 font-medium">{step.rate}</th>
						<td class="pr-3"><Money amount={step.income} {currency} /></td>
						<td><Money amount={step.tax} {currency} /></td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</details>
