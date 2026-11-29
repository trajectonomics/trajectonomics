<script lang="ts">
import { currentAccountNames } from "../../client/account-names.svelte.js"
import { whatIfSession } from "../../client/what-if.svelte.js"
import { nameOf } from "../../lib/view/account-names"
import type { AssetCardView } from "../../lib/view/plan-items/asset-card"
import { ASSET_ICON, ASSET_TONE } from "../../lib/view/plan-items/kind"
import LineChart from "../chart/LineChart.svelte"
import AccountName from "../ui/AccountName.svelte"
import Icon from "../ui/Icon.svelte"
import Money from "../ui/Money.svelte"
import GroupSwitch from "../what-if/GroupSwitch.svelte"
import AssetFacts from "./AssetFacts.svelte"
import AssetWarnings from "./AssetWarnings.svelte"
import { EDGE_CLASS } from "./kind-classes"

interface Props {
	card: AssetCardView
	currency: string
	editable: boolean
	/** False on the drawer's face, which shows no Edit control: the form is right below it. */
	actions?: boolean
	/** The plan and the content hash the page read for it: the what-if switches name both. */
	plan: string
	contentHash: string
	onEdit: () => void
	onTry: () => void
}

let { card, currency, editable, actions = true, plan, contentHash, onEdit, onTry }: Props = $props()
const title = $derived(nameOf(currentAccountNames(), card.id))
const off = $derived(whatIfSession.isGroupOffIn(plan, card.switch.spec))
const button =
	"rounded-md border border-border px-2.5 py-1 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
</script>

<li class="min-w-0 rounded-lg border border-border border-l-4 {EDGE_CLASS[ASSET_TONE]} bg-card p-4 {off ? 'opacity-60' : ''}">
	<div class="flex flex-wrap items-start justify-between gap-3">
		<h3 class="flex min-w-0 items-center gap-1.5 font-semibold">
			<Icon name={ASSET_ICON} class="size-4 shrink-0 text-accent" />
			<span class="min-w-0 break-all"><AccountName id={card.id} /></span>
		</h3>
		{#if actions && editable && card.outside.length === 0}
			<button type="button" aria-label="Edit asset {title}" onclick={onEdit} class="shrink-0 {button}">Edit</button>
		{/if}
	</div>
	{#if card.baselineValue !== null}
		<p class="mt-2 text-lg"><Money amount={card.baselineValue} {currency} /></p>
		<p class="text-xs text-muted-foreground">Value in the Baseline</p>
	{/if}
	<dl class="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
		{#each card.rows as row (row.label)}
			<dt class="text-muted-foreground">{row.label}</dt>
			<dd class="min-w-0 break-words">{row.before}{#if row.amount !== null}{" "}<Money amount={row.amount} {currency} />{/if}{row.after ? ` ${row.after}` : ""}</dd>
		{/each}
	</dl>
	<div class="mt-3 min-w-0 overflow-x-auto">
		{#if card.chart !== null}
			<LineChart label="Value of {title} at the close of each year" series={card.chart.series} markers={card.chart.markers} />
		{:else}
			<p class="text-sm text-muted-foreground">This Projection states no value for the asset.</p>
		{/if}
	</div>
	<AssetWarnings {card} />
	<details class="mt-3 text-sm">
		<summary class="cursor-pointer text-foreground">How these are read</summary>
		<div class="mt-2 space-y-1 text-muted-foreground">
			<p>Home or car{card.owned ? ", owned already" : ""}. In net worth, not in accessible net worth.</p>
			<AssetFacts {card} {currency} />
		</div>
	</details>
	{#if editable}
		<p class="mt-3 text-xs text-muted-foreground">
			A What-if switches the asset off with its costs, rent, sale and loan, or tries its values together. It cannot add or take out one of them.
		</p>
		<GroupSwitch {plan} {contentHash} group={card.switch} label={title} {onTry} />
	{/if}
</li>
