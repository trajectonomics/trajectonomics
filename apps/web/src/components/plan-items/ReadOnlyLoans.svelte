<script lang="ts">
import { LOAN_ICON, LOAN_TONE } from "../../lib/view/plan-items/kind"
import type { PlanDensity } from "../../lib/view/plan-items/tabs"
import { NO_MARKS } from "../../lib/view/what-if/items"
import type { ReadOnlyLoanRows } from "../../lib/view/what-if/read-only-loans"
import AccountName from "../ui/AccountName.svelte"
import Icon from "../ui/Icon.svelte"
import Money from "../ui/Money.svelte"
import CompactItem from "./CompactItem.svelte"
import { EDGE_CLASS } from "./kind-classes"

interface Props {
	/** The rows as the plan stores them, and as the what-if holds them with their marks. */
	other: ReadOnlyLoanRows
	currency: string
	/** The page's full cards, or the Plan's compact grid. */
	density?: PlanDensity
}

let { other, currency, density = "full" }: Props = $props()
</script>

{#if density === "compact"}
	<ul class="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3">
		{#each other.shown as card (card.id)}
			{@const mark = other.marks[card.id] ?? NO_MARKS}
			{@const changed =
				Object.keys(mark.was).some((field) => field !== "amount") ||
				(mark.was.amount !== undefined && card.amount === null)}
			<CompactItem
				kind="flow"
				id={card.id}
				icon={LOAN_ICON}
				amount={card.amount}
				text={card.amount === null ? "computed" : null}
				line={card.frequencyLabel}
				{currency}
				off={mark.off}
				was={card.amount === null ? undefined : mark.was.amount}
				{changed}
			/>
		{/each}
	</ul>
{:else}
	<section class="space-y-3" aria-label="Other loan Flows">
		<h2 class="font-semibold">Other loan Flows</h2>
		<p class="text-sm text-muted-foreground">Read-only: a withdrawal or a payment that is not part of a loan the form edits.</p>
		<ul class="grid gap-3 sm:grid-cols-2">
			{#each other.stored as card (card.id)}
				<li class="rounded-lg border border-border border-l-4 {EDGE_CLASS[LOAN_TONE]} bg-card p-4">
					<h3 class="flex min-w-0 items-center gap-1.5 font-semibold">
						<Icon name={LOAN_ICON} class="size-4 shrink-0 text-accent" />
						<span class="min-w-0 break-all">{card.id}</span>
					</h3>
					<p class="text-sm text-muted-foreground">{card.title}</p>
					<p class="mt-2 text-lg">
						{#if card.amount !== null}
							<Money amount={card.amount} {currency} />
						{:else}
							<span class="text-muted-foreground">computed</span>
						{/if}
						{#if card.frequency !== null}
							<span class="ml-1 text-sm text-muted-foreground">{card.frequencyLabel}</span>
						{/if}
					</p>
					<p class="text-xs text-muted-foreground">{card.amountLabel}</p>
					<dl class="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
						{#each card.rows as row (row.label)}
							<dt class="text-muted-foreground">{row.label}</dt>
							<dd>{#if row.account === true && row.value !== ""}<AccountName id={row.value} />{:else}{row.value}{/if}</dd>
						{/each}
					</dl>
				</li>
			{/each}
		</ul>
	</section>
{/if}
