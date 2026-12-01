<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import { startAnswersOf } from "../../client/setup-retry.svelte.js"
import { startStop } from "../../client/start-stop.svelte.js"
import type { Snapshot } from "../../lib/contract"
import { STOP_ROW } from "../../lib/edit/setup-refusal"
import {
	START_STEP_WORDS,
	START_STEPS,
	type StartStep,
	stepNumber,
} from "../../lib/view/start/steps"
import { stepStrip } from "../../lib/view/start/words"
import { scenePeople } from "../../lib/view/start/you-scene"
import StartStepLayout from "./StartStepLayout.svelte"
import StopPictureSheet from "./StopPictureSheet.svelte"
import StopScene from "./StopScene.svelte"
import StopStep from "./StopStep.svelte"
import Strip from "./Strip.svelte"

interface Props {
	/** The Snapshot this page shows, read and ready. */
	snapshot: Snapshot
	/** Whether the page may write; the hosted Demo draws the form read-only. */
	editable: boolean
	/** The steps already done, which the bar links. */
	done: readonly StartStep[]
}

let { snapshot, editable, done }: Props = $props()
const body = $derived(startAnswersOf(snapshot))
const model = $derived(startStop.modelOf(snapshot))
const adults = $derived(
	scenePeople(body.people, body.people, snapshot.params.asOf).filter(
		(person) => person.role !== "dependent",
	),
)
const refusal = $derived(startStop.refusal)
const refusalAt = $derived(refusal?.row === STOP_ROW ? refusal : null)
const refusalAbove = $derived(refusal !== null && refusal.row !== STOP_ROW ? refusal : null)
const problem = $derived(startStop.problem ?? model.problem)
</script>

{#snippet picture()}
	<StopScene timeline={model.timeline} />
{/snippet}
{#snippet strip()}
	<Strip
		title={stepStrip(START_STEP_WORDS.stop.label, stepNumber("stop"), START_STEPS.length)}
		note={model.timeline.strip}
		people={adults}
		onOpen={() => (startStop.sheetOpen = true)}
	/>
{/snippet}
{#snippet form()}
	<StopStep
		{model}
		{editable}
		{problem}
		busy={editSession.busy}
		refusal={refusalAt}
		{refusalAbove}
		onChoose={(age) => startStop.choose(snapshot, age)}
		onNext={() => startStop.save(snapshot)}
	/>
{/snippet}

<StartStepLayout step="stop" {editable} {done} {picture} {strip} primary={null}>
	{@render form()}
</StartStepLayout>
<StopPictureSheet timeline={model.timeline} />
