<script lang="ts">
import { preferences } from "../../client/preferences.svelte.js"
import { whatIfSession } from "../../client/what-if.svelte.js"
import { pickerJumps } from "../../lib/view/milestones/jumps"
import { netWorthFocusView } from "../../lib/view/net-worth/focus"
import { netWorthPageView } from "../../lib/view/net-worth/page"
import { chooseScenario } from "../../lib/view/plan"
import type { ViewingRange } from "../../lib/view/viewing-date/range"
import { viewingMonth, viewingRange } from "../../lib/view/viewing-date/range"
import { baselineRun } from "../../lib/view/what-if/baseline"
import NetWorthContent from "../net-worth/NetWorthContent.svelte"
import NetWorthFocus from "../net-worth/NetWorthFocus.svelte"
import PlanBalancesList from "../net-worth/PlanBalancesList.svelte"
import PnlCard from "../net-worth/PnlCard.svelte"
import RecordValues from "../record-values/RecordValues.svelte"
import MonthPicker from "../ui/MonthPicker.svelte"
import PageShell from "../ui/PageShell.svelte"
import ReadView from "../ui/ReadView.svelte"
import ProjectionWhatIf from "../what-if/ProjectionWhatIf.svelte"
import WhatIfAbove from "../what-if/WhatIfAbove.svelte"

interface Props {
	/** The Scenario the plan switcher selects: a what-if shows here only when it is on this plan. */
	scenario: string
	/** The viewing month the address bar asks for, `?at=`, read by the route file. */
	at: string
	/** Sets the viewing month in the address bar, clamped to the range the Snapshot allows. */
	onAt: (month: string, range: ViewingRange) => unknown
}

let { scenario, at, onAt }: Props = $props()
</script>

<!-- Net worth: the month's answer, then the composition below it at the As-of or a past month's month-end. -->
<PageShell title="Net worth">
	{#snippet viewing(snapshot)}
		{@const range = viewingRange(snapshot.params)}
		<MonthPicker
			month={viewingMonth(at, range)}
			{range}
			onPick={(month) => onAt(month, range)}
			jumps={pickerJumps(snapshot, scenario)}
		/>
	{/snippet}
	{#snippet children(snapshot)}
		{@const range = viewingRange(snapshot.params)}
		{@const month = viewingMonth(at, range)}
		{@const plan = chooseScenario(snapshot.params.scenarios, scenario)}
		{@const view = netWorthPageView(snapshot, plan ?? "", month)}
		{@const focus = netWorthFocusView(
			view.at,
			month,
			{ name: view.plan, currency: view.currency },
			view.history,
			preferences.hidden,
		)}
		{@const lens = plan === null ? null : whatIfSession.lensFor(plan)}
		<div class="space-y-8">
			{#if view.failure}
				<ReadView read={view.failure} label="Net worth">{#snippet children()}{/snippet}</ReadView>
			{:else if view.notice}
				<div role="alert" class="rounded-lg border border-destructive p-4 text-sm">
					<p class="font-medium">Net worth could not be read</p>
					<p class="mt-1">{view.notice}</p>
				</div>
			{:else}
				<NetWorthFocus {focus} wealth={view.wealth} />
			{/if}
			<!-- The What-if panel sits above every month's body (web ADR 0033): only today's cards depend on the month. -->
			<WhatIfAbove open={lens !== null}>
				{#snippet whatIf()}
					{#if lens && plan !== null}
						<ProjectionWhatIf {lens} baseline={baselineRun(snapshot, plan)} terms="nominal" keys={["closingNetWorth"]} />
					{/if}
				{/snippet}
				<div class="space-y-8">
					{#if view.today}
						<PnlCard pnl={view.pnl} />
						<RecordValues {snapshot} />
					{/if}
					{#if view.netWorth?.ok}<NetWorthContent view={view} />{/if}
					{#if view.at.kind === "future"}
						{#if view.planBalances}
							<PlanBalancesList balances={view.planBalances} month={view.month} plan={view.plan} />
						{:else if view.accountsNote}
							<p class="text-sm text-muted-foreground">{view.accountsNote}</p>
						{/if}
					{/if}
				</div>
			</WhatIfAbove>
		</div>
	{/snippet}
</PageShell>
