<script lang="ts">
import { START_WORDS as W } from "../../lib/view/start/words"
import { BUTTON } from "../guided/styles"

interface Props {
	/** Whether a partner already exists, which hides the partner button (design A: one partner at most). */
	hasPartner: boolean
	/** The Add-someone button, which the step focuses after a Remove. */
	addSomeone?: HTMLButtonElement | undefined
	onAddPartner: () => void
	onAddDependent: (relation: "child" | "parent" | "other") => void
}

let { hasPartner, addSomeone = $bindable(), onAddPartner, onAddDependent }: Props = $props()
let open = $state(false)

/** Adds the chosen relation and closes the choice. */
function add(relation: "child" | "parent" | "other"): void {
	onAddDependent(relation)
	open = false
}
</script>

<!-- The two ways to add a person: one partner, or a dependent of one of three relations. -->
<div class="space-y-2">
	<div class="flex flex-wrap gap-2">
		{#if !hasPartner}
			<button type="button" class={BUTTON} onclick={onAddPartner}>{W.addPartner}</button>
		{/if}
		<button
			bind:this={addSomeone}
			type="button"
			class={BUTTON}
			aria-expanded={open}
			aria-controls="you-add-someone"
			onclick={() => (open = !open)}
		>
			{W.addSomeone}
		</button>
	</div>
	{#if open}
		<div id="you-add-someone" class="flex flex-wrap gap-2">
			<button type="button" class={BUTTON} onclick={() => add("child")}>{W.child}</button>
			<button type="button" class={BUTTON} onclick={() => add("parent")}>{W.parent}</button>
			<button type="button" class={BUTTON} onclick={() => add("other")}>{W.someoneElse}</button>
		</div>
	{/if}
</div>
