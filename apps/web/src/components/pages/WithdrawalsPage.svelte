<script lang="ts">
import { pickerJumps } from "../../lib/view/milestones/jumps"
import type { ViewingRange } from "../../lib/view/viewing-date/range"
import { viewingMonth, viewingRange } from "../../lib/view/viewing-date/range"
import MonthPicker from "../ui/MonthPicker.svelte"
import PageShell from "../ui/PageShell.svelte"
import WithdrawalsBody from "../withdrawals/WithdrawalsBody.svelte"

interface Props {
	/** The plan the address bar asks for, and the terms it asks for with the setter that writes them. */
	scenario: string
	terms: string
	onTerms: (value: string) => void
	/** The viewing month the address bar asks for, `?at=`, read by the route file. */
	at: string
	/** Sets the viewing month in the address bar, clamped to the range the Snapshot allows. */
	onAt: (month: string, range: ViewingRange) => unknown
}

let { scenario, terms, onTerms, at, onAt }: Props = $props()
</script>

<PageShell title="Withdrawals">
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
		<WithdrawalsBody
			{snapshot}
			{scenario}
			{terms}
			{onTerms}
			month={viewingMonth(at, range)}
		/>
	{/snippet}
</PageShell>
