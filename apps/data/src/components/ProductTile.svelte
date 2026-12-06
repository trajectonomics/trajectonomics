<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import type { ProductMetricPayload } from "../core/product-payload"
import type { MetricId } from "../core/types"
import {
	asOfLabel,
	metricFigure,
	metricLabel,
	progressFraction,
	reportDayLabel,
} from "../lib/product"
import { PRODUCT_GOALS } from "../lib/product-goals"
import { METRIC_ICONS } from "../lib/product-icons"
import InfoTip from "./InfoTip.svelte"
import ProductIcon from "./ProductIcon.svelte"
import Sparkline from "./Sparkline.svelte"

let {
	metric,
	data,
	note = null,
	noteLabel = null,
}: {
	metric: MetricId
	data: ProductMetricPayload | null
	note?: string | null
	noteLabel?: string | null
} = $props()

const goal = $derived(PRODUCT_GOALS[metric])
const value = $derived(data?.latest?.value ?? null)
const figure = $derived(metricFigure(metric, value))
const progress = $derived(value === null ? null : progressFraction(value, goal.target))
const asOf = $derived(
	metric === "openjot_installs"
		? reportDayLabel(data?.latest?.day ?? null)
		: asOfLabel(data?.latest?.fetchedAt ?? null),
)
const segments = $derived(
	goal.target !== null && goal.target <= 20 ? Math.max(0, Math.floor(goal.target)) : null,
)
const filled = $derived(segments === null ? 0 : Math.min(value ?? 0, segments))
</script>

<article class="metric-tile" data-metric={metric}>
	{#if value === null}
		<p class="metric-empty">{figure}</p>
	{:else}
		<p class="metric-figure">{figure}</p>
	{/if}

	<div class="metric-label-row">
		<h2 class="metric-label">
			<ProductIcon name={METRIC_ICONS[metric]} />
			<span>{metricLabel(metric)}</span>
		</h2>
		{#if note !== null && noteLabel !== null}
			<InfoTip label={noteLabel}><p>{note}</p></InfoTip>
		{/if}
	</div>

	{#if progress !== null && goal.label !== null}
		<div
			class="progress"
			role="progressbar"
			aria-label={goal.label}
			aria-valuemin={0}
			aria-valuemax={goal.target ?? 0}
			aria-valuenow={Math.min(value ?? 0, goal.target ?? 0)}
			aria-valuetext={`${figure} of ${goal.target}`}
		>
			{#if segments !== null}
				<div class="progress-segments" aria-hidden="true">
					{#each Array(segments) as _, index (index)}
						<span class="progress-segment" class:filled={index < filled}></span>
					{/each}
				</div>
			{:else}
				<div class="progress-track" aria-hidden="true">
					<div class="progress-fill" style={`width: ${Math.round(progress * 100)}%`}></div>
				</div>
			{/if}
		</div>
		<p class="goal-label">{goal.label}</p>
	{/if}

	{#if value === null}
		<div class="sparkline-placeholder" aria-hidden="true"></div>
	{:else}
		<Sparkline values={data?.daily ?? []} label={`${metricLabel(metric)}, last 90 days`} />
	{/if}

	{#if asOf !== null}<p class="metric-as-of">{asOf}</p>{/if}
</article>
