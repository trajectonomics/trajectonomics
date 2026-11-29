<script lang="ts">
import ChanceView from "../chance/ChanceView.svelte"
import PageShell from "../ui/PageShell.svelte"

interface Props {
	/** The Scenario the address bar asks for. */
	scenario: string
}

/** The chance of success: the share of seeded Market paths a Scenario holds to its Horizon. */
let { scenario }: Props = $props()
</script>

<PageShell
	title="Chance of success"
>
	{#snippet children(snapshot)}
		<ChanceView
			names={snapshot.params.scenarios}
			chance={snapshot.reads.chance}
			{scenario}
		/>
	{/snippet}
</PageShell>
