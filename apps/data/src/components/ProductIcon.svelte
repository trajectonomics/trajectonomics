<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import type { ProductIconName } from "../lib/product-icons"

let { name }: { name: ProductIconName } = $props()
</script>

<svg
	class="product-icon"
	viewBox="0 0 16 16"
	aria-hidden="true"
	focusable="false"
	fill="none"
	stroke="currentColor"
	stroke-width="1.3"
	stroke-linecap="round"
	stroke-linejoin="round"
>
	{#if name === "people"}
		<circle cx="5.8" cy="5.4" r="2.1" />
		<path d="M2.2 13.2c0-2.2 1.6-3.8 3.6-3.8s3.6 1.6 3.6 3.8" />
		<circle cx="11.4" cy="5" r="1.5" />
		<path d="M10.6 9.1c1.9-.1 3.2 1.4 3.2 3.4" />
	{:else if name === "star"}
		<path d="M8 1.9l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.6l-3.8 2.1.7-4.3-3.1-3 4.3-.6z" />
	{:else if name === "download"}
		<path d="M8 1.8v7.6" />
		<path d="M4.8 6.6L8 9.8l3.2-3.2" />
		<path d="M2.6 12.8h10.8" />
	{:else if name === "dollar"}
		<path d="M8 1.5v13" />
		<path d="M11 4.5H6.6a2 2 0 000 4h2.8a2 2 0 010 4H5" />
	{:else if name === "phone"}
		<rect x="4.5" y="1.8" width="7" height="12.4" rx="1.4" />
		<path d="M7.2 11.8h1.6" />
	{:else if name === "eye"}
		<path d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4S1.5 8 1.5 8z" />
		<circle cx="8" cy="8" r="1.9" />
	{:else if name === "calendar"}
		<rect x="2" y="3" width="12" height="11" rx="1.5" />
		<path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
	{:else if name === "week"}
		<circle cx="8" cy="8" r="6" />
		<path d="M8 4.5V8l2.6 1.6" />
	{:else if name === "machine"}
		<rect x="1.8" y="3.2" width="12.4" height="9.2" rx="1.4" />
		<path d="M4.8 6h6.4M5.6 14h4.8" />
		<path d="M2.6 13.4L13.4 2.6" />
	{:else if name === "check"}
		<path d="M2.8 8.4l3.4 3.2L13.2 4.4" />
	{:else if name === "cross"}
		<path d="M4 4l8 8M12 4l-8 8" />
	{/if}
</svg>
