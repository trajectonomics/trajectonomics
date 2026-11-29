<script lang="ts">
interface Props {
	/** The small flag's words, from the focus view's stop date. */
	label: string
	/** The stop point's x in the chart's pixels. */
	x: number
	/** The chart's width, so the flag stays inside it. */
	width: number
	/** The top of the stop rule, in the chart's pixels. */
	top: number
}

/** The small flag at the top of the stop rule: the stop date, quieter than the viewing label. */
let { label, x, width, top }: Props = $props()
let labelWidth = $state(0)
// Centre the flag until it is measured, then anchor it to whichever edge it would otherwise cross.
const left = $derived(
	labelWidth > 0
		? Math.max(0, Math.min(Math.max(0, width - labelWidth), x - labelWidth / 2)) - x
		: null,
)
</script>

<div class="pointer-events-none absolute z-10" style:left={`${(x / width) * 100}%`} style:top={`${top}px`}>
	<!-- The stop date is the focus section's heading already; the flag is its picture. -->
	<span
		aria-hidden="true"
		data-focus-stop={true}
		bind:clientWidth={labelWidth}
		class="absolute bottom-full mb-1.5 whitespace-nowrap rounded bg-background px-1 text-xs text-muted-foreground shadow-sm print:bg-background print:text-foreground print:shadow-none {left === null
			? '-translate-x-1/2'
			: ''}"
		style:left={left === null ? undefined : `${left}px`}
	>
		{label}
	</span>
</div>
