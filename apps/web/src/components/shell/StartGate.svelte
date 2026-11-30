<script lang="ts">
import type { Snippet } from "svelte"
import { goto } from "$app/navigation"
import { navigating } from "$app/state"
import { currentPathname, currentSearch } from "../../client/location.svelte.js"
import { currentSnapshot } from "../../client/snapshot.svelte.js"
import { startEditable, startSession } from "../../client/start.svelte.js"
import { withSearch } from "../../lib/view/links"
import { routePath } from "../../lib/view/routes"
import { START_ACCOUNTS_PATH, startRedirect } from "../../lib/view/start/route"

interface Props {
	children: Snippet
}

let { children }: Props = $props()
const path = $derived(routePath(currentPathname()))
const state = $derived(currentSnapshot())
const target = $derived(
	startRedirect({
		snapshot: state.status === "ready" ? state.snapshot : null,
		path,
		editable: startEditable(),
		accountsSeen: startSession.accountsSeen,
	}),
)

// Accounts is marked seen as it is shown, so Home bounces there once; a target moves the address without adding a visit.
$effect(() => {
	if (target === null) {
		if (path === START_ACCOUNTS_PATH && state.status === "ready") startSession.accountsSeen = true
		return
	}
	if (navigating.to === null) void goto(withSearch(target, currentSearch()), { replace: true })
})
</script>

{#if target === null}
	{@render children()}
{:else}
	<p role="status" class="text-muted-foreground">Loading…</p>
{/if}
