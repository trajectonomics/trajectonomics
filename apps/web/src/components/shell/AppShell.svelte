<script lang="ts">
import mark from "@trajectonomics/brand/current/logo/mark.svg?raw"
import type { Snippet } from "svelte"
import { page } from "$app/state"
import { editSession } from "../../client/edit.svelte.js"
import { preferences } from "../../client/preferences.svelte.js"
import { queryParam } from "../../client/query-param.svelte.js"
import { selectPlan } from "../../client/select-plan.svelte.js"
import { shellPanels } from "../../client/shell.svelte.js"
import { spanControlFor } from "../../client/shell-span.svelte.js"
import { currentSnapshot } from "../../client/snapshot.svelte.js"
import { viewingMenuFor } from "../../client/viewing-date.svelte.js"
import { whatIfSession } from "../../client/what-if.svelte.js"
import { yearStartFor } from "../../lib/view/cashflow/year-start"
import { printHeadingFor } from "../../lib/view/print-header"
import { navPath, routePath } from "../../lib/view/routes"
import { shellNav } from "../../lib/view/shell/nav"
import { spanOf } from "../../lib/view/viewing-date/span"
import PlanDrawer from "../plans/PlanDrawer.svelte"
import DroppedAnchorsNotice from "../ui/DroppedAnchorsNotice.svelte"
import StaleNotice from "../ui/StaleNotice.svelte"
import WhatIfBar from "../what-if/WhatIfBar.svelte"
import { brandArtwork } from "./brand-artwork"
import PrintHeader from "./PrintHeader.svelte"
import ShellFooter from "./ShellFooter.svelte"
import ShellTopBar from "./ShellTopBar.svelte"
import SideNavigation from "./SideNavigation.svelte"
import StartGate from "./StartGate.svelte"

interface Props {
	children: Snippet
	/** A strip drawn after the top bar in the page order but above it on screen (the hosted Demo's notice); the loopback shell passes none. */
	notice?: Snippet | undefined
}

let { children, notice }: Props = $props()
const artwork = brandArtwork(mark)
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
</script>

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
	{#if notice}{@render notice()}{/if}
	<WhatIfBar />
	<main class="w-full flex-1 px-4 py-6 sm:px-6 sm:py-8 print:px-0">
		<PrintHeader heading={printed} />
		{#if editSession.savedUnread}<div class="mb-6 print:hidden"><StaleNotice shows="landed" /></div>{/if}
		<DroppedAnchorsNotice />
		<StartGate>{@render children()}</StartGate>
	</main>
	<ShellFooter />
</div>
