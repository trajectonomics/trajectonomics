<script lang="ts">
import type { CategoryChange } from "../../client/start-spend-actions"
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { SpendCategoryRow } from "../../lib/view/start/spend"
import { START_WORDS as W } from "../../lib/view/start/words"
import SpendCategoryRowView from "./SpendCategoryRow.svelte"

interface Props {
	categories: readonly SpendCategoryRow[]
	hasPartner: boolean
	holderName: string
	partnerName: string
	problems: ReadonlyMap<string, string>
	refusal: SetupRefusal | null
	editable: boolean
	onCategory: (name: string, change: CategoryChange) => void
}

let {
	categories,
	hasPartner,
	holderName,
	partnerName,
	problems,
	refusal,
	editable,
	onCategory,
}: Props = $props()
</script>

<!-- The seven monthly categories, in the order the design asks them. -->
<fieldset class="space-y-4 rounded-lg border border-border p-4">
	<legend class="px-1 text-sm font-semibold">{W.eachMonth}</legend>
	{#each categories as row, index (row.name)}
		<SpendCategoryRowView
			id="spend-cat-{index}"
			{row}
			{hasPartner}
			{holderName}
			{partnerName}
			problem={row.id === null ? null : (problems.get(row.id) ?? null)}
			refusal={row.id !== null && refusal?.row === row.id ? refusal : null}
			{editable}
			onChange={(change) => onCategory(row.name, change)}
		/>
	{/each}
</fieldset>
