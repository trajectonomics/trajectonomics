<script lang="ts">
import type { NetWorthPageView } from "../../lib/view/net-worth/page"
import Provenance from "../ui/Provenance.svelte"
import ReadView from "../ui/ReadView.svelte"
import AccountsTable from "./AccountsTable.svelte"
import CompositionBars from "./CompositionBars.svelte"
import LiabilityList from "./LiabilityList.svelte"
import MonthEndTable from "./MonthEndTable.svelte"

interface Props {
	view: NetWorthPageView
}

let { view }: Props = $props()
</script>

<!-- Below the focus point: the CLI's note, the composition, every row and the month-end table. The headline
     is the focus point above. The history chart is above only at the As-of month, so the sentences that
     describe it are shown only then, and a past month does not describe a chart that is not drawn. -->
{#if view.netWorth}
	{@const read = view.netWorth}
	<ReadView read={read} label="Net worth">
		{#snippet children(data)}
			<div class="space-y-10">
				{#if view.today}
					<p class="text-sm text-muted-foreground">{view.history.line}</p>
					{#if view.history.cut}
						<p class="text-sm text-muted-foreground">{view.history.cut}</p>
					{/if}
				{/if}
				{#if data.note}
					<p class="rounded-md border border-border p-3 text-sm">{data.note}</p>
				{/if}
				<Provenance name="Net worth" commands={[read.argv]} />
				<section aria-labelledby="composition-title" class="space-y-5">
					<h2 id="composition-title" class="text-base font-semibold">Assets and liabilities</h2>
					<CompositionBars bars={data.bars} />
					<LiabilityList rows={data.liabilities} />
				</section>
				<section aria-labelledby="accounts-title" class="space-y-3">
					<h2 id="accounts-title" class="text-base font-semibold">Every account</h2>
					<AccountsTable rows={data.rows} />
				</section>
				<MonthEndTable rows={view.history.rows} marked={view.history.marked} />
			</div>
		{/snippet}
	</ReadView>
{/if}
