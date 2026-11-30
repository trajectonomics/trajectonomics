<script lang="ts">
import GuidedPlanPage from "../../../components/guided/GuidedPlanPage.svelte"
import PageShell from "../../../components/ui/PageShell.svelte"
import SiteLink from "../../../components/ui/SiteLink.svelte"
import { ONE_PLAN_MVP } from "../../../lib/view/mvp"
</script>

<PageShell title="New plan">
	{#snippet children(snapshot)}
		<!-- One-plan MVP: hidden while ONE_PLAN_MVP is on (web ADR 0049). -->
		{#if ONE_PLAN_MVP && snapshot.params.scenarios.length > 0}
			<p>
				You already have a plan. The MVP keeps one plan.
				<SiteLink href="/projection/" class="underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
					>Go to Plan</SiteLink
				>.
			</p>
		{:else}
			<GuidedPlanPage {snapshot} />
		{/if}
	{/snippet}
</PageShell>
