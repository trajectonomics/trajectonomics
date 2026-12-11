<script lang="ts">
import "../styles/global.css"
import type { Snippet } from "svelte"
import { page } from "$app/state"
import { editSession } from "../client/edit.svelte.js"
import { loadSnapshot } from "../client/snapshot.svelte.js"
import AppShell from "../components/shell/AppShell.svelte"
import StartGate from "../components/shell/StartGate.svelte"
import StaleNotice from "../components/ui/StaleNotice.svelte"
import {
	documentTitle,
	errorTitle,
	FULL_PAGE_PATHS,
	pageTitle,
	routePath,
} from "../lib/view/routes"
import { isDemo } from "../lib/view/snapshot-url"

let { children, notice }: { children: Snippet; notice?: Snippet } = $props()
// The tab's title: the page's heading, or the error's own, then the product's name.
const title = $derived(
	documentTitle(page.error ? errorTitle(page.status) : pageTitle(page.url.pathname)),
)
// The first run's screens draw full page: no sidebar, no top bar and no footer (web ADR 0053).
const fullPage = $derived(FULL_PAGE_PATHS(routePath(page.url.pathname)))

// The Snapshot follows the address; the loader reads each file once, so a page change costs nothing.
$effect(() => {
	loadSnapshot(page.url.search)
})

// The token is asked for once per visit, and not at all for the Demo snapshot.
$effect(() => {
	if (!isDemo(page.url.search)) void editSession.open()
})
</script>

<svelte:head><title>{title}</title></svelte:head>

{#if fullPage}
	<main class="min-h-dvh">
		{#if notice}{@render notice()}{/if}
		<!-- A Welcome write that landed but could not be re-read says so here too, not only under the shell. -->
		{#if editSession.savedUnread}
			<div class="px-4 pt-4 sm:px-6 print:hidden"><StaleNotice shows="landed" /></div>
		{/if}
		<StartGate>{@render children()}</StartGate>
	</main>
{:else}
	<AppShell {notice}>{@render children()}</AppShell>
{/if}
