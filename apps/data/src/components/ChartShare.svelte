<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { onMount } from "svelte"
import { downloadBlob } from "../client/chart-share"
import { chartFilename, chartPng, isShareAbort, nativeShare } from "../client/share-chart"
import type { PlanBar } from "../lib/plan-bars"
import type { LimitsView } from "../lib/plan-model-bars"
import type { PlanUnit } from "../lib/plan-unit"
import type { PeakWindowKey } from "../lib/types"

let {
	bars,
	view,
	window: chartWindow,
	unit,
	day,
	takeaway,
}: {
	bars: PlanBar[]
	view: LimitsView
	window: PeakWindowKey
	unit: PlanUnit
	day: string
	takeaway: string
} = $props()

const shareState = $derived({ bars, view, window: chartWindow, unit, day, takeaway })
const filename = $derived(chartFilename(shareState))
const uid = $props.id()
const menuId = `chart-share-menu-${uid}`

let menuOpen = $state(false)
let status = $state("")
let pageUrl = $state("")

onMount(() => {
	pageUrl = window.location.href
})

async function download(): Promise<void> {
	status = ""
	try {
		downloadBlob(await chartPng(shareState), filename)
		status = "PNG saved"
	} catch {
		status = "Could not save the PNG"
	}
}

async function share(): Promise<void> {
	status = ""
	try {
		if (!(await nativeShare(shareState, window.location.href))) {
			pageUrl = window.location.href
			menuOpen = !menuOpen
		}
	} catch (error) {
		if (!isShareAbort(error)) status = "Could not share"
	}
}

async function copy(): Promise<void> {
	try {
		if (navigator.clipboard === undefined) throw new Error("Clipboard unavailable")
		await navigator.clipboard.writeText(window.location.href)
		status = "Link copied"
		menuOpen = false
	} catch {
		status = "Could not copy the link"
	}
}
</script>

<div class="chart-share">
	<div class="chart-share-actions" role="group" aria-label="Share the chart">
		<button class="window-tab" type="button" onclick={download}>Download PNG</button>
		<button
			class="window-tab"
			type="button"
			onclick={share}
			aria-expanded={menuOpen}
			aria-controls={menuOpen ? menuId : undefined}
		>
			Share
		</button>
	</div>
	{#if menuOpen}
		<div id={menuId} class="chart-share-menu" role="group" aria-label="Share options">
			<button class="window-tab" type="button" onclick={copy}>Copy link</button>
			<a
				class="window-tab"
				href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(takeaway)}&url=${encodeURIComponent(pageUrl)}`}
				target="_blank"
				rel="noopener noreferrer"
			>
				Post on X
			</a>
			<a
				class="window-tab"
				href={`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(pageUrl)}`}
				target="_blank"
				rel="noopener noreferrer"
			>
				Share on LINE
			</a>
			<a
				class="window-tab"
				href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(pageUrl)}`}
				target="_blank"
				rel="noopener noreferrer"
			>
				Share on Facebook
			</a>
		</div>
	{/if}
	<p class="chart-share-status" role="status" aria-live="polite">{status}</p>
</div>

<style>
	.chart-share {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 10px;
		margin: 10px 0 0;
	}

	.chart-share-actions,
	.chart-share-menu {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 8px;
	}

	.chart-share-menu {
		padding: 6px 0;
		border-top: 1px solid var(--ds-color-border);
	}

	.chart-share-menu a {
		display: inline-flex;
		align-items: center;
		text-decoration: none;
	}

	.chart-share-status {
		flex-basis: 100%;
		margin: 0;
		font-family: var(--font-meta);
		font-size: 11px;
		color: var(--ds-color-muted-foreground);
	}

	.chart-share-status:empty {
		display: none;
	}

	@media (pointer: coarse) {
		.chart-share .window-tab {
			min-height: 44px;
		}
	}
</style>
