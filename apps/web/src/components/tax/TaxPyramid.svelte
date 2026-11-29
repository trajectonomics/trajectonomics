<script lang="ts">
import { isAboveZero } from "../../lib/format"
import type { TaxPyramid } from "../../lib/view/tax/pyramid"
import Money from "../ui/Money.svelte"

interface Props {
	pyramid: TaxPyramid
	currency: string
}

let { pyramid, currency }: Props = $props()
const bands = $derived([...pyramid.bands].reverse())
</script>

<!-- Every bracket of the year, highest first, tapered toward the top and filled from the bottom up. -->
<ol data-tax-pyramid class="mx-auto flex w-full max-w-sm flex-col items-center gap-px">
	{#each bands as band (band.key)}
		<li class="flex w-full items-center justify-center" style:height="{band.h}px">
			<div
				class="relative h-full overflow-hidden rounded-sm bg-muted print:bg-foreground/10"
				style:width="{band.w}%"
			>
				<div
					class="absolute inset-x-0 bottom-0 bg-chart-1/35 print:bg-foreground/40"
					style:height="{band.h * band.fill}px"
				></div>
				<div
					class="relative flex h-full min-w-0 items-center justify-between gap-1 px-2 text-[11px] leading-none"
				>
					<span class="font-semibold tabular-nums">{band.rate}</span>
					<span class="min-w-0 truncate text-foreground/75">
						{#if !isAboveZero(band.from) && band.upTo !== null}up to <Money amount={band.upTo} compact />{:else}from <Money
								amount={band.from}
								compact
							/>{band.upTo === null ? " and above" : ""}{/if}
					</span>
					{#if band.reached}
						<span class="shrink-0 tabular-nums"
							><Money amount={band.income} {currency} compact /></span
						>
					{/if}
				</div>
			</div>
		</li>
	{/each}
</ol>
