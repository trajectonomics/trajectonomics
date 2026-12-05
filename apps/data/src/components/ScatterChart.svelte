<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { planColour } from "../lib/plan-colour"
import { planLogo } from "../lib/plan-logos"
import { planName } from "../lib/plans"
import {
	type PlottedDot,
	type ScatterPoint,
	scatterAriaLabel,
	scatterGeometry,
} from "../lib/scatter"
import { labelMode, ladders, type ScatterLadder } from "../lib/scatter-ladder"
import { type CoincidentMark, coincidentMarks } from "../lib/scatter-marks"
import { type TickKind, tickText } from "../lib/tick-label"
import { factorLabel } from "../lib/tier-cells"
import EstimateNote from "./EstimateNote.svelte"

let {
	points,
	xTitle,
	yTitle,
	xKind,
	yKind,
	caption,
	xDomain,
}: {
	points: ScatterPoint[]
	xTitle: string
	yTitle: string
	xKind: TickKind
	yKind: TickKind
	caption: string
	xDomain?: readonly [number, number]
} = $props()

const chartId = $props.id()
const chart = $derived(scatterGeometry(points, xDomain))
const label = $derived(scatterAriaLabel(points, xTitle, yTitle))
const marks = $derived(coincidentMarks(chart?.dots ?? []))
const groups = $derived(ladders(chart?.dots ?? []))
const groupOf = $derived.by(() => {
	const byKey = new Map<string, ScatterLadder>()
	for (const group of groups) {
		for (const key of group.members) byKey.set(key, group)
	}
	return byKey
})
const estimatedPlans = $derived([
	...new Set(
		(chart?.dots ?? []).filter((dot) => dot.estimated === true).map((dot) => dot.plan ?? dot.key),
	),
])
const patternIds = $derived(
	new Map(estimatedPlans.map((plan, index) => [plan, `${chartId}-estimate-${index}`])),
)
let active = $state<string | null>(null)
const activeMark = $derived(marks.find((mark) => mark.key === active) ?? null)

/** The ladder's head when the cluster has one, so the logo stays on the shared mark. */
function drawnDot(mark: CoincidentMark): PlottedDot {
	for (const member of mark.members) {
		const group = groupOf.get(member.key)
		if (group !== undefined && group.head === member.key) return member
	}
	return mark.members[0] as PlottedDot
}

/** The plan's own name, or the dot's label when it names no plan. */
function planLabel(dot: ScatterPoint): string {
	return dot.plan === undefined ? dot.label : planName(dot.plan)
}

/** The tier alone, so a member of a ladder is named without repeating its plan. */
function tierLabel(dot: ScatterPoint): string {
	if (dot.plan === undefined) return dot.label
	const name = planName(dot.plan)
	return dot.label.startsWith(`${name} `) ? dot.label.slice(name.length + 1) : dot.label
}

function estimateFill(plan: string): string | undefined {
	const id = patternIds.get(plan)
	return id === undefined ? undefined : `url(#${id})`
}

/** The plan's ink, plus the checkered fill an estimated mark draws from. */
function markStyle(plan: string, fill: string | undefined): string {
	const ink = `--plan-ink: ${planColour(plan)}`
	return fill === undefined ? ink : `${ink}; --estimate-fill: ${fill}`
}

