<script lang="ts">
import type { ProjectionRun } from "../../lib/contract"
import type { PersonNames } from "../../lib/view/item-names"
import { returnsOf, type TaxBody, taxBodyOf } from "../../lib/view/tax"
import { returnLabel } from "../../lib/view/tax-settings/return-name"
import { monthOf } from "../../lib/view/viewing-date/month"
import TaxBracketChart from "../tax/TaxBracketChart.svelte"
import TaxChart from "../tax/TaxChart.svelte"
import TaxRateTable from "../tax/TaxRateTable.svelte"
import TaxTable from "../tax/TaxTable.svelte"
import SiteLink from "../ui/SiteLink.svelte"

interface Props {
	/** The selected plan's successful projection, whose tax years every section below renders. */
	run: ProjectionRun
	/** The household's people, so a separate filing's Return is named as the Tax page names it. */
	people: PersonNames
	claimsHolder: string | null
}

let { run, people, claimsHolder }: Props = $props()
const month = $derived(monthOf(run.asOf))
const returns = $derived(returnsOf(run.taxYears))
const separate = $derived(returns.length > 1)
const filers = $derived(returns.map((one) => one.filer))
/** One body per Return of a separate filing, else the plan's own body, each from the Tax page's view model. */
const bodies: readonly { readonly filer: string | null; readonly body: TaxBody }[] = $derived(
	separate
		? returns.map((one) => ({
				filer: one.filer,
				body: taxBodyOf(one.years, run.tax, month, month, run.asOf),
			}))
		: [{ filer: null, body: taxBodyOf(run.taxYears, run.tax, month, month, run.asOf) }],
)
</script>

<!-- The Plan's Tax tab: every year, as the Tax page stated it, with one block per Return when filing separately. -->
<div class="space-y-8">
	{#each bodies as one (one.filer ?? "plan")}
		{#if one.body.kind === "levies"}
		<section class="space-y-4">
			{#if separate && one.filer !== null}
				<h3 class="text-base font-semibold">
					{returnLabel(one.filer, people, claimsHolder, filers).text}
				</h3>
			{/if}
			<TaxTable rows={one.body.rows} currency={run.currency} />
			{#if one.body.chart}<TaxChart series={one.body.chart} />{/if}
			{#if one.body.brackets}<TaxBracketChart chart={one.body.brackets} />{/if}
			{#if one.body.rates.length > 0}<TaxRateTable rows={one.body.rates} currency={run.currency} />{/if}
		</section>
		{/if}
	{/each}
	<p>
		<SiteLink
			href="/tax/"
			class="rounded-md font-medium text-accent underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
		>This year's tax →</SiteLink>
	</p>
</div>
