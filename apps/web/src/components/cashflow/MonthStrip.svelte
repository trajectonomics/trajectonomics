<script lang="ts">
import type { MonthSlot } from "../../lib/view/cashflow/month-strip"
import {
	barClass,
	drawnSegments,
	nameClass,
	segmentClass,
} from "../../lib/view/cashflow/month-strip-style"

interface Props {
	/** The twelve months of a Reporting year, in Reporting-year order, on one scale (web ADR 0036 §5). */
	slots: MonthSlot[]
}

/** The picture inside the focus visual: no control lives here, the month picker chooses the month. */
let { slots }: Props = $props()
</script>

<div class="grid grid-cols-12 gap-0.5" data-month-strip>
	{#each slots as slot (slot.month)}
		<div class="flex min-w-0 flex-col items-center" title={slot.title ?? undefined}>
			<div class={barClass(slot.stated)}>
				{#each drawnSegments(slot) as segment (segment.key)}
					<span class={segmentClass(segment.key)} style="height: {segment.height * 100}%"></span>
				{/each}
			</div>
			<span class={nameClass(slot)}>{slot.name}</span>
		</div>
	{/each}
</div>
