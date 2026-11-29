<script lang="ts">
import { viewingMonth, viewingRange } from "../../lib/view/viewing-date/range"
import PageShell from "../ui/PageShell.svelte"
import WithdrawalsBody from "../withdrawals/WithdrawalsBody.svelte"

interface Props {
	/** The plan the address bar asks for, and the terms it asks for with the setter that writes them. */
	scenario: string
	terms: string
	onTerms: (value: string) => void
	/** The viewing month the address bar asks for, `?at=`, read by the route file. */
	at: string
}

let { scenario, terms, onTerms, at }: Props = $props()
</script>

<PageShell title="Withdrawals">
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
