<script lang="ts">
import type { WaterfallColumn, WaterfallEntry } from "../../lib/chart/waterfall-types"
import Waterfall from "../chart/Waterfall.svelte"

interface Props {
	entries: readonly WaterfallEntry[]
	currency: string
}

let { entries, currency }: Props = $props()

function colourOf(column: WaterfallColumn): string {
	if (column.kind === "result") return "fill-chart-4 print:fill-foreground/30"
	if (column.key === "assessable") return "fill-success/70 print:fill-foreground/30"
	if (column.key === "taxable") return "fill-chart-1 print:fill-foreground/30"
	return "fill-chart-2 print:fill-foreground/15"
}
</script>

<!-- The tax walk as a picture: income, what came off it, taxable income and the tax. -->
<Waterfall {entries} {currency} {colourOf} height={200} />
