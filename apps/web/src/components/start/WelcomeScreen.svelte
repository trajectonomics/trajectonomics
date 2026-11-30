<script lang="ts">
import type { Refusal } from "../../lib/view/start/refusal"
import { START_WORDS as W } from "../../lib/view/start/words"
import { PRIMARY } from "../guided/styles"
import Mascot from "../ui/Mascot.svelte"
import RefusalNote from "./RefusalNote.svelte"
import SavingOff from "./SavingOff.svelte"

interface Props {
	/** Where the ledger will live, or null when it already exists or the read states no path. */
	path: string | null
	/** Whether this page may run the create-ledger Edit. */
	editable: boolean
	/** Whether the Edit is in flight. */
	busy: boolean
	/** The CLI's refusal of the Edit, or the page's own. */
	refusal: Refusal | null
	onStart: () => void
}

let { path, editable, busy, refusal, onStart }: Props = $props()
</script>

<div class="max-w-xl space-y-5">
	<Mascot pose="hello" size="sm" eager />
	<p class="text-lg text-muted-foreground">{W.welcomeSentence}</p>
	<ol aria-label={W.whatComesNext} class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
		{#each W.welcomeSteps as step, index (step)}
			<li class="flex items-center gap-2">
				<span
					aria-hidden="true"
					class="grid size-5 place-items-center rounded-full bg-accent-soft text-xs font-medium text-accent"
					>{index + 1}</span
				>
				<span>{step}</span>
				{#if index < W.welcomeSteps.length - 1}
					<span aria-hidden="true" class="text-muted-foreground">→</span>
				{/if}
			</li>
		{/each}
	</ol>
	<p class="text-sm text-muted-foreground">{W.duration}</p>
	{#if refusal !== null}<RefusalNote {refusal} />{/if}
	<div class="flex flex-wrap items-center gap-3">
		<button type="button" class={PRIMARY} disabled={!editable || busy} onclick={onStart}
			>{W.start}</button
		>
		{#if busy}<p role="status" class="text-sm text-muted-foreground">{W.settingUp}</p>{/if}
	</div>
	{#if !editable}<SavingOff />{/if}
	{#if path !== null}
		<p class="text-xs text-muted-foreground">
			{W.stays} <code class="wrap-anywhere">{path}</code>.
		</p>
		<details class="text-sm text-muted-foreground">
			<summary class="cursor-pointer">{W.terminal}</summary>
			<p class="mt-2">{W.reads} <code class="wrap-anywhere">{path}</code>.</p>
			<p class="mt-2">
				{W.elsewhere} <code class="wrap-anywhere">TRAJ_HOME</code>
				{W.folder}
			</p>
		</details>
	{/if}
</div>
