<script lang="ts">
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import { fallbackName } from "../../lib/view/start/avatar"
import { START_WORDS as W } from "../../lib/view/start/words"
import { type PotDraft, typedAmount } from "../../lib/view/start/work"
import type { SetupPerson } from "../../lib/view/start/you"
import { INPUT, LABEL, PROBLEM } from "../guided/styles"
import RefusalNote from "./RefusalNote.svelte"

interface Props {
	/** The people, whose two adults the pot belongs to. */
	people: readonly SetupPerson[]
	/** The choice the form holds: all together, or one pot each adult pays into. */
	mode: "together" | "separate"
	/** One amount per adult, as the form holds them. */
	pot: readonly PotDraft[]
	problems: ReadonlyMap<string, string>
	/** What the last Next was refused with, whose `pot-<person>` row this form shows under its amount. */
	refusal: SetupRefusal | null
	editable: boolean
	onMode: (mode: "together" | "separate") => void
	onAmount: (person: string, amount: string) => void
}

let { people, mode, pot, problems, refusal, editable, onMode, onAmount }: Props = $props()
const CHIP =
	"rounded-md border px-3 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
const adults = $derived(people.filter((person) => person.role !== "dependent"))

/** The rows the separate pot shows, one per adult, named as their block is. */
const rows = $derived(
	adults.map((person) => ({
		id: person.id,
		name: person.name.trim() === "" ? fallbackName(person) : person.name.trim(),
		amount: pot.find((entry) => entry.person === person.id)?.amount ?? "",
	})),
)

function chipClass(selected: boolean): string {
	return `${CHIP} ${selected ? "border-primary font-medium text-primary" : "border-border text-muted-foreground hover:text-foreground"}`
}
</script>

<!-- How the two share money: all together sends no pot, each our own draws one amount per adult. -->
<fieldset class="space-y-3 rounded-lg border border-border p-4">
	<legend id="work-pot-question" class="px-1 text-sm font-semibold">{W.shareMoney}</legend>
	<div class="flex flex-wrap gap-2" role="group" aria-labelledby="work-pot-question">
		<button
			type="button"
			disabled={!editable}
			aria-pressed={mode === "together"}
			class={chipClass(mode === "together")}
			onclick={() => onMode("together")}>{W.allTogether}</button
		>
		<button
			type="button"
			disabled={!editable}
			aria-pressed={mode === "separate"}
			class={chipClass(mode === "separate")}
			onclick={() => onMode("separate")}>{W.eachOwn}</button
		>
	</div>
	{#if mode === "separate"}
		{#each rows as row (row.id)}
			{@const rowRefusal =
				refusal !== null && (refusal.row === `pot-${row.id}` || refusal.row === row.id)
					? refusal
					: null}
			<div class="space-y-1.5">
				<div class="flex flex-wrap items-center gap-2">
					<label for="work-pot-{row.id}" class={LABEL}>{row.name} {W.putsIn}</label>
					<div class="w-32">
						<input
							id="work-pot-{row.id}"
							class={INPUT}
							inputmode="decimal"
							placeholder={W.amountExample}
							disabled={!editable}
							aria-describedby={problems.has(`pot-${row.id}`) || rowRefusal !== null
								? `work-pot-${row.id}-problem`
								: undefined}
							value={row.amount}
							oninput={(event) =>
								onAmount(row.id, typedAmount(event.currentTarget.value))}
						/>
					</div>
					<span class="text-sm text-muted-foreground">{W.eachMonth}</span>
				</div>
				{#if rowRefusal !== null}
					<RefusalNote id="work-pot-{row.id}-problem" refusal={rowRefusal} />
				{:else if problems.has(`pot-${row.id}`)}
					<p id="work-pot-{row.id}-problem" role="alert" class={PROBLEM}
						>{problems.get(`pot-${row.id}`)}</p
					>
				{/if}
			</div>
		{/each}
	{/if}
</fieldset>
