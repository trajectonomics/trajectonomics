<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.

import { BAR_INSET, BAR_WIDTH, type BarMark, barGeometry, barMinWidth } from "../lib/bar-chart"
import { barLabelMetrics } from "../lib/bar-label-size"
import { ESTIMATE_NOTE, ROUGH_NOTE } from "../lib/bar-notes"
import {
	barAriaLabel,
	barFigureText,
	barKindWords,
	barMixLines,
	barMixWords,
	barName,
	barScaleWords,
	barTip,
	barValueText,
	unitHeading,
} from "../lib/bar-words"
import { modelName } from "../lib/model-name"
import { PEAK_COLUMNS } from "../lib/peak-words"
import type { PlanBar, PlanUnit } from "../lib/plan-bars"
import { planColour } from "../lib/plan-colour"
import { emptyBarsNote, LIMITS_VIEWS, type LimitsView } from "../lib/plan-model-bars"
import { PLAN_UNITS } from "../lib/plan-unit"
import { planTierName } from "../lib/plans"
import type { PeakWindowKey } from "../lib/types"
import EstimateNote from "./EstimateNote.svelte"
import PlanMark from "./PlanMark.svelte"

let {
	bars,
	view,
	selected,
	unit,
	missingPlans = [],
	unfiltered,
	mixBars,
	nothingTicked = false,
	onView,
	onWindow,
	onUnit,
}: {
	bars: PlanBar[]
	view: LimitsView
	selected: PeakWindowKey
	unit: PlanUnit
	missingPlans?: string[]
	/** How many bars this view has before the Plans, Tiers and Models filters hide any. */
	unfiltered: number
	/** Bars My real mix would draw under the same plan and model selection. */
	mixBars: number
	nothingTicked?: boolean
	onView: (view: LimitsView) => void
	onWindow: (key: PeakWindowKey) => void
	onUnit: (key: PlanUnit) => void
} = $props()

const base = $derived(barGeometry(bars))
/** What the chart says when it draws nothing: no estimate in this view, or nothing ticked. */
const empty = $derived(emptyBarsNote(view, { unfiltered, nothingTicked, missingPlans, mixBars }))
/** The plot's real width, not the bar count, decides how big its labels can be drawn. */
let plotWidth = $state(0)
const measuredWidth = $derived(
	plotWidth > 0 ? plotWidth : Math.max(BAR_WIDTH, barMinWidth(bars.length)),
)
/** One place decides every label's font, the plot's insets, and how far down a crowded label sits. */
const metrics = $derived(barLabelMetrics(bars, base?.yTicks ?? [], base?.width ?? 0, measuredWidth))
/** The plot grown for the axis gutter and a rough label's headroom: the bars move, not the labels. */
const chart = $derived(barGeometry(bars, { left: metrics.left, top: metrics.plotTop }))
const unitsPerPx = $derived(chart === null ? 1 : chart.width / measuredWidth)
const labelY = (mark: BarMark): number => Math.max(mark.valueY, metrics.top)
const label = $derived(barAriaLabel(bars, selected))
const chartId = $props.id()
const isEstimatedBar = (bar: PlanBar): boolean => bar.scaledFrom !== null
const estimatedPlans = $derived([...new Set(bars.filter(isEstimatedBar).map((bar) => bar.plan))])
const hasRough = $derived(bars.some((bar) => bar.rough))
const patternIds = $derived(
	new Map(estimatedPlans.map((plan, index) => [plan, `${chartId}-estimate-${index}`])),
)
let active = $state<string | null>(null)
const activeBar = $derived(bars.find((bar) => bar.key === active) ?? null)

/** The checkered fill an estimated bar draws, or none for a measured one. */
function estimateStyle(plan: string): string | undefined {
	const id = patternIds.get(plan)
	return id === undefined ? undefined : `--estimate-fill: url(#${id})`
}

function pointerLeft(event: PointerEvent) {
	const plot = event.currentTarget
	const focused = document.activeElement
	if (plot instanceof HTMLElement && focused instanceof Node && plot.contains(focused)) return
	active = null
}

function focusLeft(event: FocusEvent) {
	const plot = event.currentTarget
	const next = event.relatedTarget
	if (plot instanceof HTMLElement && next instanceof Node && plot.contains(next)) return
	active = null
}

function chooseKey(event: KeyboardEvent, key: string) {
	if (event.key !== "Enter" && event.key !== " ") return
	event.preventDefault()
	active = key
}
</script>

