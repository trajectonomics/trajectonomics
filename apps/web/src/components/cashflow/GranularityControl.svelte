<script lang="ts">
import SegmentedControl from "../ui/SegmentedControl.svelte"
import type { SegmentedOption } from "../ui/segmented-option"

const OPTIONS: readonly SegmentedOption<"year" | "month">[] = [
	{ value: "year", label: "Year" },
	{ value: "month", label: "Month" },
]

interface Props {
	/** The length of the span the page shows, kept in the address as `?cash=month`. */
	value: "year" | "month"
	onChange: (value: "year" | "month") => unknown
}

/** The choice of a Reporting year or one of its months, beside the month picker (web ADR 0036 §5). */
let { value, onChange }: Props = $props()
</script>

<div class="print:hidden">
	<SegmentedControl name="cash" label="View by" options={OPTIONS} {value} {onChange} />
</div>
