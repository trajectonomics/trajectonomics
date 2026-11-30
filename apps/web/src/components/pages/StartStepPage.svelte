<script lang="ts">
import { currentSnapshot } from "../../client/snapshot.svelte.js"
import { startEditable } from "../../client/start.svelte.js"
import { doneSteps, startAccess } from "../../lib/view/start/route"
import type { StartStep } from "../../lib/view/start/steps"
import { START_WORDS as W } from "../../lib/view/start/words"
import StartBlocked from "../start/StartBlocked.svelte"
import StartStepLayout from "../start/StartStepLayout.svelte"
import ReadView from "../ui/ReadView.svelte"

interface Props {
	/** The step this page asks. */
	step: StartStep
}

let { step }: Props = $props()
const state = $derived(currentSnapshot())
const editable = $derived(startEditable())
const access = $derived(state.status === "ready" ? startAccess(state.snapshot, editable) : null)
const done = $derived(state.status === "ready" ? doneSteps(state.snapshot) : [])
const plans = $derived(
	state.status === "ready" && state.snapshot.reads.scenarios.ok === false
		? state.snapshot.reads.scenarios
		: null,
)
</script>

{#if plans !== null}
	<div class="mx-auto max-w-xl px-6 py-12">
		<ReadView read={plans} label="Plans">{#snippet children()}{/snippet}</ReadView>
	</div>
{:else if state.status === "ready" && access === "blocked"}
	<StartBlocked />
{:else if state.status === "ready"}
	<StartStepLayout {step} {editable} {done} />
{:else if state.status === "loading"}
	<div class="grid min-h-dvh place-items-center px-6">
		<p role="status" class="text-muted-foreground">{W.reading}</p>
	</div>
{:else}
	<div class="grid min-h-dvh place-items-center px-6">
		<p role="alert" class="text-muted-foreground">{W.unreadable}</p>
	</div>
{/if}
