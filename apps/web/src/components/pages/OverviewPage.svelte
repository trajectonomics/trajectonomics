<script lang="ts">
import { currentSearch } from "../../client/location.svelte.js"
import { overviewHeading } from "../../client/overview-title.svelte.js"
import { currentSnapshot } from "../../client/snapshot.svelte.js"
import { ViewingDraft } from "../../client/viewing-date.svelte.js"
import { whatIfSession } from "../../client/what-if.svelte.js"
import { assumedCard } from "../../lib/view/assumed/card"
import { planAssumed } from "../../lib/view/assumed/snapshot"
import { householdOf, personNames } from "../../lib/view/item-names"
import { pickerJumps } from "../../lib/view/milestones/jumps"
import { focusOf } from "../../lib/view/overview/focus"
import { focusLine } from "../../lib/view/overview/focus-line"
import { heroOf } from "../../lib/view/overview/hero"
import { homePlan } from "../../lib/view/overview/scenario"
import { overviewView } from "../../lib/view/overview/view"
import { viewingMonth, viewingRange } from "../../lib/view/viewing-date/range"
import { netWorthAt } from "../../lib/view/viewing-date/rows"
import { baselineChance, baselineRun } from "../../lib/view/what-if/baseline"
import AssumedCard from "../assumed/AssumedCard.svelte"
import OverviewFocus from "../overview/OverviewFocus.svelte"
import OverviewGreeting from "../overview/OverviewGreeting.svelte"
import OverviewGrid from "../overview/OverviewGrid.svelte"
import TaxLabelNotice from "../plan-items/TaxLabelNotice.svelte"
import PageShell from "../ui/PageShell.svelte"
import OverviewWhatIf from "../what-if/OverviewWhatIf.svelte"
import WhatIfAbove from "../what-if/WhatIfAbove.svelte"

interface Props {
	/** The Scenario the address bar names; left empty, Home follows the main plan. */
	scenario?: string
	at?: string
}

let { scenario = "", at = "" }: Props = $props()
const state = $derived(currentSnapshot())
const snapshot = $derived(state.status === "ready" ? state.snapshot : null)
const draft = new ViewingDraft()
const heading = $derived(overviewHeading(snapshot, scenario, at, draft.month))
</script>

<!-- One focus point with the answer written on it, then the step after a guided save, then the quiet cards. -->
<PageShell title={heading.greeting}>
	{#snippet leading()}
		<OverviewGreeting />
	{/snippet}
	{#snippet children(snapshot)}
		{@const plan = homePlan(snapshot, scenario)}
		{@const planDoc = plan === null ? undefined : snapshot.reads.documents[plan]}
		{@const projection = plan === null ? undefined : snapshot.reads.projections[plan]}
		{@const run = projection?.ok === true ? projection.data : null}
		{@const line = focusLine(snapshot, plan, run)}
		{@const focus = focusOf(snapshot, scenario)}
		{@const hero = heroOf(snapshot, scenario)}
		{@const people = personNames(householdOf(snapshot, plan))}
		{@const lens = plan === null ? null : whatIfSession.lensFor(plan)}
		{@const search = currentSearch()}
		{@const assumed = planAssumed(snapshot, plan, search)}
		{@const card = assumed === null ? null : assumedCard(assumed.items, assumed.groups, search)}
		{@const range = viewingRange(snapshot.params)}
		{@const month = draft.month ?? viewingMonth(at, range)}
		<WhatIfAbove open={lens !== null} gap="space-y-4">
			{#snippet whatIf()}
				{#if lens && plan !== null}
					<OverviewWhatIf
						{lens}
						baseline={baselineRun(snapshot, plan)}
						baselineChance={baselineChance(snapshot, plan)}
					/>
				{/if}
			{/snippet}
			<div class="space-y-6">
				<OverviewFocus
					{focus}
					{line}
					{run}
					{people}
					warnings={hero?.warnings ?? []}
					warningsLabel={hero?.warningsLabel ?? null}
					marker={lens === null
						? {
								month,
								range,
								draft,
								at: netWorthAt(snapshot, plan ?? "", month),
								jumps: pickerJumps(snapshot, scenario)?.reached ?? [],
							}
						: null}
				/>
				{#if plan !== null}
					<TaxLabelNotice
						plan={plan}
						doc={planDoc?.ok === true ? planDoc.data.scenario.document : null}
						source="guided"
						next
					/>
				{/if}
				<AssumedCard view={card} />
				<OverviewGrid view={overviewView(snapshot, scenario, lens === null ? month : range.asOf)} />
			</div>
		</WhatIfAbove>
	{/snippet}
</PageShell>
