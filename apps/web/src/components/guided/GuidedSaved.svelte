<script lang="ts">
import { focusIfLost } from "../../client/question-focus.js"
import { whatIfSession } from "../../client/what-if.svelte.js"
import Mascot from "../ui/Mascot.svelte"
import { PRIMARY } from "./styles"

interface Props {
	/** The plan Save wrote, which the page opens once the What-if is settled. */
	name: string
	onOpen: () => void
}

let { name, onOpen }: Props = $props()
let sentence = $state<HTMLParagraphElement>()
/** The What-if holds changes on another plan, so Open's switch waits on it: the sentence says so only then. */
const held = $derived(whatIfSession.active)

// The plan is saved, so this one sentence says it: focus it, as a refusal's alert is focused, so it is announced.
// Only when focus has fallen to the body -- Save's button went with the form -- never over focus someone else
// already holds, such as the What-if question's.
$effect(() => {
	if (sentence !== undefined) focusIfLost(sentence)
})

// The What-if question took focus from the sentence, and Stay, Revert and Revert-and-switch all close it over this
// page. Stay puts focus back on the control that asked, and where that control is gone the close leaves focus on
// the body: only then does the sentence take it, rather than the body.
let before: { asking: string | null; active: boolean } | null = null
$effect(() => {
	const now = { asking: whatIfSession.asking, active: whatIfSession.active }
	const was = before
	before = now
	// A first run only records: the mount has focused the sentence already.
	if (was === null) return
	if (
		((was.asking !== null && now.asking === null) || (was.active && !now.active)) &&
		sentence !== undefined
	) {
		focusIfLost(sentence)
	}
})
</script>

<div class="space-y-4">
	<Mascot pose="wave" size="md" />
	<p bind:this={sentence} tabindex="-1" class="text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
		{#if held}
			Saved {name}. Settle the What-if above, then open it.
		{:else}
			Saved {name}. Open it.
		{/if}
	</p>
	<button type="button" class={PRIMARY} onclick={onOpen}>Open {name}</button>
</div>
