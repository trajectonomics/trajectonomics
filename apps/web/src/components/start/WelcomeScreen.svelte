<script lang="ts">
import type { Refusal } from "../../lib/view/start/refusal"
import { stepPath } from "../../lib/view/start/steps"
import { START_WORDS as W } from "../../lib/view/start/words"
import { PRIMARY } from "../guided/styles"
import Mascot from "../ui/Mascot.svelte"
import SiteLink from "../ui/SiteLink.svelte"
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

<!-- Welcome (design A): one heading, one duration line and one Start, on a page with no shell around it. -->
<div class="mx-auto flex min-h-dvh max-w-2xl flex-col justify-center gap-6 px-6 py-12">
	<Mascot pose="wave" size="lg" eager />
	<header>
		<h1 class="text-4xl font-semibold tracking-tight">{W.welcomeHeading}</h1>
	</header>
	<p class="text-lg text-muted-foreground">{W.welcomeSentence}</p>
	{#if refusal !== null}<RefusalNote {refusal} />{/if}
	<div class="flex flex-wrap items-center gap-3">
		<button type="button" class={PRIMARY} disabled={!editable || busy} onclick={onStart}
			>{W.start}</button
		>
		{#if !editable}
			<SiteLink
				href={stepPath("you")}
				class="text-sm text-muted-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
				>See the steps</SiteLink
			>
		{/if}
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
