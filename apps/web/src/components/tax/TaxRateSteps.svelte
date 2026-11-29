<script lang="ts">
import type { RateSteps } from "../../lib/view/tax/rate-steps"
import { cx } from "../ui/cx"
import Money from "../ui/Money.svelte"

interface Props {
	steps: RateSteps
}

let { steps }: Props = $props()

const TRANSFORM = {
	start: "translateX(0)",
	middle: "translateX(-50%)",
	end: "translateX(-100%)",
} as const
</script>

<!-- Each bracket is a step at its rate, shaded to the income inside it; the dashed line is the schedule's top rate. -->
<div data-tax-rate-steps class="w-full">
	<div class="relative pt-4">
		<div data-rate-plot class="relative h-24 border-b sm:h-32 border-foreground/40">
			<div class="absolute inset-x-0 top-0 border-t border-dashed border-muted-foreground/50"></div>
			<span
				data-rate-label
				class="absolute left-0 top-0 text-[11px] leading-none text-muted-foreground"
				>Top rate {steps.topRate}</span
			>
			{#each steps.steps as step (step.key)}
				<div
					data-rate-step
					class="absolute bottom-0 border-r border-background bg-muted print:bg-foreground/10"
					style:left={`${step.x}%`}
					style:width={`${step.width}%`}
					style:height={`max(3px, ${step.height}%)`}
				>
					<div
						class={cx(
							"absolute inset-y-0 left-0 print:bg-foreground/40",
							step.marginal ? "bg-chart-1" : "bg-chart-1/40",
						)}
						style:width={`${step.fill * 100}%`}
					></div>
				</div>
				{#if step.label}
					<span
						data-rate-label
						class={cx(
							"absolute whitespace-nowrap text-[11px] leading-none",
							step.marginal ? "font-semibold text-foreground" : "text-muted-foreground",
						)}
						style:left={`${step.x + step.width / 2}%`}
						style:bottom={`calc(${step.height}% + 2px)`}
						style:transform={TRANSFORM[step.align]}
						>{step.rate}</span
					>
				{/if}
			{/each}
			<div class="absolute inset-y-0 w-px bg-foreground" style:left={`${steps.marker}%`}></div>
		</div>
		<div class="relative h-4 text-[11px] leading-none">
			{#each steps.edges as edge (edge.key)}
				<span
					data-rate-edge
					class={cx(
						"absolute whitespace-nowrap tabular-nums",
						edge.marker ? "font-semibold text-foreground" : "text-muted-foreground",
					)}
					style:left={`${edge.x}%`}
					style:transform={TRANSFORM[edge.align]}><Money amount={edge.amount} compact /></span
				>
			{/each}
		</div>
	</div>
</div>
