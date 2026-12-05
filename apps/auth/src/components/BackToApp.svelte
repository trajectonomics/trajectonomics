<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.

/**
 * The hand-back to a native app. The browser will not open an app's own scheme from script
 * without a tap, so the page shows this link and the person taps it.
 */
let {
	title,
	text,
	openLabel,
	href,
}: { title: string; text: string; openLabel: string; href: string } = $props()
</script>

<div class="panel">
	<h1 class="page-title">{title}</h1>
	<p class="muted">{text}</p>
	<div class="button-row">
		<a class="button button-primary" {href}>{openLabel}</a>
	</div>
</div>
