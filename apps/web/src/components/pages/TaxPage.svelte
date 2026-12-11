<script lang="ts">
import { snapshotPeople } from "../../lib/view/item-names"
import { snapshotClaimsHolders } from "../../lib/view/tax-settings/holders"
import { viewingMonth, viewingRange } from "../../lib/view/viewing-date/range"
import TaxPanel from "../tax/TaxPanel.svelte"
import TaxSteps from "../tax/TaxSteps.svelte"
import PageShell from "../ui/PageShell.svelte"
import SiteLink from "../ui/SiteLink.svelte"

interface Props {
	/** The Scenario the address bar asks for, read by the route file. */
	scenario: string
	/** The Filer of the Return the address bar asks for, read by the route file. */
	returned: string
	/** Sets the Return in the address bar. */
	onReturn: (value: string) => unknown
	/** The viewing month the address bar asks for, `?at=`, read by the route file. */
	at: string
}

let { scenario, returned, onReturn, at }: Props = $props()
</script>

<!-- Tax: per Levy and tax year, what is owed, what was prepaid, and whether it is settled, for the month in view. -->
<PageShell title="Tax">
	{#snippet children(snapshot)}
		{@const range = viewingRange(snapshot.params)}
		{#snippet steps(plan: string, filer: string | null)}
			<TaxSteps {snapshot} {plan} {filer} month={viewingMonth(at, range)} />
			<p class="text-sm">
				<SiteLink
					href="/settings/tax/"
					class="rounded-md underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
					>Change my tax details</SiteLink
				>
			</p>
		{/snippet}
		<TaxPanel
			names={snapshot.params.scenarios}
			projections={snapshot.reads.projections}
			allowances={snapshot.reads.allowances}
			people={snapshotPeople(snapshot, snapshot.params.scenarios)}
			holders={snapshotClaimsHolders(snapshot, snapshot.params.scenarios)}
			requested={scenario}
			{returned}
			{onReturn}
			month={viewingMonth(at, range)}
			after={steps}
		/>
	{/snippet}
</PageShell>
