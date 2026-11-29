<script lang="ts">
import type { Read } from "../../lib/contract"
import type { NetWorthFocus as NetWorthFocusView } from "../../lib/view/net-worth/focus"
import NetWorthFocus from "../net-worth/NetWorthFocus.svelte"
import ReadView from "../ui/ReadView.svelte"

interface Props {
	/** Today's figure on the month-end line, built as the Net worth page builds its focus. */
	focus: NetWorthFocusView | null
	/** The read the picture needed, when it failed. */
	failure: Read<unknown> | null
	/** Plain words when no read states the figure at all. */
	notice: string | null
}

let { focus, failure, notice }: Props = $props()
</script>

<!-- The one picture: the month-end net worth line ending at the As-of, with today's figure on it. -->
{#if failure}
	<ReadView read={failure} label="Net worth">{#snippet children()}{/snippet}</ReadView>
{:else if notice}
	<div role="alert" class="rounded-lg border border-destructive p-4 text-sm">
		<p class="font-medium">Net worth could not be read</p>
		<p class="mt-1">{notice}</p>
	</div>
{:else}
	<NetWorthFocus {focus} />
{/if}
