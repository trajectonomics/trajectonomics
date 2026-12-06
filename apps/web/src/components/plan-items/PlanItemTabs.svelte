<script lang="ts">
import { whatIfSession } from "../../client/what-if.svelte.js"
import type { Snapshot } from "../../lib/contract"
import { NO_PEOPLE, snapshotPeople } from "../../lib/view/item-names"
import { chooseScenario } from "../../lib/view/plan"
import { milestoneCards } from "../../lib/view/plan-items/milestone-cards"
import { planTabs, shownTabs, tabOf } from "../../lib/view/plan-items/tabs"
import { snapshotClaimsHolders } from "../../lib/view/tax-settings/holders"
import { milestoneMarksOf } from "../../lib/view/what-if/milestone-marks"
import EmptyState from "../ui/EmptyState.svelte"
import ReadView from "../ui/ReadView.svelte"
import PlanItemsBody from "./PlanItemsBody.svelte"
import PlanMilestonesTab from "./PlanMilestonesTab.svelte"
import PlanTabStrip from "./PlanTabStrip.svelte"
import PlanTaxYears from "./PlanTaxYears.svelte"

interface Props {
	snapshot: Snapshot
	/** The Scenario the address bar asks for. */
	scenario: string
	editable: boolean
	/** The `items` query value the address bar names. */
	items: string
	/** Writes the selected tab to the address bar. */
	onItems: (value: string) => void
}

/** The Plan's items under its chart: Income, Expenses, Assets and debts, Milestones and Tax. */
let { snapshot, scenario, editable, items, onItems }: Props = $props()
const name = $derived(chooseScenario(snapshot.params.scenarios, scenario))
const docRead = $derived(name === null ? undefined : snapshot.reads.documents[name])
const doc = $derived(docRead?.ok === true ? docRead.data.scenario.document : null)
const projection = $derived(name === null ? undefined : snapshot.reads.projections[name])
const run = $derived(projection?.ok === true ? projection.data : undefined)
/** Tax is left out until the projection of the selected plan reads enough tax years to show. */
const tabs = $derived(shownTabs(planTabs(doc, run?.taxYears ?? null)))
/** An items value the strip does not hold, such as tax without tax years, reads Income. */
const wanted = $derived(tabOf(items))
const tab = $derived(tabs.some((one) => one.id === wanted) ? wanted : "income")
const people = $derived(
	name === null ? NO_PEOPLE : (snapshotPeople(snapshot, [name])[name] ?? NO_PEOPLE),
)
const holders = $derived(snapshotClaimsHolders(snapshot, snapshot.params.scenarios))
const claimsHolder = $derived(name === null ? null : (holders[name] ?? null))
const cards = $derived(milestoneCards(doc, run))
const lens = $derived(name === null ? null : whatIfSession.lensFor(name))
const marks = $derived(milestoneMarksOf(lens?.compare ?? null))
const kind = $derived(tab === "expenses" ? "expense" : tab === "assets" ? "assets" : "income")
</script>

<div>
	<PlanTabStrip {tabs} selected={tab} onSelect={onItems} />
	<div role="tabpanel" id="plan-items-panel" aria-labelledby="plan-tab-{tab}" class="pt-4">
		{#if tab === "milestones"}
			{#if docRead === undefined}
				<EmptyState title="No plan document to show" />
			{:else if !docRead.ok}
				<ReadView read={docRead} label={`The plan of ${name}`}>
					{#snippet children()}{/snippet}
				</ReadView>
			{:else}
				<PlanMilestonesTab
					name={name}
					show={docRead.data}
					asOf={snapshot.params.asOf}
					{cards}
					{marks}
					{editable}
				/>
			{/if}
		{:else if tab === "tax" && run !== undefined}
			<PlanTaxYears {run} {people} {claimsHolder} />
		{:else}
			<PlanItemsBody {snapshot} {kind} {scenario} {editable} density="compact" />
		{/if}
	</div>
</div>
