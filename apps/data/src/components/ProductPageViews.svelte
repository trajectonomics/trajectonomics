<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import type { ProductMetricPayload } from "../core/product-payload"
import { asOfLabel, metricFigure, metricLabel } from "../lib/product"
import {
	VIEWS_CHART_HEIGHT,
	VIEWS_CHART_WIDTH,
	viewBarTitle,
	viewDate,
	viewShortDate,
	viewsChart,
	viewsLabel,
	viewsLatestLabel,
	viewsSummary,
} from "../lib/product-views"
import { VIEWS_LABEL, VIEWS_TIP } from "../lib/product-words"
import InfoTip from "./InfoTip.svelte"
import ProductIcon from "./ProductIcon.svelte"

let { data }: { data: ProductMetricPayload | null } = $props()

const summary = $derived(viewsSummary(data?.daily ?? []))
const chart = $derived(
	summary === null
		? { bars: [], peak: null }
		: viewsChart(summary.window, VIEWS_CHART_WIDTH, VIEWS_CHART_HEIGHT),
)
const figure = $derived(metricFigure("site_page_views", summary?.total ?? null))
const asOf = $derived(asOfLabel(data?.latest?.fetchedAt ?? null))
const firstDay = $derived(summary?.window[0]?.day ?? null)
const lastDay = $derived(summary?.latest.day ?? null)
const chartLabel = $derived(
	firstDay === null || lastDay === null
		? "Website page views per day"
		: `Website page views per day, ${viewDate(firstDay)} to ${viewDate(lastDay)}`,
)
const peakBar = $derived(chart.peak === null ? undefined : chart.bars[chart.peak.index])
const peakPlace = $derived.by(() => {
	if (chart.peak === null || peakBar === undefined || chart.bars.length === 0) return null
	const bottom = `${100 - (peakBar.y / VIEWS_CHART_HEIGHT) * 100}%`
	if (chart.peak.index === 0) return { align: "start", left: null, bottom }
	if (chart.peak.index === chart.bars.length - 1) return { align: "end", left: null, bottom }
	const left = `${((chart.peak.index + 0.5) / chart.bars.length) * 100}%`
	return { align: "middle", left, bottom }
})
</script>

<article class="metric-tile metric-tile-wide" data-metric="site_page_views">
	{#if summary === null}
		<p class="metric-empty">{figure}</p>
	{:else}
		<p class="metric-figure">{figure}</p>
	{/if}

	<div class="metric-label-row">
		<h2 class="metric-label">
			<ProductIcon name="eye" />
			<span>{summary === null ? metricLabel("site_page_views") : viewsLabel(summary)}</span>
		</h2>
		<InfoTip label={VIEWS_LABEL}><p>{VIEWS_TIP}</p></InfoTip>
	</div>

	{#if summary === null}
		<div class="views-placeholder" aria-hidden="true"></div>
	{:else}
		<p class="views-latest">{viewsLatestLabel(summary)}</p>
		<figure class="views-figure">
			<div class="views-chart-wrap">
				{#if peakPlace !== null && chart.peak !== null}
					<span
						class="views-peak"
						class:views-peak-start={peakPlace.align === "start"}
						class:views-peak-end={peakPlace.align === "end"}
						class:views-peak-middle={peakPlace.align === "middle"}
						style={`bottom: ${peakPlace.bottom};${peakPlace.left === null ? "" : ` left: ${peakPlace.left};`}`}
					>
						{metricFigure("site_page_views", chart.peak.value)}
					</span>
				{/if}
				<svg
					class="views-chart"
					viewBox={`0 0 ${VIEWS_CHART_WIDTH} ${VIEWS_CHART_HEIGHT}`}
					preserveAspectRatio="none"
					role="img"
					aria-label={chartLabel}
				>
					{#each chart.bars as bar (bar.day)}
						<rect
							class="views-bar"
							class:views-bar-zero={bar.zero}
							x={bar.x}
							y={bar.y}
							width={bar.width}
							height={bar.height}
						>
							<title>{viewBarTitle(bar)}</title>
						</rect>
					{/each}
				</svg>
			</div>
			<div class="views-dates" aria-hidden="true">
				<span>{firstDay === null ? "" : viewShortDate(firstDay)}</span>
				<span>{lastDay === null ? "" : viewShortDate(lastDay)}</span>
			</div>
		</figure>
	{/if}

	{#if asOf !== null}<p class="metric-as-of">{asOf}</p>{/if}
</article>