function dotLabel(dot: ScatterPoint): string {
	const line = `${dot.label}: ${tickText(yKind, dot.y)} ${yTitle}, ${tickText(xKind, dot.x)} ${xTitle}`
	if (dot.scaledFrom == null || dot.factor == null) return line
	const mix = dot.mixScaled === true ? " for our model mix" : ""
	return `${line}. Estimated from ${dot.scaledFrom} ${factorLabel(dot.factor)}${mix}`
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

function chooseKey(event: KeyboardEvent, plan: string) {
	if (event.key !== "Enter" && event.key !== " ") return
	event.preventDefault()
	active = plan
}
</script>

{#if chart !== null}
	<figure
		class="scatter-figure"
		class:is-choosing={active !== null}
		onpointerleave={pointerLeft}
		onfocusout={focusLeft}
	>
		{#if activeMark !== null}
			<p class="chart-readout">
				{#each activeMark.members as member, index (member.key)}
					{#if index > 0}<br />{/if}{dotLabel(member)}
				{/each}
			</p>
		{/if}
		<svg
			class="scatter-svg"
			viewBox={`0 0 ${chart.width} ${chart.height}`}
			role="group"
			aria-label={label}
		>
			<defs>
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
			<rect
				class="scatter-best"
				x={chart.best.x}
				y={chart.best.y}
				width={chart.best.width}
				height={chart.best.height}
			></rect>
			{#if chart.best.width > 90 && chart.best.height > 40}
				<text
					class="scatter-best-label"
					x={chart.best.x + chart.best.width - 10}
					y={chart.best.y + 20}
					text-anchor="end">Best value</text
				>
			{/if}
			{#each chart.yAxis.ticks as tick}
				{@const y = chart.plot.bottom - tick.share * (chart.plot.bottom - chart.plot.top)}
				<line
					class="scatter-grid"
					x1={chart.plot.left}
					x2={chart.plot.right}
					y1={y}
					y2={y}
				></line>
				<text
					class="scatter-axis"
					x={chart.plot.left - 10}
					y={y}
					text-anchor="end"
					dominant-baseline="middle">{tickText(yKind, tick.value)}</text
				>
			{/each}
			{#each chart.xAxis.ticks as tick}
				{@const x = chart.plot.left + tick.share * (chart.plot.right - chart.plot.left)}
				<line
					class="scatter-grid"
					x1={x}
					x2={x}
					y1={chart.plot.top}
					y2={chart.plot.bottom}
				></line>
				<text class="scatter-axis" x={x} y={chart.plot.bottom + 24} text-anchor="middle">
					{tickText(xKind, tick.value)}
				</text>
			{/each}
			<text class="scatter-title" x={chart.plot.left} y={chart.plot.top - 10}>{yTitle}</text>
			<text
				class="scatter-title"
				x={(chart.plot.left + chart.plot.right) / 2}
				y={chart.height - 6}
				text-anchor="middle">{xTitle}</text
			>
			{#each groups as group (group.plan)}
				{#if group.path.length > 1}
					<polyline
						class="scatter-ladder"
						style={`--plan-ink: ${planColour(group.plan)}`}
						points={group.path.map((step) => `${step.cx},${step.cy}`).join(" ")}
					></polyline>
				{/if}
			{/each}
			{#each marks as mark (mark.key)}
				{@const dot = drawnDot(mark)}
				{@const plan = dot.plan ?? dot.key}
				{@const group = groupOf.get(dot.key)}
				{@const head = group !== undefined && group.head === dot.key}
				{@const merged = mark.members.length > 1}
				{@const names = !merged && group !== undefined && labelMode(group) === "names"}
				{@const logo = planLogo(plan)}
				{@const anchor = dot.cx > chart.width * 0.72 ? "end" : "start"}
				{@const fill = dot.estimated === true ? estimateFill(plan) : undefined}
				{@const dotIndex = chart.dots.findIndex((candidate) => candidate.key === dot.key)}
				<g
					class="scatter-mark"
					class:scatter-mark-on={active === null || active === mark.key}
					style={markStyle(plan, fill)}
					role="button"
					tabindex="0"
					aria-label={merged ? mark.label : dot.label}
					onpointerenter={() => (active = mark.key)}
					onfocus={() => (active = mark.key)}
					onkeydown={(event) => chooseKey(event, mark.key)}
				>
					{#if head}
						<circle
							class="scatter-dot"
							class:scatter-dot-open={dot.hollow === true && dot.estimated !== true}
							class:scatter-dot-estimated={dot.estimated === true}
							cx={dot.cx}
							cy={dot.cy}
							r="9"
						></circle>
						{#if dot.estimated === true}
							<!-- The checker is a ring: a plate behind the icon keeps it readable. -->
							<circle class="scatter-dot-plate" cx={dot.cx} cy={dot.cy} r="6.5"></circle>
						{/if}
						{#if logo !== null}
							<g
								class="scatter-logo"
								class:scatter-logo-open={dot.hollow}
								transform={`translate(${dot.cx - 6} ${dot.cy - 6}) scale(0.5)`}
							>
								<path d={logo.path} fill-rule={logo.fillRule ?? "nonzero"}></path>
							</g>
						{:else}
							<text class="scatter-initial" x={dot.cx} y={dot.cy + 4} text-anchor="middle">
								{dot.label.slice(0, 1)}
							</text>
						{/if}
					{:else}
						<circle
							class="scatter-dot-small"
							class:scatter-dot-estimated={dot.estimated === true}
							cx={dot.cx}
							cy={dot.cy}
							r={dot.estimated === true ? 5 : 4}
						></circle>
					{/if}
					{#if merged || head || names}
						<text
							class="scatter-label"
							class:scatter-label-tier={!head && !merged}
							x={dot.cx + (anchor === "end" ? -14 : 14)}
							y={dot.cy + ((merged || dotIndex % 2 === 0) ? 4 : 17)}
							text-anchor={anchor}
							>{merged ? mark.label : head ? planLabel(dot) : tierLabel(dot)}</text
						>
					{/if}
				</g>
			{/each}
		</svg>
		{#if estimatedPlans.length > 0}
			<EstimateNote />
		{/if}
		<div class="visually-hidden">
			<table>
				<caption>{label}</caption>
				<thead>
					<tr>
						<th scope="col">Plan</th>
						<th scope="col">{xTitle}</th>
						<th scope="col">{yTitle}</th>
					</tr>
				</thead>
				<tbody>
					{#each points as point (point.key)}
						<tr>
							<th scope="row">{point.label}</th>
							<td>{tickText(xKind, point.x)}</td>
							<td>{tickText(yKind, point.y)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<figcaption class="scatter-caption">{caption}</figcaption>
	</figure>
{/if}
