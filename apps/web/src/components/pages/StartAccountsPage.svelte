<script lang="ts">
import { START_WORDS as W } from "../../lib/view/start/words"
import AccountsScreen from "../start/AccountsScreen.svelte"
import PageShell from "../ui/PageShell.svelte"
</script>

<PageShell title={W.accountsTitle}>
	{#snippet children(snapshot)}
		<AccountsScreen {snapshot} />
	{/snippet}
</PageShell>
