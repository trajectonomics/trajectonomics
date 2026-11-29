<script lang="ts">
import { snapshotPeople } from "../../lib/view/item-names"
import { pickerJumps } from "../../lib/view/milestones/jumps"
import { snapshotClaimsHolders } from "../../lib/view/tax-settings/holders"
import type { ViewingRange } from "../../lib/view/viewing-date/range"
import { viewingMonth, viewingRange } from "../../lib/view/viewing-date/range"
import TaxPanel from "../tax/TaxPanel.svelte"
import MonthPicker from "../ui/MonthPicker.svelte"
import PageShell from "../ui/PageShell.svelte"

interface Props {
	/** The Scenario the address bar asks for, read by the route file. */
	scenario: string
	/** Sets the Scenario in the address bar. */
	onScenario: (name: string) => unknown
	/** The Filer of the Return the address bar asks for, read by the route file. */
	returned: string
	/** Sets the Return in the address bar. */
	onReturn: (value: string) => unknown
	/** The viewing month the address bar asks for, `?at=`, read by the route file. */
	at: string
	/** Sets the viewing month in the address bar, clamped to the range the Snapshot allows. */
	onAt: (month: string, range: ViewingRange) => unknown
}

let { scenario, onScenario, returned, onReturn, at, onAt }: Props = $props()
</script>

<!-- Tax: per Levy and tax year, what is owed, what was prepaid, and whether it is settled, for the month in view. -->
<PageShell title="Tax">
	{#snippet viewing(snapshot)}
		{@const range = viewingRange(snapshot.params)}
		<MonthPicker
			month={viewingMonth(at, range)}
			{range}
			onPick={(month) => onAt(month, range)}
			jumps={pickerJumps(snapshot, scenario)}
		/>
	{/snippet}
	{#snippet children(snapshot)}
		{@const range = viewingRange(snapshot.params)}
		<TaxPanel
			names={snapshot.params.scenarios}
			projections={snapshot.reads.projections}
			allowances={snapshot.reads.allowances}
			people={snapshotPeople(snapshot, snapshot.params.scenarios)}
			holders={snapshotClaimsHolders(snapshot, snapshot.params.scenarios)}
			requested={scenario}
			{onScenario}
			{returned}
			{onReturn}
			month={viewingMonth(at, range)}
		/>
	{/snippet}
</PageShell>
