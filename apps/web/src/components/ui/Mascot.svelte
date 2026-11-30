<script lang="ts">
import { asset } from "$app/paths"
import { type MascotBox, type MascotPose, type MascotSize, mascotBox } from "../../lib/view/mascot"
import { cx } from "./cx"

interface Props {
	/** The pose to draw, such as "hello" or "lost". */
	pose: MascotPose
	/** The display height: small, medium or large. */
	size?: MascotSize
	/** Loads the image at once, for a mascot a person sees at the top of the page. */
	eager?: boolean
	/** Marks the page header's mascot, which hides when the page body shows its own mascot or an alert. */
	page?: boolean
	/** Classes for the image itself. */
	class?: string | undefined
}

let { pose, size = "sm", eager = false, page = false, class: className }: Props = $props()
const box: MascotBox = $derived(mascotBox(pose, size))
</script>

<!-- The mascot is decoration: no words, no pointer, no focus, and never on paper. -->
<img
	data-mascot={pose}
	data-page-mascot={page ? "" : undefined}
	src={asset(`mascot/${pose}.webp`)}
	alt=""
	aria-hidden="true"
	width={box.width}
	height={box.height}
	loading={eager ? "eager" : "lazy"}
	decoding="async"
	draggable="false"
	class={cx("pointer-events-none shrink-0 select-none print:hidden", className)}
/>
