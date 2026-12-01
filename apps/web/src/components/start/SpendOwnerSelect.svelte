<script lang="ts">
import { START_WORDS as W } from "../../lib/view/start/words"
import type { SetupOwner } from "../../lib/view/start/you"
import { INPUT, LABEL } from "../guided/styles"

interface Props {
	/** The select's id, which its label names. */
	id: string
	label: string
	owner: SetupOwner
	holderName: string
	partnerName: string
	editable: boolean
	/** Whether the last save refused this row, which marks the select and names its note. */
	invalid?: boolean
	/** The note's id, which the select's `aria-describedby` names when refused. */
	describedby?: string
	onChange: (owner: SetupOwner) => void
}

let {
	id,
	label,
	owner,
	holderName,
	partnerName,
	editable,
	invalid = false,
	describedby,
	onChange,
}: Props = $props()
</script>

<!-- Whose a row is: the holder, the partner, or both. -->
<div class="space-y-1.5">
	<label for={id} class="{LABEL} wrap-anywhere">{label}</label>
	<select
		{id}
		class={INPUT}
		disabled={!editable}
		aria-invalid={invalid ? "true" : undefined}
		aria-describedby={invalid ? describedby : undefined}
		value={owner}
		onchange={(event) => onChange(event.currentTarget.value as SetupOwner)}
	>
		<option value="me">{holderName}</option>
		<option value="partner">{partnerName}</option>
		<option value="shared">{W.shared}</option>
	</select>
</div>
