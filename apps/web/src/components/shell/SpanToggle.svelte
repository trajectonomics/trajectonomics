<script lang="ts">
import type { Span } from "../../lib/view/viewing-date/span"
import SegmentedControl from "../ui/SegmentedControl.svelte"
import type { SegmentedOption } from "../ui/segmented-option"

const OPTIONS: readonly SegmentedOption<Span>[] = [
	{ value: "year", label: "Year" },
	{ value: "month", label: "Month" },
]

interface Props {
	/** The length of the span the page shows, from `?span=`. */
	value: Span
	/** Writes the span in the address; the month stays where it is. */
	onChange: (value: Span) => unknown
}

/** The top bar's Year / Month switch, beside the viewing-date menu (web ADR 0047). */
let { value, onChange }: Props = $props()
</script>

<SegmentedControl name="span" label="View by" options={OPTIONS} compact {value} {onChange} />
