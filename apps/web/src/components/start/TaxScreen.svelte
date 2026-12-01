<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import { startAnswersOf } from "../../client/setup-retry.svelte.js"
import { startTax } from "../../client/start-tax.svelte.js"
import { setClaim, setExtra, setFiling, setKind, setMarried } from "../../client/start-tax-actions"
import { taxFigureShown } from "../../client/start-tax-answers"
import { focusTaxChange } from "../../client/start-tax-focus"
import type { Snapshot } from "../../lib/contract"
import { isTaxed, setupPlan } from "../../lib/view/start/setup"
import {
	START_STEP_WORDS,
	START_STEPS,
	type StartStep,
	stepNumber,
} from "../../lib/view/start/steps"
import { taxFigure } from "../../lib/view/start/tax-figure"
import { taxFieldId, taxRefusalAbove } from "../../lib/view/start/tax-refusal"
import { taxScene } from "../../lib/view/start/tax-scene"
import { TAX_WORDS } from "../../lib/view/start/tax-words"
import { stepStrip } from "../../lib/view/start/words"
import { scenePeople } from "../../lib/view/start/you-scene"
import StartStepLayout from "./StartStepLayout.svelte"
import Strip from "./Strip.svelte"
import TaxPictureSheet from "./TaxPictureSheet.svelte"
import TaxScene from "./TaxScene.svelte"
import TaxStep from "./TaxStep.svelte"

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
const model = $derived(startTax.modelOf(snapshot))
const adults = $derived(
	scenePeople(body.people, body.people, snapshot.params.asOf).filter(
		(person) => person.role !== "dependent",
	),
)
const figure = $derived(taxFigureShown(startTax, snapshot) ? taxFigure(snapshot, model) : null)
const scene = $derived(taxScene(model, adults, figure))
const refusal = $derived(startTax.refusal)
const refusalAt = $derived(
	refusal?.row === null || refusal?.row === undefined
		? null
		: taxFieldId(model, refusal.row, refusal.persons ?? []),
)
const refusalAbove = $derived(taxRefusalAbove(model, refusal))
const plan = $derived(setupPlan(snapshot))
const showSkip = $derived(plan === null || !isTaxed(plan))

function save(): void {
	void startTax.save(snapshot)
}
</script>

{#snippet picture()}
	<TaxScene {scene} />
{/snippet}
{#snippet strip()}
	<Strip
		title={stepStrip(START_STEP_WORDS.tax.label, stepNumber("tax"), START_STEPS.length)}
		note={figure?.short ?? (model.hasIncome ? TAX_WORDS.taxStripAfterNext : null)}
		people={adults}
		onOpen={() => (startTax.sheetOpen = true)}
	/>
{/snippet}
{#snippet form()}
	<TaxStep
		{model}
		{editable}
		busy={editSession.busy}
		problems={startTax.problems}
		refusal={refusal ?? null}
		{refusalAt}
		{refusalAbove}
		{showSkip}
		onMarried={(married) => setMarried(startTax, snapshot, married)}
		onFiling={(filing) => setFiling(startTax, snapshot, filing)}
		onKind={(flow: string, kind: string) => {
			setKind(startTax, snapshot, flow, kind)
			void focusTaxChange(flow)
		}}
		onClaim={(person: string, key: string, value: string) =>
			setClaim(startTax, snapshot, person, key, value)}
		onExtra={(key: string, value: string) => setExtra(startTax, snapshot, key, value)}
		onNext={save}
	/>
{/snippet}

<StartStepLayout step="tax" {editable} {done} {picture} {strip} primary={null}>
	{@render form()}
</StartStepLayout>
<TaxPictureSheet {scene} />
