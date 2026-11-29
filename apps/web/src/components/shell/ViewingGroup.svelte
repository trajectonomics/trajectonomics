<script lang="ts">
import type { Span } from "../../lib/view/viewing-date/span"
import { cx } from "../ui/cx"
import SpanToggle from "./SpanToggle.svelte"
import ViewingDateMenu from "./ViewingDateMenu.svelte"
import type { Viewing } from "./viewing"

interface Props {
	viewing?: Viewing | null
	spanControl?: { value: Span; onChange: (value: Span) => unknown } | null
}

/** The span toggle and the viewing-date menu share one group: one row on a phone, beside the plan button on a wide screen. */
let { viewing = null, spanControl = null }: Props = $props()
</script>

<div
	class={cx(
		"flex shrink-0 items-center gap-2",
		spanControl && "max-sm:order-last max-sm:w-full max-sm:justify-end",
	)}
>
	{#if spanControl}
		<SpanToggle value={spanControl.value} onChange={spanControl.onChange} />
	{/if}
	{#if viewing}
		<ViewingDateMenu
			closed={viewing.closed}
			current={viewing.current}
			matches={viewing.matches}
			onPick={viewing.onPick}
		/>
	{/if}
</div>
