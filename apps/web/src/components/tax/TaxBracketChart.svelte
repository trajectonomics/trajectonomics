<script lang="ts">
import type { BracketChart } from "../../lib/view/tax"
import LineChart from "../chart/LineChart.svelte"

interface Props {
	chart: BracketChart
}

let { chart }: Props = $props()

/**
 * The bracket bands, lowest first: one warm step of the accent per bracket, grey on paper. On screen every
 * step clears 3:1 on cream (#faf7f0), from /75 up; the print steps stay the paper greys they are.
 */
const FILLS = [
	"fill-accent/75 print:fill-foreground/40",
	"fill-accent/80 print:fill-foreground/40",
	"fill-accent/85 print:fill-foreground/60",
	"fill-accent/90 print:fill-foreground/80",
]
const fills = $derived(
	chart.series.map(
		(_, index) => FILLS[index % FILLS.length] ?? "fill-accent/90 print:fill-foreground/80",
	),
)
</script>

<!-- Taxable income by bracket for every tax year, and the top rate as a step line on the right axis. -->
<section aria-labelledby="tax-bracket-chart-title" class="space-y-3">
	<h2 id="tax-bracket-chart-title" class="text-base font-semibold">Taxable income by bracket</h2>
	<details class="text-sm text-muted-foreground">
		<summary class="cursor-pointer hover:text-foreground">How to read this chart</summary>
		<p class="mt-1">
			Future money: a tax year states no figure in today's money. The line is the top rate, read on the right.
		</p>
	</details>
	<LineChart
		label="Taxable income by bracket, in future money, with the top rate"
		series={chart.series}
		kind="stacked-bars"
		step={chart.step ?? undefined}
		{fills}
	/>
</section>
