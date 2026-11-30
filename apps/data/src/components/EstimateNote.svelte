<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
let {
	text = "Checkered: estimated from the tier we measured",
	tone = "checkered",
}: { text?: string; tone?: "checkered" | "faded" } = $props()
</script>

<p class="estimate-note">
	<span class="estimate-swatch" class:estimate-swatch-faded={tone === "faded"} aria-hidden="true">
		<span></span><span></span><span></span><span></span>
	</span>
	{text}
</p>
