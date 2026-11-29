<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.

import { barGeometry } from "../lib/bar-chart"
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
import { PLAN_UNITS } from "../lib/plan-unit"
import { planTierName } from "../lib/plans"
import type { PeakWindowKey } from "../lib/types"
import EstimateNote from "./EstimateNote.svelte"
import PlanMark from "./PlanMark.svelte"

let {
	bars,
	selected,
	unit,
	onWindow,
	onUnit,
}: {
	bars: PlanBar[]
	selected: PeakWindowKey
	unit: PlanUnit
	onWindow: (key: PeakWindowKey) => void
	onUnit: (key: PlanUnit) => void
} = $props()

const chart = $derived(barGeometry(bars))
const label = $derived(barAriaLabel(bars, selected))
const chartId = $props.id()
const estimatedPlans = $derived([
	...new Set(bars.filter((bar) => bar.scaledFrom !== null).map((bar) => bar.plan)),
])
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
			onpointerleave={pointerLeft}
			onfocusout={focusLeft}
		>
			{#if activeBar !== null}
				<p class="chart-readout">{barTip(activeBar)}</p>
			{/if}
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
						x1="64"
						x2={chart.width - 16}
						y1={tick.y}
						y2={tick.y}
					></line>
					<text class="bars-axis" x="56" y={tick.y} text-anchor="end" dominant-baseline="middle">
						{tick.label}
					</text>
				{/each}
				{#each chart.bars as mark (mark.bar.key)}
					{@const openSide = mark.center < chart.width / 2 ? "start" : "end"}
					{@const labelX = mark.openHigh
						? openSide === "start"
							? mark.x + mark.width + 4
							: mark.x - 4
						: mark.center}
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
							class:bars-fill-estimated={mark.bar.scaledFrom !== null}
							style={mark.bar.scaledFrom === null ? undefined : estimateStyle(mark.bar.plan)}
							x={mark.x}
							y={mark.y}
							width={mark.width}
							height={mark.height}
						></rect>
					{/if}
					<text
						class="bars-value"
						x={labelX}
						y={mark.valueY}
						text-anchor={mark.openHigh ? openSide : "middle"}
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
							y={mark.valueY}
							dy="-1.35em"
							text-anchor={mark.openHigh ? openSide : "middle"}>rough</text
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
				<EstimateNote />
			{/if}
		</figure>
	{:else}
		<p class="section-empty">No plan has a figure for this window yet.</p>
	{/if}
</div>
