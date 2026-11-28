<script lang="ts">
interface Props {
	/** The As-of's point, in the chart's pixels. */
	readonly x: number
	readonly y: number
}

/** A two-tone dot where the muted history joins the plan, so the boundary survives print. */
let { x, y }: Props = $props()
</script>

<circle
	data-focus-join
	cx={x}
	cy={y}
	r="2.5"
	stroke-width="1"
	class="fill-background stroke-foreground"
/>
