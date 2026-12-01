<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { ProductState } from "../client/product.svelte"
import { PRODUCT_TILE_IDS } from "../core/product-payload"
import { COUNT_STEP_ICONS } from "../lib/product-icons"
import {
	BREAKDOWN_LABEL,
	BREAKDOWN_NOTE,
	COLLECT_HEADING,
	COLLECT_NEVER,
	COLLECT_SENT,
	COUNT_STEPS,
	COUNTING_HEADING,
	COUNTING_LABEL,
	EVENT_SOURCE_LABEL,
	NEVER_HEADING,
	OPT_OUT_COMMANDS,
	OPT_OUT_LABEL,
	PEOPLE_LABEL,
	PEOPLE_NOTE,
	PEOPLE_RULE,
	PEOPLE_RULE_CAVEAT,
	PRODUCT_LEDE,
	PRODUCT_LOAD_ERROR,
	PRODUCT_LOADING,
	PRODUCT_RETRY,
	SENT_DESTINATION,
	SENT_HEADING,
	SENT_LABEL,
	SENT_TIP,
	TELEMETRY_SOURCE_URL,
} from "../lib/product-words"
import InfoTip from "./InfoTip.svelte"
import ProductIcon from "./ProductIcon.svelte"
import ProductPageViews from "./ProductPageViews.svelte"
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
		<div class="product-intro">
			<p>{PRODUCT_LEDE}</p>
			<InfoTip label={BREAKDOWN_LABEL}><p>{BREAKDOWN_NOTE}</p></InfoTip>
		</div>
	</header>

	{#if product.status === "loading"}
		<div class="state-panel" role="status"><p>{PRODUCT_LOADING}</p></div>
	{:else if product.status === "error"}
		<div class="state-panel" role="alert">
			<p>{PRODUCT_LOAD_ERROR}</p>
			<button class="retry-button" type="button" onclick={() => void product.load()}
				>{PRODUCT_RETRY}</button
			>
		</div>
	{:else if payload !== null}
		<div class="product-grid">
			{#each PRODUCT_TILE_IDS as metric (metric)}
				<ProductTile
					{metric}
					data={payload.metrics[metric] ?? null}
					note={metric === "weekly_people" ? PEOPLE_NOTE : null}
					noteLabel={metric === "weekly_people" ? PEOPLE_LABEL : null}
				/>
			{/each}
			<ProductPageViews data={payload.metrics.site_page_views ?? null} />
		</div>
	{/if}

	<!-- The disclosure is static: it stays visible even when a read fails. -->
	<section class="product-section" aria-labelledby="counting-title">
		<div class="section-heading-row">
			<h2 id="counting-title" class="section-heading">{COUNTING_HEADING}</h2>
			<InfoTip label={COUNTING_LABEL}>
				<p>{PEOPLE_RULE}</p>
				<p>{PEOPLE_RULE_CAVEAT}</p>
			</InfoTip>
		</div>
		<ol class="count-steps">
			{#each COUNT_STEPS as step, index (step)}
				<li class="count-step">
					<ProductIcon name={COUNT_STEP_ICONS[index] ?? "calendar"} />
					<span>{step}</span>
				</li>
			{/each}
		</ol>
	</section>

	<section class="product-section" aria-labelledby="collect-title">
		<h2 id="collect-title" class="section-heading">{COLLECT_HEADING}</h2>
		<div class="collect-cards">
			<article class="collect-card" data-role="sent">
				<h3 class="collect-heading">
					<ProductIcon name="check" />
					<span>{SENT_HEADING}</span>
				</h3>
				<ul class="collect-chips">
					{#each COLLECT_SENT as field (field)}
						<li class="collect-chip">{field}</li>
					{/each}
				</ul>
				<div class="collect-destination">
					<span>{SENT_DESTINATION}</span>
					<InfoTip label={SENT_LABEL}><p>{SENT_TIP}</p></InfoTip>
				</div>
			</article>
			<article class="collect-card" data-role="never">
				<h3 class="collect-heading">
					<ProductIcon name="cross" />
					<span>{NEVER_HEADING}</span>
				</h3>
				<ul class="collect-chips">
					{#each COLLECT_NEVER as field (field)}
						<li class="collect-chip">{field}</li>
					{/each}
				</ul>
			</article>
		</div>
		<div class="collect-opt-out">
			<p class="collect-opt-out-label">{OPT_OUT_LABEL}</p>
			<ul class="collect-chips">
				{#each OPT_OUT_COMMANDS as command (command)}
					<li class="collect-chip collect-code">{command}</li>
				{/each}
			</ul>
			<a class="collect-source" href={TELEMETRY_SOURCE_URL}>{EVENT_SOURCE_LABEL}</a>
		</div>
	</section>
</section>
