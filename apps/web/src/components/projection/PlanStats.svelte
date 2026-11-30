<script lang="ts">
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import { pageIcon } from "../../lib/view/page-icon"
import type { PlanStats } from "../../lib/view/projection/plan"
import Money from "../ui/Money.svelte"
import SiteLink from "../ui/SiteLink.svelte"
import Stat from "../ui/Stat.svelte"
import StateIcon from "../ui/StateIcon.svelte"

interface Props {
	/** The figures the Plan opens with. A figure the Snapshot does not state is left out. */
	stats: PlanStats
}

/** The Plan's three headline figures, one row at every width, each a link to the page that explains it. */
let { stats }: Props = $props()
const link =
	"block min-w-0 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
const figure = "text-lg sm:text-2xl"
const warning = "text-lg sm:text-2xl text-accent print:text-foreground"
const stopIcon = pageIcon("/fi/")
const endIcon = pageIcon("/net-worth/")
const chanceIcon = pageIcon("/chance/")
</script>

{#snippet chanceStat()}
	<Stat label="Chance of success" icon={chanceIcon} valueClassName={figure}>
		{#snippet value()}
			{#if stats.chanceState === "ok"}
				<span class="inline-flex items-center gap-1 text-success"
					><StateIcon state="ok" label="The plan lasts" />{stats.chance}</span
				>
			{:else}
				{stats.chance}
			{/if}
		{/snippet}
	</Stat>
{/snippet}

<div class="grid grid-cols-3 gap-3 sm:gap-6">
	{#if stats.runsOut}
		{@const out = stats.runsOut}
		<Stat label="Money runs out" icon={stopIcon} valueClassName={warning}>
			{#snippet value()}{out.month}{/snippet}
		</Stat>
	{:else if stats.stopWorking}
		{@const stop = stats.stopWorking}
		<SiteLink href="/fi/" class={link}>
			<Stat
				label="Stop working"
				icon={stopIcon}
				secondary={stop.date}
				valueClassName={figure}
				secondaryClassName="hidden sm:block"
			>
				{#snippet value()}{stop.month}{/snippet}
			</Stat>
		</SiteLink>
	{/if}
	{#if stats.closing}
		{@const closing = stats.closing}
		<SiteLink href="/projection/years/" class={link}>
			<Stat
				label={`At the end, ${closing.year}`}
				icon={endIcon}
				secondary="Future money"
				valueClassName={figure}
			>
				{#snippet value()}<Money amount={closing.amount} compact />{/snippet}
			</Stat>
		</SiteLink>
	{/if}
	{#if stats.chance}
		<!-- One-plan MVP: hidden while ONE_PLAN_MVP is on (web ADR 0049). -->
		{#if ONE_PLAN_MVP}
			{@render chanceStat()}
		{:else}
			<SiteLink href="/chance/" class={link}>{@render chanceStat()}</SiteLink>
		{/if}
	{/if}
</div>
