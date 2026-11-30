<script lang="ts">
import type { CurrencyTotal } from "../../lib/contract"
import { START_WORDS as W } from "../../lib/view/start/words"
import FocusAnswer from "../ui/FocusAnswer.svelte"
import Money from "../ui/Money.svelte"

interface Props {
	/** The CLI's THB total of the open accounts, unchanged. */
	total: CurrencyTotal
}

let { total }: Props = $props()
</script>

<!-- The one figure the screen opens on: the CLI's net worth, exact, and wide enough to scroll on a phone. -->
<section data-focus-section aria-labelledby="start-networth" class="border-b border-border pb-6">
	<h2 data-focus-heading id="start-networth" class="text-sm font-medium text-muted-foreground">
		{W.netWorth}
	</h2>
	<div data-focus-visual class="mt-1 max-w-full overflow-x-auto">
		<FocusAnswer><Money amount={total.amount} currency={total.currency} /></FocusAnswer>
	</div>
</section>
