<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import { currentSnapshot } from "../../client/snapshot.svelte.js"
import { startEditable, startSession } from "../../client/start.svelte.js"
import { startAccess } from "../../lib/view/start/route"
import { ledgerPath } from "../../lib/view/start/welcome"
import { START_WORDS as W } from "../../lib/view/start/words"
import StartBlocked from "../start/StartBlocked.svelte"
import WelcomeScreen from "../start/WelcomeScreen.svelte"

const state = $derived(currentSnapshot())
const editable = $derived(startEditable())
const access = $derived(state.status === "ready" ? startAccess(state.snapshot, editable) : null)
</script>

{#if state.status === "ready" && access === "blocked"}
	<StartBlocked />
{:else if state.status === "ready"}
	<WelcomeScreen
		path={ledgerPath(state.snapshot)}
		{editable}
		busy={editSession.busy}
		refusal={startSession.refusal}
		onStart={() => void startSession.createLedger()}
	/>
{:else if state.status === "loading"}
	<div class="grid min-h-dvh place-items-center px-6">
		<p role="status" class="text-muted-foreground">{W.reading}</p>
	</div>
{:else}
	<div class="grid min-h-dvh place-items-center px-6">
		<p role="alert" class="text-muted-foreground">{W.unreadable}</p>
	</div>
{/if}
