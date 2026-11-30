<script lang="ts">
import type { Snippet } from "svelte"
import { goto } from "$app/navigation"
import { navigating } from "$app/state"
import { visibleAddress } from "../../client/location.svelte.js"
import { currentSnapshot } from "../../client/snapshot.svelte.js"
import { startEditable, startSession } from "../../client/start.svelte.js"
import { withSearch } from "../../lib/view/links"
import { routePath } from "../../lib/view/routes"
import { START_PATH, startRedirect } from "../../lib/view/start/route"

interface Props {
	children: Snippet
}

let { children }: Props = $props()
const path = $derived(routePath(visibleAddress().pathname))
const state = $derived(currentSnapshot())
const target = $derived(
	startRedirect({
		snapshot: state.status === "ready" ? state.snapshot : null,
		path,
		editable: startEditable(),
		resumeSeen: startSession.resumeSeen,
	}),
)

// The setup is marked seen as it is shown, so Home follows its resume rule once; a target replaces the address.
$effect(() => {
	if (target !== null) {
		startSession.resumeSeen = true
		if (navigating.to === null) {
			void goto(withSearch(target, visibleAddress().search), { replace: true })
		}
		return
	}
	if (state.status === "ready" && path.startsWith(START_PATH)) startSession.resumeSeen = true
})
</script>

{#if target === null}
	{@render children()}
{:else}
	<p role="status" class="text-muted-foreground">Loading…</p>
{/if}
