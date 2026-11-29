<script lang="ts">
import type { WaterfallColumn } from "../../lib/chart/waterfall-types"
import { useFill } from "../../lib/view/cashflow/flow-colour"
import type { CashflowFocus } from "../../lib/view/cashflow/focus"
import { waterfallEntries } from "../../lib/view/cashflow/waterfall-entries"
import Waterfall from "../chart/Waterfall.svelte"

interface Props {
	focus: CashflowFocus
}

let { focus }: Props = $props()
const entries = $derived(waterfallEntries(focus))

function colourOf(column: WaterfallColumn): string {
	if (column.kind === "unmet") return "fill-destructive print:fill-foreground/30"
	if (column.kind === "total") return "fill-success/70 print:fill-foreground/30"
	if (column.kind === "left") return `${useFill("left-over")} print:fill-foreground/30`
	const kind = column.key === "tax" ? "tax" : column.key === "saving" ? "saving" : "spending"
	return `${useFill(kind)} print:fill-foreground/15`
}
</script>

<Waterfall
	{entries}
	currency={focus.currency}
	{colourOf}
	short={focus.short}
	emptyLabel={focus.emptyBar ? "nothing in or out" : null}
	height={200}
/>
