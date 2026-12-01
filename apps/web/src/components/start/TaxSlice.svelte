<script lang="ts">
import type { TaxLine } from "../../lib/view/start/tax-scene"

interface Props {
	/** One Return's dashed line into the Tax box: no figure, and the words say what the save will add. */
	line: TaxLine
}

let { line }: Props = $props()
</script>

<!-- One dashed line from a Return's income into the Tax box; the words say what the save will add. -->
<div class="flex w-28 flex-col items-center">
	<span class="h-6 w-0 border-l-2 border-dashed border-foreground/30"></span>
	<span class="text-center text-xs font-medium">{line.text}</span>
	<span class="h-4 w-0 border-l-2 border-dashed border-foreground/30"></span>
	<span class="sr-only">{line.name}</span>
</div>
