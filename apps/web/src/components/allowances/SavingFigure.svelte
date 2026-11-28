<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import type { SavingState } from "../../lib/view/allowances/words"
import Money from "../ui/Money.svelte"
import StateIcon from "../ui/StateIcon.svelte"

interface Props {
	/** The CLI's saving for a Return, as it states it. */
	saving: string
	/** The state the view model read from that string: "ok" above zero, "done" when nothing is left. */
	state: SavingState
	currency: string
	/** Shortens the figure for a focus point; a card keeps the exact string. Defaults to true. */
	compact?: boolean
}

/** The tax a Return's allowances could still save, in its state: a success above zero, done when nothing is left. */
let { saving, state, currency, compact = true }: Props = $props()
</script>

{#if preferences.hidden}
	<Money amount={saving} {currency} {compact} />
{:else if state === "ok"}
	<span class="inline-flex items-center gap-1 text-success"
		><StateIcon state="ok" /><Money amount={saving} {currency} {compact} /></span
	>
{:else}
	<span class="inline-flex items-center gap-1"
		><StateIcon state="done" /><span>Nothing left to claim</span></span
	>
{/if}
