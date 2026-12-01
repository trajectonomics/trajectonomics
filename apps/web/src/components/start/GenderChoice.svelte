<script lang="ts">
import { START_WORDS as W } from "../../lib/view/start/words"

interface Props {
	/** The group's id prefix, which names each button's group. */
	id: string
	/** The gender the person stated, or undefined for not listed. */
	gender: "woman" | "man" | undefined
	/** Whether the form may write. */
	editable: boolean
	onGender: (gender: "woman" | "man" | undefined) => void
}

let { id, gender, editable, onGender }: Props = $props()
const GENDERS = [
	{ value: "woman" as const, label: W.woman },
	{ value: "man" as const, label: W.man },
	{ value: undefined, label: W.notListed },
]
const CHIP =
	"rounded-md border px-3 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"

function chipClass(selected: boolean): string {
	return `${CHIP} ${selected ? "border-primary font-medium text-primary" : "border-border text-muted-foreground hover:text-foreground"}`
}
</script>

<!-- The three answers the design's "You are" chips offer; none is "not listed", which draws the neutral body. -->
<div class="space-y-1.5">
	<p id="{id}-you-are" class="block text-sm font-medium text-foreground">{id === "you-me" ? W.youAre : W.theyAre}</p>
	<div class="flex flex-wrap gap-2" role="group" aria-labelledby="{id}-you-are">
		{#each GENDERS as choice (choice.label)}
			<button
				type="button"
				disabled={!editable}
				aria-pressed={gender === choice.value}
				class={chipClass(gender === choice.value)}
				onclick={() => onGender(choice.value)}
			>
				{choice.label}
			</button>
		{/each}
	</div>
</div>
