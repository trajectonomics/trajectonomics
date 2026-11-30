<script lang="ts">
interface Props {
	/** Whether skipped steps are in the list now. */
	shown: boolean
	/** How many steps are skipped. */
	count: number
	/** Bound so the checklist can move keyboard focus to the toggle. */
	element?: HTMLButtonElement | undefined
	onToggle: () => void
}

let { shown, count, element = $bindable(), onToggle }: Props = $props()
const TOGGLE =
	"text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
</script>

<button bind:this={element} type="button" aria-pressed={shown} class={TOGGLE} onclick={onToggle}>
	{shown ? "Hide skipped" : "Show skipped"} ({count})
</button>
