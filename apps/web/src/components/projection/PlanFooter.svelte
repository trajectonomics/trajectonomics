<script lang="ts">
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import SiteLink from "../ui/SiteLink.svelte"

/** The pages the Plan opens: its years, where its money goes, and the plans it can be compared with. */
const link = "text-accent underline-offset-4 hover:underline"
</script>

<nav aria-label="Plan pages" class="flex flex-wrap gap-4 text-sm">
	<SiteLink href="/projection/years/" class={link}>Year by year →</SiteLink>
	<SiteLink href="/routing/" class={link}>Where money goes →</SiteLink>
	<!-- One-plan MVP: hidden while ONE_PLAN_MVP is on (web ADR 0049). -->
	{#if !ONE_PLAN_MVP}
		<SiteLink href="/compare/" class={link}>Compare plans →</SiteLink>
	{/if}
</nav>
