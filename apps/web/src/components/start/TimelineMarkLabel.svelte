<script lang="ts">
import type { TimelineMark } from "../../lib/view/start/stop-timeline"

interface Props {
	/** The mark whose label this row places. */
	mark: TimelineMark
}

let { mark }: Props = $props()

/** A label's anchor: left-aligned at its x, right-aligned by its width, or centred. */
function shift(at: TimelineMark): string {
	if (at.align === "left") return "none"
	return at.align === "right" ? "translateX(-100%)" : "translateX(-50%)"
}
</script>

<!-- One mark's label, placed at its x and anchored away from the nearest edge (design PR 12 §3.2). -->
<span
	class="absolute top-0 whitespace-nowrap text-xs {mark.text}"
	style:left="{mark.x}%"
	style:transform={shift(mark)}>{mark.label}</span
>
