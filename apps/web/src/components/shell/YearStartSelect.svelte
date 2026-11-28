<script lang="ts">
import { fullMonthName } from "../../lib/format/date"
import { cx } from "../ui/cx"

interface Props {
	/** The month the viewer's Reporting years start in. */
	value: number
	/** Sets that month, for this viewer only. */
	onChange: (month: number) => void
}

/** The native "Year starts in" picker on Settings → Display (web ADR 0036, §6). */
let { value, onChange }: Props = $props()
const MONTHS = Array.from({ length: 12 }, (_, index) => index + 1)
const FIELD = cx(
	"rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground",
	"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
)
</script>

<div class="space-y-2">
	<label for="year-start" class="block text-sm text-muted-foreground">Year starts in</label>
	<select
		id="year-start"
		class={FIELD}
		onchange={(event) => onChange(event.currentTarget.selectedIndex + 1)}
	>
		{#each MONTHS as month (month)}
			<option value={month} selected={month === value}>{fullMonthName(month)}</option>
		{/each}
	</select>
	<p class="text-sm text-muted-foreground">Cash flow groups its years from this month.</p>
</div>
