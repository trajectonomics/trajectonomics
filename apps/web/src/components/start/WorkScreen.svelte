<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import { startAnswersOf } from "../../client/setup-retry.svelte.js"
import { startWork } from "../../client/start-work.svelte.js"
import {
	type AddKind,
	addIncome,
	removeIncome,
	setIncome,
	setJob,
} from "../../client/start-work-actions"
import { workChanged, workTaxNote } from "../../client/start-work-answers"
import { setPotAmount, setPotMode } from "../../client/start-work-pot"
import type { Snapshot } from "../../lib/contract"
import {
	START_STEP_WORDS,
	START_STEPS,
	type StartStep,
	stepNumber,
} from "../../lib/view/start/steps"
import { stepStrip } from "../../lib/view/start/words"
import type { Work } from "../../lib/view/start/work"
import type { IncomeChange } from "../../lib/view/start/work-rows"
import { planIncome, workScene } from "../../lib/view/start/work-scene"
import type { SetupOwner } from "../../lib/view/start/you"
import { scenePeople } from "../../lib/view/start/you-scene"
import StartStepLayout from "./StartStepLayout.svelte"
import Strip from "./Strip.svelte"
import WorkPictureSheet from "./WorkPictureSheet.svelte"
import WorkScene from "./WorkScene.svelte"
import WorkStep from "./WorkStep.svelte"

interface Props {
	/** The Snapshot this page shows, read and ready. */
	snapshot: Snapshot
	/** Whether the page may write; the hosted Demo draws the form read-only. */
	editable: boolean
	/** The steps already done, which the bar links. */
	done: readonly StartStep[]
}

let { snapshot, editable, done }: Props = $props()
const stored = $derived(startAnswersOf(snapshot))
const people = $derived(startWork.peopleOf(snapshot))
const incomes = $derived(startWork.incomesOf(snapshot))
const potMode = $derived(startWork.potModeOf(snapshot))
const pot = $derived(startWork.potRowsOf(snapshot))
const scene = $derived(
	workScene(
		scenePeople(people, stored.people, snapshot.params.asOf).filter(
			(person) => person.role !== "dependent",
		),
		incomes,
		potMode === "separate" ? pot : [],
		workChanged(startWork, snapshot) ? null : planIncome(snapshot),
	),
)
const taxNote = $derived(workTaxNote(startWork, snapshot))

function job(id: string, work: Work): void {
	setJob(startWork, snapshot, people, id, work)
}

function add(id: string, kind: AddKind): void {
	addIncome(startWork, snapshot, incomes, id as SetupOwner, kind)
}

function save(): void {
	void startWork.save(snapshot)
}
</script>

{#snippet picture()}
	<WorkScene {scene} />
{/snippet}
{#snippet strip()}
	<Strip
		title={stepStrip(START_STEP_WORDS.work.label, stepNumber("work"), START_STEPS.length)}
		people={scene.people}
		onOpen={() => (startWork.sheetOpen = true)}
	/>
{/snippet}
{#snippet form()}
	<WorkStep
		{people}
		{incomes}
		{potMode}
		{pot}
		problems={startWork.problems}
		refusal={startWork.refusal}
		{taxNote}
		{editable}
		busy={editSession.busy}
		onJob={job}
		onAdd={add}
		onIncome={(id, change: IncomeChange) => setIncome(startWork, snapshot, incomes, id, change)}
		onRemoveIncome={(id) => removeIncome(startWork, snapshot, incomes, id)}
		onPotMode={(mode) => setPotMode(startWork, snapshot, mode)}
		onPot={(person, amount) => setPotAmount(startWork, snapshot, pot, person, amount)}
		onNext={save}
	/>
{/snippet}

<StartStepLayout step="work" {editable} {done} {picture} {strip} primary={null}>
	{@render form()}
</StartStepLayout>
<WorkPictureSheet {scene} />
