<script lang="ts">
import { START_WORDS as W } from "../../lib/view/start/words"
import { INPUT, LABEL } from "../guided/styles"

interface Props {
	/** The select's id, which its label names. */
	id: string
	label: string
	frequency: "monthly" | "annual"
	editable: boolean
	onChange: (frequency: "monthly" | "annual") => void
}

let { id, label, frequency, editable, onChange }: Props = $props()
</script>

<!-- How often a cost is paid: a month or a year. -->
<div class="space-y-1.5">
	<label for={id} class={LABEL}>{label}</label>
	<select
		{id}
		class={INPUT}
		disabled={!editable}
		value={frequency}
		onchange={(event) => onChange(event.currentTarget.value as "monthly" | "annual")}
	>
		<option value="monthly">{W.aMonth}</option>
		<option value="annual">{W.aYear}</option>
	</select>
</div>
