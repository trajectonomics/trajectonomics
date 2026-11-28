<script lang="ts">
interface Props {
	/** Whether the control shows: the server answered a token, and the page is not the Demo snapshot. */
	editable: boolean
	onAdd: () => void
}

/** "New milestone": the one control that starts a Milestone from nothing, on the Milestones page and the Plan's tab. */
let { editable, onAdd }: Props = $props()
const button =
	"rounded-md border border-border bg-card px-3 py-1.5 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
</script>

{#if editable}
	<button type="button" class={button} onclick={onAdd}>New milestone</button>
{/if}
