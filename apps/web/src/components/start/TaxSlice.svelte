<script lang="ts">
import type { TaxWedge } from "../../lib/view/start/tax-scene"

interface Props {
	/** One Return's wedge: no figure, and the same fixed size for every Return. */
	wedge: TaxWedge
}

let { wedge }: Props = $props()
</script>

<!-- One dashed wedge from a Return's income to the Tax jar; the words under it say what the save will add. -->
<div class="flex w-28 flex-col items-center gap-1">
	<span class="h-8 border-l-2 border-dashed border-border"></span>
	<span class="w-full rounded-lg border-2 border-dashed border-border px-2 py-2 text-center text-xs font-medium"
		>{wedge.text}</span
	>
	<span class="w-full truncate text-center text-xs text-muted-foreground">{wedge.name}</span>
</div>
