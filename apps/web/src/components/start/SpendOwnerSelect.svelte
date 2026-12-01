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
	onChange: (owner: SetupOwner) => void
}

let { id, label, owner, holderName, partnerName, editable, onChange }: Props = $props()
</script>

<!-- Whose a row is: the holder, the partner, or both. -->
<div class="space-y-1.5">
	<label for={id} class={LABEL}>{label}</label>
	<select
		{id}
		class={INPUT}
		disabled={!editable}
		value={owner}
		onchange={(event) => onChange(event.currentTarget.value as SetupOwner)}
	>
		<option value="me">{holderName}</option>
		<option value="partner">{partnerName}</option>
		<option value="shared">{W.shared}</option>
	</select>
</div>
