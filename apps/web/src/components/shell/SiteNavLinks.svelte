<script lang="ts">
import { currentSnapshot } from "../../client/snapshot.svelte.js"
import { healthWarningLabel } from "../../lib/view/health/warning"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import { NAV_GROUPS } from "../../lib/view/routes"
import NavGroupList from "./NavGroupList.svelte"

interface Props {
	/** The path of the page being rendered, such as "/net-worth/". It is marked as the current page. */
	current: string
	/** Runs when a link is followed, so the menu drawer on a narrow screen closes. */
	onNavigate: () => void
	/** Whether the Snapshot holds the selected plan's document: the planner pages are listed only then. */
	planDocument?: boolean
	/** Whether the selected plan's projection has milestones: the Milestones page is listed only then. */
	milestones?: boolean
	/** Whether the selected plan's projection has its cash flow table: the Cash flow page is listed only then. */
	cashflow?: boolean
	/** Whether the selected plan has a Levy: the Optimize pages are listed only then. */
}

let {
	current,
	onNavigate,
	planDocument = true,
	milestones = true,
	cashflow = true,
}: Props = $props()
const state = $derived(currentSnapshot())
const warning = $derived(state.status === "ready" ? healthWarningLabel(state.snapshot) : null)
</script>

<!-- The pages in groups: the pages that belong to no group first, then the groups under their headings. The nav fills
     the sidebar's remaining height, so the last group (Settings) sits at its bottom. -->
<nav aria-label="Pages" class="flex flex-1 flex-col gap-5">
	{#each NAV_GROUPS as group, index (index)}
		<NavGroupList
			{group}
			{current}
			{onNavigate}
			warning={group.heading === (ONE_PLAN_MVP ? "Settings" : "Records") ? warning : null}
			{planDocument}
			{milestones}
			{cashflow}
			bottom={index === NAV_GROUPS.length - 1}
		/>
	{/each}
</nav>
