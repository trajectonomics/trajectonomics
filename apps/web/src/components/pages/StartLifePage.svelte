<script lang="ts">
import { currentSnapshot } from "../../client/snapshot.svelte.js"
import { startEditable } from "../../client/start.svelte.js"
import { startAccess } from "../../lib/view/start/route"
import { START_WORDS as W } from "../../lib/view/start/words"
import LifeScreen from "../start/LifeScreen.svelte"
import StartBlocked from "../start/StartBlocked.svelte"

const state = $derived(currentSnapshot())
const editable = $derived(startEditable())
const access = $derived(state.status === "ready" ? startAccess(state.snapshot, editable) : null)
</script>

{#if state.status === "ready" && access === "blocked"}
	<StartBlocked />
{:else if state.status === "ready"}
	<LifeScreen snapshot={state.snapshot} {editable} />
{:else if state.status === "loading"}
	<div class="grid min-h-dvh place-items-center px-6">
		<p role="status" class="text-muted-foreground">{W.reading}</p>
	</div>
{:else}
	<div class="grid min-h-dvh place-items-center px-6">
		<p role="alert" class="text-muted-foreground">{W.unreadable}</p>
	</div>
{/if}
