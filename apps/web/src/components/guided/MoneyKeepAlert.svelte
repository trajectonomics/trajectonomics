<script lang="ts">
import { focusIfLost } from "../../client/question-focus.js"
import { keepProblem, type RowDrafts } from "../../lib/view/guided/money-draft"
import { PROBLEM } from "./styles"

interface Props {
	/** Every row's answer, so the sentence shows when none of them is kept. */
	rows: RowDrafts
	/** Whether Next found a problem: the sentence shows only then. */
	showProblems: boolean
}

let { rows, showProblems }: Props = $props()
const text = $derived(showProblems ? keepProblem(rows) : null)
let sentence = $state<HTMLParagraphElement>()

// Next is what puts the problems on the step, so the press that first shows them moves focus to the sentence that
// says why no step moved. A keep problem that only appears afterwards -- an amount problem already showed the
// problems, then the last kept row is unticked -- is not Next: the checkbox keeps the focus, and the sentence
// takes it only if focus has fallen to the body in the meantime. No latch is kept across those states: an amount
// problem showing the problems first no longer blocks the sentence when it appears later.
let before: { shown: boolean; text: string | null } | null = null
$effect(() => {
	const now = { shown: showProblems, text }
	const was = before
	before = now
	// A first run only records, as does any run with no sentence to focus.
	if (was === null || sentence === undefined || !now.shown || now.text === null) return
	if (!was.shown) sentence.focus()
	else if (was.text === null) focusIfLost(sentence)
})
</script>

{#if text}
	<p bind:this={sentence} role="alert" tabindex="-1" class={PROBLEM}>{text}</p>
{/if}
