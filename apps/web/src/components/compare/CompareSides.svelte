<script lang="ts">
import type { CompareSideHeading } from "../../lib/view/compare"
import { cx } from "../ui/cx"

interface Props {
	sides: readonly CompareSideHeading[]
}

/** Each side's letter, plan and a sample of its line style, in its own chart colour. */
let { sides }: Props = $props()

/** The swatch colour of each side; written out so Tailwind finds the classes. */
const SWATCH: Readonly<Record<CompareSideHeading["colour"], string>> = {
	"chart-1": "border-chart-1",
	"chart-2": "border-chart-2",
}
</script>

<section aria-label="The two plans" class="grid gap-3 sm:grid-cols-2">
	{#each sides as side (side.letter)}
		<div class="rounded-lg border border-border bg-card p-4">
			<p class="flex items-center gap-2 text-sm text-muted-foreground">
				<span
					aria-hidden="true"
					class={cx(
						"inline-block w-8 border-t-2",
						SWATCH[side.colour],
						side.dashed ? "border-dashed" : "border-solid",
					)}
				></span>
				<span>{side.letter}, {side.dashed ? "dashed" : "solid"}</span>
			</p>
			<p class="mt-2 text-base font-semibold break-all">{side.name}</p>
		</div>
	{/each}
</section>
