<script lang="ts">
import type { Read } from "../../lib/contract"
import type { CheckInLine as CheckInLineView } from "../../lib/view/check-in/month-line"
import FocusPoint from "../ui/FocusPoint.svelte"
import Money from "../ui/Money.svelte"
import ReadView from "../ui/ReadView.svelte"
import CheckInLine from "./CheckInLine.svelte"

interface Props {
	/** Today's figure on the month-end line, with the year behind and the plan ahead. */
	line: CheckInLineView | null
	/** The whole picture in words, for the screen reader's heading. */
	label: string
	/** The read the picture needed, when it failed. */
	failure: Read<unknown> | null
	/** Plain words when no read states the figure at all. */
	notice: string | null
}

let { line, label, failure, notice }: Props = $props()
</script>

<!-- The one picture: a year of net worth into today, then the plan's next year. -->
{#if failure}
	<ReadView read={failure} label="Net worth">{#snippet children()}{/snippet}</ReadView>
{:else if notice}
	<div role="alert" class="rounded-lg border border-destructive p-4 text-sm">
		<p class="font-medium">Net worth could not be read</p>
		<p class="mt-1">{notice}</p>
	</div>
{:else if line}
	{@const current = line}
	<FocusPoint {label}>
		{#snippet sr()}
			<p><Money amount={current.today.amount} currency={current.currency} /></p>
		{/snippet}
		{#snippet visual()}
			<CheckInLine line={current} />
		{/snippet}
	</FocusPoint>
{/if}
