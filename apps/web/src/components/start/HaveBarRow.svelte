<script lang="ts">
import type { HaveBar } from "../../lib/view/start/have-scene"

interface Props {
	/** The Account drawn: its label, then its bar. */
	bar: HaveBar
}

let { bar }: Props = $props()
const asset = $derived(bar.side === "have")
</script>

<!-- The label on its own line above the bar, both on the bar's side of the zero line. -->
<div class="space-y-0.5">
	<!-- An amount wider than its half widens its column over the line, so it never breaks or scrolls sideways. -->
	<div
		class="grid {asset
			? 'grid-cols-[minmax(0,1fr)_minmax(min-content,1fr)]'
			: 'grid-cols-[minmax(min-content,1fr)_minmax(0,1fr)]'}"
	>
		<p
			class="relative text-xs leading-4 {asset
				? 'col-start-2 pl-1.5 text-left'
				: 'col-start-1 pr-1.5 text-right'}"
			data-bar-text={bar.key}
		>
			<span class="wrap-anywhere">{bar.name}</span>
			<span class="whitespace-nowrap" data-amount title={bar.exact}>{bar.amount}</span>
		</p>
	</div>
	<!-- Two equal halves, so equal money is equal length on either side. -->
	<div class="grid grid-cols-2">
		<span class="flex h-3 {asset ? 'col-start-2' : 'col-start-1 justify-end'}">
			<span
				class="relative h-full {asset
					? 'rounded-r bg-chart-1'
					: 'rounded-l border border-chart-5 bg-chart-5/15'}"
				style:width="{bar.size}%"
				data-bar={bar.key}
				data-side={bar.side}
			></span>
		</span>
	</div>
</div>
