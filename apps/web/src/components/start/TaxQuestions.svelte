<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { TaxModel } from "../../lib/view/start/tax-types"
import { START_WORDS as W } from "../../lib/view/start/words"
import { HINT } from "../guided/styles"
import RefusalNote from "./RefusalNote.svelte"

interface Props {
	/** The page model: which questions the household shows. */
	model: TaxModel
	editable: boolean
	/** The refusal the filing field shows, when the CLI named it. */
	refusal: SetupRefusal | null
	onMarried: (married: boolean) => void
	onFiling: (filing: "separate" | "joint") => void
}

let { model, editable, refusal, onMarried, onFiling }: Props = $props()
const CHIP =
	"rounded-md border px-3 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"

function chipClass(selected: boolean): string {
	return `${CHIP} ${selected ? "border-primary font-medium text-primary" : "border-border text-muted-foreground hover:text-foreground"}`
}
</script>

<p class={HINT}>{W.taxSubtitle}</p>
{#if model.showMarried}
	<fieldset class="space-y-2">
		<legend id="tax-married" class="text-sm font-semibold">{W.taxMarriedQuestion}</legend>
		<div class="flex flex-wrap gap-2" role="group" aria-labelledby="tax-married">
			<button
				type="button"
				disabled={!editable}
				aria-pressed={!model.married}
				class={chipClass(!model.married)}
				onclick={() => onMarried(false)}>{W.taxNotMarried}</button
			>
			<button
				type="button"
				disabled={!editable}
				aria-pressed={model.married}
				class={chipClass(model.married)}
				onclick={() => onMarried(true)}>{W.taxMarried}</button
			>
		</div>
		<p class={HINT}>{W.taxMarriedHint}</p>
	</fieldset>
{/if}
{#if model.ownReturns}<p class="text-sm">{W.taxOwnReturns}</p>{/if}
{#if model.spouseLine !== null}<p class="text-sm">{model.spouseLine}</p>{/if}
{#if model.showFiling}
	<fieldset class="space-y-2">
		<legend id="tax-filing" class="text-sm font-semibold">{W.taxFilingQuestion}</legend>
		<div class="flex flex-wrap items-start gap-3" role="group" aria-labelledby="tax-filing">
			<button
				type="button"
				disabled={!editable}
				aria-pressed={model.filing === "separate"}
				class={chipClass(model.filing === "separate")}
				onclick={() => onFiling("separate")}
			>
				<span class="block">{W.taxSeparately}</span>
				<span class="mt-1 block max-w-56 text-left text-xs font-normal whitespace-normal"
					>{W.taxSeparatelyHint}</span
				>
			</button>
			<button
				type="button"
				disabled={!editable}
				aria-pressed={model.filing === "joint"}
				class={chipClass(model.filing === "joint")}
				onclick={() => onFiling("joint")}
			>
				<span class="block">{W.taxTogether}</span>
				<span class="mt-1 block max-w-56 text-left text-xs font-normal whitespace-normal"
					>{W.taxTogetherHint}</span
				>
			</button>
		</div>
		{#if refusal !== null}<RefusalNote refusal={refusal} />{/if}
	</fieldset>
{/if}
