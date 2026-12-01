<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import { currentSnapshot } from "../../client/snapshot.svelte.js"
import { startEditable } from "../../client/start.svelte.js"
import { startYou } from "../../client/start-you.svelte.js"
import { doneSteps, startAccess } from "../../lib/view/start/route"
import { START_STEP_WORDS, START_STEPS, stepNumber } from "../../lib/view/start/steps"
import { stepStrip, START_WORDS as W } from "../../lib/view/start/words"
import { bornIn } from "../../lib/view/start/you"
import { projectedAges, scenePeople } from "../../lib/view/start/you-scene"
import { PRIMARY } from "../guided/styles"
import Scene from "../start/Scene.svelte"
import StartBlocked from "../start/StartBlocked.svelte"
import StartStepLayout from "../start/StartStepLayout.svelte"
import Strip from "../start/Strip.svelte"
import YouStep from "../start/YouStep.svelte"
import Drawer from "../ui/Drawer.svelte"
import ReadView from "../ui/ReadView.svelte"

const state = $derived(currentSnapshot())
const editable = $derived(startEditable())
const access = $derived(state.status === "ready" ? startAccess(state.snapshot, editable) : null)
const done = $derived(state.status === "ready" ? doneSteps(state.snapshot) : [])
const plans = $derived(
	state.status === "ready" && state.snapshot.reads.scenarios.ok === false
		? state.snapshot.reads.scenarios
		: null,
)
const people = $derived(state.status === "ready" ? startYou.peopleOf(state.snapshot) : [])
const asOf = $derived(state.status === "ready" ? state.snapshot.params.asOf : "")
const scene = $derived(
	state.status === "ready" ? scenePeople(people, asOf, projectedAges(state.snapshot)) : [],
)
/** Next sends the step's one save; a Save while another write runs is ignored. */
function save(): void {
	if (state.status === "ready") void startYou.save(state.snapshot)
}
</script>

{#snippet picture()}
	<Scene people={scene} />
{/snippet}
{#snippet strip()}
	<Strip
		title={stepStrip(START_STEP_WORDS.you.label, stepNumber("you"), START_STEPS.length)}
		people={scene}
		onOpen={() => (startYou.sheetOpen = true)}
	/>
{/snippet}
{#snippet form()}
	<YouStep
		{people}
		{asOf}
		{editable}
		refusal={startYou.refusal}
		onName={(id, name) => startYou.change(people, id, { name })}
		onGender={(id, gender) => startYou.setGender(people, id, gender)}
		onBorn={(id, year, month) => startYou.change(people, id, { born: bornIn(year, month) })}
		onLife={(id, age) => startYou.setLife(people, id, age)}
		onRelation={(id, relation) => startYou.change(people, id, { relation })}
		onAddPartner={() => startYou.addPartner(people, asOf)}
		onAddDependent={(relation) => startYou.addDependent(people, relation, asOf)}
		onRemove={(id) => startYou.remove(people, id)}
		onNext={save}
	/>
{/snippet}
{#snippet primary()}
	{#if editable}
		<button type="button" class={PRIMARY} disabled={editSession.busy} onclick={save}>
			{editSession.busy ? W.saving : START_STEP_WORDS.you.nextLabel}
		</button>
	{/if}
{/snippet}

{#if plans !== null}
	<div class="mx-auto max-w-xl px-6 py-12">
		<ReadView read={plans} label="Plans">{#snippet children()}{/snippet}</ReadView>
	</div>
{:else if state.status === "ready" && access === "blocked"}
	<StartBlocked />
{:else if state.status === "ready"}
	<StartStepLayout step="you" {editable} {done} {picture} {strip} primary={primary}>
		{@render form()}
	</StartStepLayout>
	<Drawer
		open={startYou.sheetOpen}
		title={W.pictureSheet}
		onClose={() => (startYou.sheetOpen = false)}
	>
		<Scene people={scene} />
	</Drawer>
{:else if state.status === "loading"}
	<div class="grid min-h-dvh place-items-center px-6">
		<p role="status" class="text-muted-foreground">{W.reading}</p>
	</div>
{:else}
	<div class="grid min-h-dvh place-items-center px-6">
		<p role="alert" class="text-muted-foreground">{W.unreadable}</p>
	</div>
{/if}
