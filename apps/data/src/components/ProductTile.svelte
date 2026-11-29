<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import type { ProductMetricPayload } from "../core/product-payload"
import type { MetricId } from "../core/types"
import { asOfLabel, metricFigure, metricLabel, progressFraction } from "../lib/product"
import { PRODUCT_GOALS } from "../lib/product-goals"
import Sparkline from "./Sparkline.svelte"

let {
	metric,
	data,
	note = null,
}: {
	metric: MetricId
	data: ProductMetricPayload
	note?: string | null
} = $props()

const goal = $derived(PRODUCT_GOALS[metric])
const value = $derived(data.latest?.value ?? null)
const figure = $derived(metricFigure(metric, value))
const progress = $derived(value === null ? null : progressFraction(value, goal.target))
const asOf = $derived(asOfLabel(data.latest?.fetchedAt ?? null))
</script>

<article class="metric-tile">
	<p class="metric-figure">{figure}</p>
	<h2 class="metric-label">{metricLabel(metric)}</h2>
	{#if progress !== null && goal.label !== null}
		<div
			class="progress-track"
			role="progressbar"
			aria-label={goal.label}
			aria-valuemin={0}
			aria-valuemax={goal.target ?? 0}
			aria-valuenow={Math.min(value ?? 0, goal.target ?? 0)}
			aria-valuetext={`${figure} of ${goal.target}`}
		>
			<div class="progress-fill" style={`width: ${Math.round(progress * 100)}%`}></div>
		</div>
		<p class="goal-label">{goal.label}</p>
	{/if}
	<Sparkline values={data.daily} label={`${metricLabel(metric)}, last 90 days`} />
	{#if asOf !== null}<p class="metric-as-of">{asOf}</p>{/if}
	{#if note !== null}<p class="metric-note">{note}</p>{/if}
</article>
