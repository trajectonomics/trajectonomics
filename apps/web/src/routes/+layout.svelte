<script lang="ts">
import "../styles/global.css"
import mark from "@trajectonomics/brand/current/logo/mark.svg?raw"
import type { Snippet } from "svelte"
import { page } from "$app/state"
import { editSession } from "../client/edit.svelte.js"
import { preferences } from "../client/preferences.svelte.js"
import { queryParam } from "../client/query-param.svelte.js"
import { selectPlan } from "../client/select-plan.svelte.js"
import { shellPanels } from "../client/shell.svelte.js"
import { spanControlFor } from "../client/shell-span.svelte.js"
import { currentSnapshot, loadSnapshot } from "../client/snapshot.svelte.js"
import { viewingMenuFor } from "../client/viewing-date.svelte.js"
import { whatIfSession } from "../client/what-if.svelte.js"
import PlanDrawer from "../components/plans/PlanDrawer.svelte"
import { brandArtwork } from "../components/shell/brand-artwork"
import PrintHeader from "../components/shell/PrintHeader.svelte"
import ShellTopBar from "../components/shell/ShellTopBar.svelte"
import SideNavigation from "../components/shell/SideNavigation.svelte"
import DroppedAnchorsNotice from "../components/ui/DroppedAnchorsNotice.svelte"
import StaleNotice from "../components/ui/StaleNotice.svelte"
import WhatIfBar from "../components/what-if/WhatIfBar.svelte"
import { yearStartFor } from "../lib/view/cashflow/year-start"
import { printHeadingFor } from "../lib/view/print-header"
import { documentTitle, errorTitle, navPath, pageTitle, routePath } from "../lib/view/routes"
import { shellNav } from "../lib/view/shell/nav"
import { isDemo } from "../lib/view/snapshot-url"
import { spanOf } from "../lib/view/viewing-date/span"

let { children }: { children: Snippet } = $props()
const artwork = brandArtwork(mark)
// The tab's title: the page's heading, or the error's own, then the product's name.
const title = $derived(
	documentTitle(page.error ? errorTitle(page.status) : pageTitle(page.url.pathname)),
)
// What the Snapshot says of each plan, for the plan switcher and the page list in the navigation.
const nav = $derived(
	shellNav(currentSnapshot(), queryParam("scenario", ""), page.url.search, editSession.token),
)

// The span and the Reporting-year start come from the address and the viewer's setting (web ADR 0047).
const span = $derived(spanOf(queryParam("span", "")))
const yearStart = $derived(yearStartFor(page.url.search, preferences.yearStart).yearStart)
const spanControl = $derived(spanControlFor(routePath(page.url.pathname), queryParam("span", "")))
const viewing = $derived(
	viewingMenuFor(currentSnapshot(), page.url.pathname, nav.selected, span, yearStart),
)

// Every printed page opens with the plan, the As-of date, the terms and the span's viewing words.
const printed = $derived(
	printHeadingFor(
		currentSnapshot(),
		nav.selected,
		queryParam("terms", "both"),
		whatIfSession.lensFor(nav.selected) !== null,
		routePath(page.url.pathname),
		queryParam("at", ""),
		span,
		yearStart,
	),
)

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

<SideNavigation
	brand={artwork}
	current={navPath(page.url.pathname)}
	planDocument={nav.planDocument}
	milestones={nav.milestones}
	cashflow={nav.cashflow}
/>
<PlanDrawer />
<!-- While the menu drawer is open on a narrow screen, the page behind it is inert: Tab stays in the drawer. -->
<div inert={shellPanels.menu} class="flex min-h-screen min-w-0 flex-1 flex-col print:pl-0 lg:pl-60">
	<ShellTopBar
		names={nav.names}
		selected={nav.selected}
		onPlan={selectPlan}
		editable={nav.editable}
		rows={nav.rows}
		{viewing}
		{spanControl}
	/>
	<WhatIfBar />
	<main class="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8 print:px-0">
		<PrintHeader heading={printed} />
		{#if editSession.savedUnread}<div class="mb-6 print:hidden"><StaleNotice shows="landed" /></div>{/if}
		<DroppedAnchorsNotice />
		{@render children()}
	</main>
	<footer class="border-t border-border">
		<p class="mx-auto w-full max-w-6xl px-4 py-4 text-sm text-muted-foreground sm:px-6">
			Every figure is a traj result. The Dashboard computes nothing.
		</p>
	</footer>
</div>
