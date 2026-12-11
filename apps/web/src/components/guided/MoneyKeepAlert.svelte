<script lang="ts">
import { focusIfLost } from "../../client/question-focus.js"
import { keepProblem, type RowDrafts } from "../../lib/view/guided/money-draft"
import { PROBLEM } from "./styles"

interface Props {
	/** Every row's answer, so the sentence shows when none of them is kept. */
	rows: RowDrafts
	/** Whether Next found a problem: the sentence shows only then. */
	showProblems: boolean
	/** How many Next presses have found a problem: each press moves focus, though the problems already show. */
	nextPresses?: number
}

let { rows, showProblems, nextPresses = 0 }: Props = $props()
const text = $derived(showProblems ? keepProblem(rows) : null)
let sentence = $state<HTMLParagraphElement>()

// Next is what puts the problems on the step, and each press that finds the keep problem moves focus to the
// sentence that says why no step moved -- the page counts those presses, because a press that finds a problem
// again changes neither `showProblems` nor the sentence. A keep problem that only appears afterwards -- an
// amount problem already showed the problems, then the last kept row is unticked -- is not Next: the checkbox
// keeps the focus, and the sentence takes it only if focus has fallen to the body in the meantime.
let before: { shown: boolean; text: string | null; presses: number } | null = null
$effect(() => {
	const now = { shown: showProblems, text, presses: nextPresses }
	const was = before
	before = now
	// A first run only records, as does any run with no sentence to focus.
	if (was === null || sentence === undefined || !now.shown || now.text === null) return
	if (now.presses !== was.presses || !was.shown) sentence.focus()
	else if (was.text === null) focusIfLost(sentence)
})
</script>

{#if text}
	<p bind:this={sentence} role="alert" tabindex="-1" class={PROBLEM}>{text}</p>
{/if}
