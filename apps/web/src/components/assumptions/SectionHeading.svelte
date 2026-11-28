<script lang="ts">
import { type AssumptionSection, assumptionSectionIcon } from "../../lib/view/assumptions/icons"
import Icon from "../ui/Icon.svelte"

interface Props {
	/** The id the section's `aria-labelledby` names. */
	id: string
	section: AssumptionSection
	label: string
}

let { id, section, label }: Props = $props()
</script>

<!-- An Assumptions section's heading: the section's icon beside its word. -->
<h2 {id} class="flex items-center gap-1.5 text-base font-semibold">
	<Icon name={assumptionSectionIcon(section)} class="size-4 text-accent" />{label}
</h2>
