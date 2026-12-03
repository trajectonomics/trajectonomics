<script lang="ts">
import type { Read, Snapshot } from "../../lib/contract"
import { formatDate } from "../../lib/format"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import type { ValueSheet } from "../../lib/view/record-values/sheet"
import ReportSection from "../ledger/ReportSection.svelte"
import RecordValues from "../record-values/RecordValues.svelte"
import Money from "../ui/Money.svelte"
import ReadView from "../ui/ReadView.svelte"
import CheckInLink from "./CheckInLink.svelte"

interface Props {
	/** The open assets and debts, grouped as the value sheet groups them. */
	sheet: ValueSheet | null
	/** The chart of accounts Read when it failed: its own message, never "Add your accounts first". */
	failure: Read<unknown> | null
	/** The Snapshot the in-place value sheet reads and the Edit refreshes. */
	snapshot: Snapshot
	/** Whether a person can record values here: a hosted visitor cannot. */
	canRecord: boolean
}

let { sheet, failure, snapshot, canRecord }: Props = $props()
const groups = $derived(sheet?.groups ?? [])
const hasAccounts = $derived(groups.some((group) => group.rows.length > 0))
</script>

<!-- Every account at its last balance, then today's value sheet where the Dashboard can write. -->
<ReportSection id="check-in-accounts" title="Where each account stands" icon="wallet">
	{#if failure !== null}
		<ReadView read={failure} label="Accounts">{#snippet children()}{/snippet}</ReadView>
	{:else if !hasAccounts}
		<p class="text-sm">
			<span class="font-medium">
				{#if ONE_PLAN_MVP}
					Add your accounts first: run <code>openretire account add</code>.
				{:else}
					Add your accounts first.
				{/if}
			</span>
			<!-- One-plan MVP: the first plan link points at the setup's first step (web ADR 0051, 0053). -->
			{#if !ONE_PLAN_MVP || snapshot.params.scenarios.length === 0}
				<CheckInLink href={ONE_PLAN_MVP ? "/start/you/" : "/plans/new/"}>Set up a plan →</CheckInLink>
			{/if}
		</p>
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
				<RecordValues {snapshot} importShown={false} />
			{:else}
				<p class="text-sm text-muted-foreground">
					Open your plan in OpenRetire on your own computer to record today's values.
				</p>
			{/if}
		</div>
	{/if}
</ReportSection>
