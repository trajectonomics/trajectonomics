<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { ProductState } from "../client/product.svelte"
import { PRODUCT_METRIC_IDS } from "../core/product-payload"
import {
	COLLECTED_FIELDS,
	NEVER_COLLECTED,
	OPT_OUT,
	PEOPLE_NOTE,
	PEOPLE_RULE,
	PEOPLE_RULE_CAVEAT,
	PRODUCT_INTRO,
	TELEMETRY_SOURCE_URL,
} from "../lib/product-words"
import ProductTile from "./ProductTile.svelte"

const product = new ProductState()
const payload = $derived(product.payload)

$effect(() => {
	void product.load()
})
</script>

<section class="product" aria-labelledby="product-title">
	<header class="masthead">
		<p class="meta-label">Product</p>
		<h1 id="product-title" class="masthead-title">Product</h1>
		{#each PRODUCT_INTRO as line}
			<p class="product-intro">{line}</p>
		{/each}
	</header>

	{#if product.status === "loading"}
		<div class="state-panel" role="status"><p>Loading numbers…</p></div>
	{:else if product.status === "error"}
		<div class="state-panel" role="alert">
			<p>Could not load the numbers</p>
			<button class="retry-button" type="button" onclick={() => void product.load()}>Retry</button>
		</div>
	{:else if payload !== null}
		<div class="product-grid">
			{#each PRODUCT_METRIC_IDS as metric (metric)}
				<ProductTile
					{metric}
					data={payload.metrics[metric]}
					note={metric === "weekly_people" ? PEOPLE_NOTE : null}
				/>
			{/each}
		</div>
	{/if}

	<!-- The disclosure is static: it stays visible even when a read fails. -->
	<section class="product-section" aria-labelledby="counting-title">
		<h2 id="counting-title" class="section-heading">How we count</h2>
		<p>{PEOPLE_RULE}</p>
		<p>{PEOPLE_RULE_CAVEAT}</p>
	</section>

	<section class="product-section" aria-labelledby="collect-title">
		<h2 id="collect-title" class="section-heading">What we collect</h2>
		<ul>
			<li>{COLLECTED_FIELDS}</li>
			<li>{NEVER_COLLECTED}</li>
			<li>{OPT_OUT}</li>
			<li>The exact fields are in <a href={TELEMETRY_SOURCE_URL}>the event source</a>.</li>
		</ul>
	</section>
</section>
