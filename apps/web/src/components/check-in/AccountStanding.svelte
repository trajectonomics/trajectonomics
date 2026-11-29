<script lang="ts">
import { formatDate } from "../../lib/format"
import type { ValueSheet } from "../../lib/view/record-values/sheet"
import ReportSection from "../ledger/ReportSection.svelte"
import EmptyState from "../ui/EmptyState.svelte"
import Money from "../ui/Money.svelte"
import CheckInLink from "./CheckInLink.svelte"

interface Props {
	/** The open assets and debts, grouped as the value sheet groups them. */
	sheet: ValueSheet | null
	/** Whether a person can go and record values here: a hosted visitor cannot. */
	canRecord: boolean
}

let { sheet, canRecord }: Props = $props()
const groups = $derived(sheet?.groups ?? [])
const hasAccounts = $derived(groups.some((group) => group.rows.length > 0))
</script>

<!-- Every account at its last balance, read only: the fields that record today's values live on Net worth. -->
<ReportSection id="check-in-accounts" title="Where each account stands" icon="wallet">
	{#if !hasAccounts}
		<EmptyState title="Add your accounts first">
			<CheckInLink href="/plans/new/">Set up a plan →</CheckInLink>
		</EmptyState>
	{:else}
		<div class="space-y-4">
			{#each groups as group (group.key)}
				<div class="space-y-1">
					<h3 class="text-sm font-medium">{group.title}</h3>
					<ul class="divide-y divide-border text-sm">
						{#each group.rows as row (row.id)}
							<li class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
								<span class="min-w-0 truncate">{row.name}</span>
								<span class="flex items-baseline gap-3">
									{#if row.balance !== null}<Money amount={row.balance} currency={row.currency} />{/if}
									{#if row.lastDate !== null}
										<span class="text-xs text-muted-foreground">{formatDate(row.lastDate)}</span>
									{/if}
								</span>
							</li>
						{/each}
					</ul>
				</div>
			{/each}
			{#if canRecord}
				<p><CheckInLink href="/net-worth/">Record today's values →</CheckInLink></p>
			{:else}
				<p class="text-sm text-muted-foreground">
					Open Trajectonomics on your own computer to record today's values.
				</p>
			{/if}
		</div>
	{/if}
</ReportSection>
