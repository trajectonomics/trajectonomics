<script lang="ts">
interface Props {
	/** The history's runs, in the chart's pixels; a lone point's zero-length segment needs the round cap. */
	d: string
}

/** The muted line through the ledger's history, broken at every month whose Read states no value. */
let { d }: Props = $props()
</script>

<path
	{d}
	data-focus-line
	data-focus-past
	fill="none"
	stroke-width="2"
	stroke-linecap="round"
	stroke-linejoin="round"
	class="stroke-muted-foreground print:stroke-foreground"
/>
