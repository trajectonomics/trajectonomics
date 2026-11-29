<script lang="ts">
import MilestonesView from "../milestones/MilestonesView.svelte"
import PageShell from "../ui/PageShell.svelte"

interface Props {
	/** The Scenario the address bar asks for, which the plan switcher sets. */
	scenario: string
	/** The terms the address bar asks for, and the setter that writes them. */
	terms: string
	onTerms: (value: string) => void
	/** Whether the Edit controls show: the server answered a token, and the page is not the Demo snapshot. */
	editable: boolean
}

/** The milestones of the selected plan: when it reaches each target, which ones it does not, and the forms that change them. */
let { scenario, terms, onTerms, editable }: Props = $props()
</script>

<PageShell
	title="Milestones"
>
	{#snippet children(snapshot)}
		<MilestonesView
			names={snapshot.params.scenarios}
			projections={snapshot.reads.projections}
			documents={snapshot.reads.documents}
			chances={snapshot.reads.chance}
			{scenario}
			asOf={snapshot.params.asOf}
			{terms}
			{onTerms}
			{editable}
		/>
	{/snippet}
</PageShell>
