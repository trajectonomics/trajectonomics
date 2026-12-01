<script lang="ts">
import type { HaveChange } from "../../client/start-have-actions"
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { HaveAnswers, HaveRowProblems } from "../../lib/view/start/have"
import type { TileId } from "../../lib/view/start/tiles"
import { START_WORDS as W } from "../../lib/view/start/words"
import type { SetupOwner } from "../../lib/view/start/you"
import { HINT } from "../guided/styles"
import FormRefusal from "./FormRefusal.svelte"
import HaveListed from "./HaveListed.svelte"
import HaveNext from "./HaveNext.svelte"
import HaveRows from "./HaveRows.svelte"

interface Props {
	answers: HaveAnswers
	hasPartner: boolean
	holderName: string
	partnerName: string
	problems: ReadonlyMap<string, HaveRowProblems>
	/** What the last Next was refused with, shown on its row or above the primary. */
	refusal: SetupRefusal | null
	/** A refusal no drawn row names, shown above the primary. */
	refusalAbove: SetupRefusal | null
	editable: boolean
	/** Whether a write is in flight, which disables Next. */
	busy: boolean
	/** Why Next is off, shown above it; null while it works. */
	blocked: string | null
	/** The Next button's words: the Tax step only with an income. */
	nextLabel: string
	/** The path Skip opens without writing. */
	skipHref: string
	onOwner: (id: string, owner: SetupOwner) => void
	onAdd: (tile: TileId) => string
	onRow: (key: string, change: HaveChange) => void
	onRemove: (key: string) => void
	onNext: () => void
}

let {
	answers,
	hasPartner,
	holderName,
	partnerName,
	problems,
	refusal,
	refusalAbove,
	editable,
	busy,
	blocked,
	nextLabel,
	skipHref,
	onOwner,
	onAdd,
	onRow,
	onRemove,
	onNext,
}: Props = $props()
</script>

<form
	class="space-y-6"
	onsubmit={(event) => {
		event.preventDefault()
		onNext()
	}}
>
	<p class={HINT}>{W.haveSubtitle}</p>
	<HaveListed
		rows={answers.listed}
		{hasPartner}
		{holderName}
		{partnerName}
		refusal={refusal}
		{editable}
		{onOwner}
	/>
	<HaveRows
		rows={answers.rows}
		{hasPartner}
		{holderName}
		{partnerName}
		{problems}
		{refusal}
		{editable}
		{onAdd}
		{onRow}
		{onRemove}
	/>
	{#if refusalAbove !== null}
		<FormRefusal refusal={refusalAbove} />
	{/if}
	<p class="text-xs text-muted-foreground">{W.nextSaves}</p>
	<HaveNext {editable} {busy} {blocked} {nextLabel} {skipHref} />
</form>
