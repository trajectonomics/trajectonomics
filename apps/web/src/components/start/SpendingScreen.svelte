<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import { startAnswersOf } from "../../client/setup-retry.svelte.js"
import { startSpend } from "../../client/start-spend.svelte.js"
import {
	addFree,
	type CategoryChange,
	type FreeChange,
	removeFree,
	setCategory,
	setFree,
} from "../../client/start-spend-actions"
import { spendChanged } from "../../client/start-spend-answers"
import { type DependentChange, setDependent } from "../../client/start-spend-dependent"
import type { Snapshot } from "../../lib/contract"
import { displayName } from "../../lib/view/start/avatar"
import { costEndYears, planSpending } from "../../lib/view/start/spend-plan"
import { refusalAboveOf } from "../../lib/view/start/spend-refusal"
import { spendScene } from "../../lib/view/start/spend-scene"
import {
	START_STEP_WORDS,
	START_STEPS,
	type StartStep,
	stepNumber,
} from "../../lib/view/start/steps"
import { stepStrip } from "../../lib/view/start/words"
import { scenePeople } from "../../lib/view/start/you-scene"
import SpendingStep from "./SpendingStep.svelte"
import SpendPictureSheet from "./SpendPictureSheet.svelte"
import SpendScene from "./SpendScene.svelte"
import StartStepLayout from "./StartStepLayout.svelte"
import Strip from "./Strip.svelte"

interface Props {
	/** The Snapshot this page shows, read and ready. */
	snapshot: Snapshot
	editable: boolean
	done: readonly StartStep[]
}

let { snapshot, editable, done }: Props = $props()
const people = $derived(startAnswersOf(snapshot).people)
const answers = $derived(startSpend.answersOf(snapshot))
const changed = $derived(spendChanged(startSpend, snapshot))
const scene = $derived(
	spendScene(
		scenePeople(people, people, snapshot.params.asOf),
		answers,
		changed ? new Map() : costEndYears(snapshot),
		changed ? null : planSpending(snapshot),
	),
)
const refusalAbove = $derived(refusalAboveOf(startSpend.refusal, answers))
const hasPartner = $derived(people.some((person) => person.role === "partner"))
const holder = $derived(people.find((person) => person.role === "holder"))
const partner = $derived(people.find((person) => person.role === "partner"))
const holderName = $derived(holder === undefined ? "" : displayName(holder))
const partnerName = $derived(partner === undefined ? "" : displayName(partner))

function save(): void {
	void startSpend.save(snapshot)
}
</script>

{#snippet picture()}
	<SpendScene {scene} />
{/snippet}
{#snippet strip()}
	<Strip
		title={stepStrip(START_STEP_WORDS.spending.label, stepNumber("spending"), START_STEPS.length)}
		people={scene.adults}
		onOpen={() => (startSpend.sheetOpen = true)}
	/>
{/snippet}
{#snippet form()}
	<SpendingStep
		{answers}
		{people}
		{hasPartner}
		{holderName}
		{partnerName}
		problems={startSpend.problems}
		refusal={startSpend.refusal}
		{refusalAbove}
		{editable}
		busy={editSession.busy}
		onCategory={(name: string, change: CategoryChange) =>
			setCategory(startSpend, snapshot, name, change)}
		onAddFree={() => addFree(startSpend, snapshot)}
		onFree={(id: string, change: FreeChange) => setFree(startSpend, snapshot, id, change)}
		onRemoveFree={(id: string) => removeFree(startSpend, snapshot, id)}
		onDependent={(person: string, change: DependentChange) =>
			setDependent(startSpend, snapshot, person, change)}
		onNext={save}
	/>
{/snippet}

<StartStepLayout step="spending" {editable} {done} {picture} {strip} primary={null}>
	{@render form()}
</StartStepLayout>
<SpendPictureSheet {scene} />
