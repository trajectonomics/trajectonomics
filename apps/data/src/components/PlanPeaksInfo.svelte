<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { placeInfoPanel } from "../client/info-tip"
import { catalogSources } from "../lib/plan-catalog"

const sources = catalogSources()
</script>

<div
	id="peaks-info-panel"
	class="info-tip-panel"
	popover
	role="dialog"
	aria-label="How these numbers are worked out"
	tabindex="-1"
	ontoggle={placeInfoPanel}
>
	<p>
		Each figure is the most tokens we used in that window, or an estimate of what 100% would be
		from the plan's own usage meter.
	</p>
	<p>
		A measured figure shows once we have collected for the window's full length; a meter estimate
		can show sooner, with the days seen so far.
	</p>
	<p>Cache reads are counted apart because they cost far less, so they never lift a figure.</p>
	<p>
		Claude's 5 hours start at its first message. Claude, Antigravity and Meta (Muse) months are the week × 30/7,
		once a full week is collected. Other tiers scale by the vendor's stated multiplier; 30 days
		use the weekly one.
	</p>
	<p>
		Highlighted: ≈ estimated from a tier we measured. – means the vendor states no multiplier.
	</p>
	<p>
		≈ at 100%: worked out from the plan's own usage meter, tokens used ÷ points the meter moved ×
		100.
	</p>
	<ul class="peaks-info-sources">
		{#each sources as source (source.url)}
			<li><a href={source.url}>{source.label}</a>, read {source.read}</li>
		{/each}
	</ul>
</div>
