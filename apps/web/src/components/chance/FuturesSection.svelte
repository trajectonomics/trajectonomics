<script lang="ts">
import type { FuturesView } from "../../lib/view/chance/futures"
import { MONEY_LABELS } from "../../lib/view/chance/money"
import InfoTip from "../ui/InfoTip.svelte"
import FutureCards from "./FutureCards.svelte"
import FuturesTable from "./FuturesTable.svelte"

interface Props {
	/** The futures of the chance read, or null when the Snapshot lists none (the Demo snapshot, or an older one). */
	futures: FuturesView | null
	plan: string
	currency: string
	/** Whether the page also shows today's money, so these outcomes must say they are in future money. */
	futureMoney: boolean
}

/** The futures worth a look and the table of every future, or the sentence that says where to open them. */
let { futures, plan, currency, futureMoney }: Props = $props()
</script>

{#snippet basis()}
	{#if futureMoney}<p class="text-sm text-muted-foreground">{MONEY_LABELS.future}</p>{/if}
{/snippet}

{#if futures === null}
	<section aria-labelledby="chance-futures" class="space-y-2">
		<div class="flex items-center gap-2">
			<h2 id="chance-futures" class="text-base font-semibold">Every future</h2>
			<InfoTip label="Where to see every future">
				<p>
					These figures do not list the futures. A live dashboard, started with <code
						>openretire dashboard</code
					>, lists every future and opens each one year by year.
				</p>
			</InfoTip>
		</div>
	</section>
{:else}
	{#if futures.cards.length > 0}
		<section aria-labelledby="chance-worth-a-look" class="space-y-3">
			<h2 id="chance-worth-a-look" class="text-base font-semibold">Futures worth a look</h2>
			{@render basis()}
			<FutureCards cards={futures.cards} {plan} {futureMoney} />
		</section>
	{/if}
	<section aria-labelledby="chance-futures" class="space-y-3">
		<div class="flex items-center gap-2">
			<h2 id="chance-futures" class="text-base font-semibold">Every future</h2>
			<InfoTip label="About every future">
				<p>
					{futures.ranOut} of {futures.paths} futures ran out of money before the plan ends. Open one to see
					the returns it drew and the year the money fell.
				</p>
			</InfoTip>
		</div>
		{@render basis()}
		<FuturesTable futures={futures.futures} ranOut={futures.ranOut} {plan} {currency} {futureMoney} />
	</section>
{/if}
