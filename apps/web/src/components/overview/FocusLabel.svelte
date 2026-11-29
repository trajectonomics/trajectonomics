<script lang="ts">
import type { FocusView } from "../../lib/view/overview/focus"
import type { ViewingFace } from "../../lib/view/overview/viewing-label"
import { cx } from "../ui/cx"
import { ANSWER_TEXT } from "../ui/focus"

interface Props {
	focus: FocusView
	/** The viewing month, or the setup answer when there is no plan. */
	month: string
	/** The compact figure and its offset, or why the month has no figure. */
	detail: string
	/** The household beside the month, aged only when the viewing month states their ages. */
	faces: readonly ViewingFace[]
	/** The box's left edge, in the chart's pixels. */
	x: number
	/** The box's top edge, in the chart's pixels. */
	y: number
	/** The box's measured size, so the chart can keep its whole box clear of the line. */
	onmeasure?: ((box: { width: number; height: number }) => void) | undefined
}

/** The big label written on the chart: the viewing month, its figure and the household beside it. */
let { focus, month, detail, faces, x, y, onmeasure }: Props = $props()
const HALO =
	"[text-shadow:0_0_3px_var(--ds-color-background),0_0_6px_var(--ds-color-background),0_0_2px_var(--ds-color-background)]"
let width = $state(0)
let height = $state(0)
$effect(() => {
	if (width > 0 && height > 0) onmeasure?.({ width, height })
})
</script>

<!-- The slider's aria-valuetext and the section's heading carry these words; the label is their picture. -->
<div
	aria-hidden="true"
	data-focus-label
	bind:clientWidth={width}
	bind:clientHeight={height}
	class="pointer-events-none absolute z-10 {HALO}"
	style:left="{x}px"
	style:top="{y}px"
>
	<div
		class="flex flex-col gap-1 md:flex-row md:items-center"
		class:items-center={focus.plan === null}
		class:items-start={focus.plan !== null}
	>
		<div class="flex flex-col">
			<span data-focus-answer={true} class={cx("block whitespace-nowrap", ANSWER_TEXT, "text-foreground")}
				>{month}</span
			>
			{#if detail}
				<span class="text-sm font-medium text-muted-foreground">{detail}</span>
			{/if}
		</div>
		{#if faces.length > 0}
			<ul aria-hidden="true" class="flex items-center gap-2">
				{#each faces as face (face.role)}
					<li class="flex items-center gap-1">
						<span class="flex size-[22px] items-center justify-center rounded-full bg-muted text-[11px] font-semibold">{face.initial}</span>
						{#if face.age !== null}
							<span class="text-sm font-semibold tabular-nums">{face.age}</span>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</div>
</div>
