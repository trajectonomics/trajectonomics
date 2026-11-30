<script lang="ts">
import { editSession } from "../../client/edit.svelte.js"
import { startEditable, startSession } from "../../client/start.svelte.js"
import { ledgerPath } from "../../lib/view/start/welcome"
import { START_WORDS as W } from "../../lib/view/start/words"
import WelcomeScreen from "../start/WelcomeScreen.svelte"
import PageShell from "../ui/PageShell.svelte"
</script>

<PageShell title={W.welcomeTitle}>
	{#snippet children(snapshot)}
		<WelcomeScreen
			path={ledgerPath(snapshot)}
			editable={startEditable()}
			busy={editSession.busy}
			refusal={startSession.refusal}
			onStart={() => void startSession.createLedger()}
		/>
	{/snippet}
</PageShell>
