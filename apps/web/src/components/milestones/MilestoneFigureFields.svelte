<script lang="ts">
import { ACCOUNTS_FIGURE, FIGURE_CHOICES } from "../../lib/view/milestones"
import type { Choice } from "../../lib/view/plan-items/options"

interface Props {
	/** The figure select's id and the key its problem is named by, as `criteria.<index>.figure`. */
	id: string
	figure: string
	accounts: readonly string[]
	/** The plan's Accounts, by the ledger's names. */
	choices: readonly Choice[]
	problem?: string | undefined
	accountsProblem?: string | undefined
	label?: string
}

/** A figure and, for the Accounts checklist, the plan's Accounts. Nothing is chosen first. */
let {
	id,
	figure = $bindable(),
	accounts = $bindable(),
	choices,
	problem,
	accountsProblem,
	label = "Figure",
}: Props = $props()
</script>

<div class="space-y-1.5">
	<label for="{id}-figure" class="block text-sm font-medium text-foreground">{label}</label>
	<select
		id="{id}-figure"
		bind:value={figure}
		aria-invalid={problem ? "true" : undefined}
		aria-describedby={problem ? `${id}-figure-problem` : undefined}
		class="w-full rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
	>
		{#each FIGURE_CHOICES as choice (choice.value)}
			<option value={choice.value}>{choice.label}</option>
		{/each}
	</select>
	{#if problem}<p id="{id}-figure-problem" role="alert" class="text-sm text-destructive">{problem}</p>{/if}
</div>
{#if figure === ACCOUNTS_FIGURE}
	<fieldset class="space-y-1">
		<legend class="text-sm font-medium text-foreground">Accounts</legend>
		{#each choices as account (account.value)}
			<label class="flex items-center gap-2 text-sm text-foreground"><input type="checkbox" value={account.value} bind:group={accounts} class="size-4" />{account.label}</label>
		{/each}
		{#if accountsProblem}<p role="alert" class="text-sm text-destructive">{accountsProblem}</p>{/if}
	</fieldset>
{/if}
