<script lang="ts">
import type { CheckInChip } from "../../lib/view/check-in/view"
import ReportSection from "../ledger/ReportSection.svelte"
import CheckInLink from "./CheckInLink.svelte"

interface Props {
	/** The main plan's pages, in the order a person reads what the plan assumes. */
	chips: readonly CheckInChip[]
}

let { chips }: Props = $props()
</script>

<!-- What the main plan already assumes: three ways into it, and no figures of their own. -->
<ReportSection id="check-in-plan" title="Your plan assumes" icon="chart-line">
	<ul class="flex flex-wrap gap-2">
		{#each chips as chip (chip.path)}
			<li>
				<CheckInLink
					href={chip.path}
					class="inline-block rounded-full border border-border px-3 py-1.5 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
				>
					{chip.label} →
				</CheckInLink>
			</li>
		{/each}
	</ul>
</ReportSection>
