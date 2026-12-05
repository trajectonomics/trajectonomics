<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import { startAnswersOf } from "../../client/setup-retry.svelte.js"
import { startHave } from "../../client/start-have.svelte.js"
import {
	addHaveRow,
	removeHaveRow,
	setHaveOwner,
	setHaveRow,
} from "../../client/start-have-actions"
import { haveChanged } from "../../client/start-have-answers"
import type { Snapshot } from "../../lib/contract"
import { accountsUnknown, accountsView } from "../../lib/view/start/accounts"
import { displayName } from "../../lib/view/start/avatar"
import { haveNextPath } from "../../lib/view/start/have"
import { refusalAboveOf } from "../../lib/view/start/have-refusal"
import { haveScene } from "../../lib/view/start/have-scene"
import { haveNextLabel } from "../../lib/view/start/have-words"
import { type StartStep } from "../../lib/view/start/steps"
import { START_WORDS as W } from "../../lib/view/start/words"
import { scenePeople } from "../../lib/view/start/you-scene"
import ReadView from "../ui/ReadView.svelte"
import HavePictureSheet from "./HavePictureSheet.svelte"
import HaveScene from "./HaveScene.svelte"
import HaveStep from "./HaveStep.svelte"
import HaveStrip from "./HaveStrip.svelte"
import StartStepLayout from "./StartStepLayout.svelte"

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
const people = $derived(body.people)
const adults = $derived(
	scenePeople(people, people, snapshot.params.asOf).filter((person) => person.role !== "dependent"),
)
const answers = $derived(startHave.answersOf(snapshot))
const view = $derived(accountsView(snapshot))
const changed = $derived(haveChanged(startHave, snapshot))
const hasPartner = $derived(people.some((person) => person.role === "partner"))
const refusalAbove = $derived(refusalAboveOf(startHave.refusal, answers))
const holder = $derived(people.find((person) => person.role === "holder"))
const partner = $derived(people.find((person) => person.role === "partner"))
const holderName = $derived(holder === undefined ? "" : displayName(holder))
const partnerName = $derived(partner === undefined ? "" : displayName(partner))
const names = $derived({ me: holderName, partner: partnerName })
const scene = $derived(haveScene(answers, view.total, changed, hasPartner, names))
const hasIncome = $derived(body.incomes.length > 0)
const nextPath = $derived(haveNextPath(hasIncome))
const blocked = $derived(accountsUnknown(snapshot) ? W.accountsUnknown : null)

function save(): void {
	void startHave.save(snapshot)
}
</script>

{#snippet picture()}
	<HaveScene {scene} people={adults} top />
{/snippet}
{#snippet strip()}
	<HaveStrip {scene} people={adults} />
{/snippet}
{#snippet form()}
	{#if view.accountsFailure !== null}
		<ReadView read={view.accountsFailure} label={W.yourAccounts}>
			{#snippet children()}{/snippet}
		</ReadView>
	{/if}
	<HaveStep
		{answers}
		{hasPartner}
		{holderName}
		{partnerName}
		problems={startHave.problems}
		refusal={startHave.refusal}
		{refusalAbove}
		{editable}
		busy={editSession.busy}
		{blocked}
		nextLabel={haveNextLabel(hasIncome)}
		skipHref={nextPath}
		onOwner={(id: string, owner) => setHaveOwner(startHave, snapshot, id, owner)}
		onAdd={(tile) => addHaveRow(startHave, snapshot, tile)}
		onRow={(key: string, change) => setHaveRow(startHave, snapshot, key, change)}
		onRemove={(key: string) => removeHaveRow(startHave, snapshot, key)}
		onNext={save}
	/>
{/snippet}

<StartStepLayout step="have" {editable} {done} {picture} {strip} primary={null}>
	{@render form()}
</StartStepLayout>
<HavePictureSheet {scene} people={adults} />