<div class="plan-bars">
	<div class="bars-controls">
		<div class="window-tabs" role="group" aria-label="View">
			{#each LIMITS_VIEWS as choice (choice.view)}
				<button
					class="window-tab"
					type="button"
					aria-pressed={view === choice.view}
					onclick={() => onView(choice.view)}
				>
					{choice.label}
				</button>
			{/each}
		</div>
		<div class="window-tabs" role="group" aria-label="Window">
			{#each PEAK_COLUMNS as column (column.key)}
				<button
					class="window-tab"
					type="button"
					aria-pressed={selected === column.key}
					onclick={() => onWindow(column.key)}
				>
					{column.label}
				</button>
			{/each}
		</div>
		<div class="window-tabs" role="group" aria-label="Unit">
			{#each PLAN_UNITS as choice (choice.unit)}
				<button
					class="window-tab"
					type="button"
					aria-pressed={unit === choice.unit}
					onclick={() => onUnit(choice.unit)}
				>
					{choice.label}
				</button>
			{/each}
		</div>
	</div>

	{#if chart !== null}
		<figure
			class="bars-figure"
			class:is-choosing={active !== null}
			style={`--chart-min: ${barMinWidth(chart.bars.length)}px; --label-inset-left: ${(chart.left / chart.width) * 100}%; --label-inset-right: ${(BAR_INSET.right / chart.width) * 100}%; --bars-axis-size: ${metrics.axis * unitsPerPx}px; --bars-value-size: ${metrics.value * unitsPerPx}px; --bars-meta-size: ${metrics.meta * unitsPerPx}px`}
			onpointerleave={pointerLeft}
			onfocusout={focusLeft}
		>
			<div class="bars-banner">
				<p class="bars-banner-copy">
					{#if view === "model"}
						<strong class="bars-banner-title">Single-model limit</strong>
						<span class="bars-banner-sub">If you use only one model on this plan</span>
					{:else}
						<strong class="bars-banner-title">My real mixed usage</strong>
						<span class="bars-banner-sub">Actual model mix from my daily coding</span>
					{/if}
				</p>
				<span class="bars-banner-badge">My real usage · not a benchmark</span>
			</div>
			{#if activeBar !== null}
				<p class="chart-readout">{barTip(activeBar)}</p>
			{/if}
			<div class="bars-scroll">
			<div class="bars-plot" bind:clientWidth={plotWidth}>
			<svg
				class="bars-svg"
				viewBox={`0 0 ${chart.width} ${chart.height}`}
				role="group"
				aria-label={label}
			>
				<defs>
					<pattern
						id="plan-bar-hatch"
						width="7"
						height="7"
						patternUnits="userSpaceOnUse"
						patternTransform="rotate(45)"
					>
						<rect width="7" height="7" fill="var(--ds-color-secondary)"></rect>
						<line
							x1="0"
							y1="0"
							x2="0"
							y2="7"
							stroke="var(--ds-color-muted-foreground)"
							stroke-width="2"
						></line>
					</pattern>
					{#each estimatedPlans as plan, index (plan)}
						<pattern
							id={`${chartId}-estimate-${index}`}
							width="8"
							height="8"
							patternUnits="userSpaceOnUse"
							style={`--plan-ink: ${planColour(plan)}`}
						>
							<rect class="estimate-checker" width="4" height="4"></rect>
							<rect class="estimate-checker" x="4" y="4" width="4" height="4"></rect>
							<rect class="estimate-checker-soft" x="4" width="4" height="4"></rect>
							<rect class="estimate-checker-soft" y="4" width="4" height="4"></rect>
						</pattern>
					{/each}
				</defs>
				{#each chart.yTicks as tick}
					<line
						class="bars-grid"
						x1={chart.left}
						x2={chart.width - BAR_INSET.right}
						y1={tick.y}
						y2={tick.y}
					></line>
					<text
						class="bars-axis"
						x={chart.left - metrics.gap}
						y={tick.y}
						text-anchor="end"
						dominant-baseline="middle"
					>
						{tick.label}
					</text>
				{/each}
				{#each chart.bars as mark (mark.bar.key)}
					{@const labelX = mark.center}
					<g
						class="bars-series"
						class:bars-series-on={active === null || active === mark.bar.key}
						style={`--plan-ink: ${planColour(mark.bar.plan)}`}
						role="button"
						tabindex="0"
						aria-label={barTip(mark.bar)}
						onpointerenter={() => (active = mark.bar.key)}
						onfocus={() => (active = mark.bar.key)}
						onkeydown={(event) => chooseKey(event, mark.bar.key)}
					>
					{#if mark.bar.kind === "estimate" && mark.lowY !== null}
						<g class="bars-whisker">
							<line
								x1={mark.center}
								x2={mark.center}
								y1={mark.openHigh ? mark.openY : (mark.highY ?? mark.y)}
								y2={mark.lowY}
							></line>
							{#if mark.highY !== null}
								<line
									x1={mark.center - 6}
									x2={mark.center + 6}
									y1={mark.highY}
									y2={mark.highY}
								></line>
							{:else}
								<polygon
									points={`${mark.center},${mark.openY} ${mark.center - 5},${mark.openY + 9} ${mark.center + 5},${mark.openY + 9}`}
								></polygon>
							{/if}
							<line
								x1={mark.center - 6}
								x2={mark.center + 6}
								y1={mark.lowY}
								y2={mark.lowY}
							></line>
						</g>
					{/if}
					{#if mark.bar.kind === "collecting"}
						<rect
							class="bars-stub"
							x={mark.x}
							y={mark.base - 6}
							width={mark.width}
							height="6"
						></rect>
					{:else if mark.bar.kind !== "none"}
						<rect
							class="bars-fill"
							class:bars-fill-rough={mark.bar.rough}
							class:bars-fill-fallback={mark.bar.kind === "fallback"}
							class:bars-fill-estimated={isEstimatedBar(mark.bar)}
							style={isEstimatedBar(mark.bar) ? estimateStyle(mark.bar.plan) : undefined}
							x={mark.x}
							y={mark.y}
							width={mark.width}
							height={mark.height}
						></rect>
					{/if}
					<text
						class="bars-value"
						x={labelX}
						y={labelY(mark)}
						text-anchor="middle"
					>
						{#if mark.bar.kind === "estimate"}≈ {barFigureText(mark.bar)}{:else if mark.bar.kind === "fallback"}{barFigureText(
								mark.bar,
							)}{:else if mark.bar.kind === "collecting"}<tspan x={labelX}
								>{mark.bar.collecting?.seen} of {mark.bar.collecting?.of}</tspan
							><tspan x={labelX} dy="1.1em">days</tspan>{:else}–{/if}
					</text>
					{#if mark.bar.rough}
						<text
							class="bars-meta"
							x={labelX}
							y={labelY(mark)}
							dy="-1.35em"
							text-anchor="middle">barely used</text
						>
					{/if}
					</g>
				{/each}
			</svg>
			<div class="bars-labels" style={`--bar-count: ${chart.bars.length}`}>
				{#each chart.bars as mark (mark.bar.key)}
					{@const mixLines = barMixLines(mark.bar)}
					{@const mixTitle = barMixWords(mark.bar) ?? undefined}
					<div class="bars-label">
						<PlanMark plan={mark.bar.plan} name={mark.bar.planName} size={20} />
						{#if mark.bar.model !== null}
							<span class="bars-name">{modelName(mark.bar.model)}</span>
							<span class="bars-tier">{planTierName(mark.bar.planName, mark.bar.tier)}</span>
						{:else if mark.bar.scaledFrom !== null}
							<span class="bars-name">{barName(mark.bar)}</span>
						{:else}
							<span class="bars-name">{mark.bar.planName}</span>
							{#if mark.bar.tier !== null}<span class="bars-tier">{mark.bar.tier}</span>{/if}
						{/if}
						{#each mixLines as line}
							<span class="bars-mix" title={mixTitle}>{line}</span>
						{/each}
						{#if mark.bar.kind === "fallback"}
							<span class="bars-note">most we used</span>
						{/if}
					</div>
				{/each}
			</div>
			</div>
			</div>
			<div class="visually-hidden">
				<table>
					<caption>{label}</caption>
					<thead>
						<tr>
							<th scope="col">Plan</th>
							<th scope="col">Tier</th>
							<th scope="col">Model</th>
							<th scope="col">{unitHeading(unit)}</th>
							<th scope="col">How</th>
						</tr>
					</thead>
					<tbody>
						{#each bars as bar (bar.key)}
							{@const scale = barScaleWords(bar)}
							<tr>
								<th scope="row">{bar.planName}</th>
								<td>{bar.tier ?? "–"}</td>
								<td>
									{bar.model === null ? (barMixWords(bar) ?? "–") : modelName(bar.model)}
								</td>
								<td>
									{bar.tokens === null
										? bar.collecting === null
											? "–"
											: `${bar.collecting.seen} of ${bar.collecting.of} days`
										: barValueText(bar)}
								</td>
								<td>{barKindWords(bar)}{#if scale !== null}, {scale}{/if}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			{#if estimatedPlans.length > 0}
				<EstimateNote text={ESTIMATE_NOTE} />
			{/if}
			{#if hasRough}
				<EstimateNote text={ROUGH_NOTE} tone="faded" />
			{/if}
			{#if missingPlans.length > 0}
				<p class="bars-missing">
					No single-model estimate yet for {missingPlans.join(", ")}.
					{#if mixBars > 0}
						<button class="bars-switch-link" type="button" onclick={() => onView("mix")}>
							Show my real mix
						</button>
					{/if}
				</p>
			{/if}
		</figure>
	{:else}
		<p class="section-empty">
			{empty.text}
			{#if empty.mixLink}
				<button class="bars-switch-link" type="button" onclick={() => onView("mix")}>
					Show my real mix
				</button>
			{/if}
		</p>
	{/if}
</div>
