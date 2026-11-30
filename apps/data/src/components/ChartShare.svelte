<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import { downloadBlob } from "../client/chart-share"
import { chartFilename, chartPng, isShareAbort, nativeShare } from "../client/share-chart"
import { limitsToSearch } from "../lib/limits-url"
import type { PlanBar } from "../lib/plan-bars"
import type { LimitsView } from "../lib/plan-model-bars"
import type { PlanUnit } from "../lib/plan-unit"
import { shareUrl } from "../lib/share-url"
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
/** The address as it was when the menu opened; the chart's own state is layered over it. */
let searchAtOpen = $state<string | null>(null)
let shareButton: HTMLButtonElement | undefined

const shareLink = $derived(
	shareUrl(
		typeof window === "undefined"
			? (searchAtOpen ?? "")
			: `${window.location.origin}${window.location.pathname}${limitsToSearch(
					searchAtOpen ?? window.location.search,
					{
						view,
						window: chartWindow,
						unit,
					},
				)}`,
	),
)

/**
 * A change of view or of the plan and model filters (which redraw `bars`) makes every open link
 * stale, so the menu closes rather than pair one chart's words with another chart's address.
 */
$effect(() => {
	void view
	void chartWindow
	void unit
	void bars
	void day
	menuOpen = false
})

function openMenu(): void {
	searchAtOpen = typeof window === "undefined" ? "" : window.location.search
	menuOpen = true
}

function onKeydown(event: KeyboardEvent): void {
	if (event.key !== "Escape" || !menuOpen) return
	event.preventDefault()
	menuOpen = false
	shareButton?.focus()
}

async function download(): Promise<void> {
	status = ""
	try {
		downloadBlob(await chartPng(shareState), filename)
		status = "PNG saved"
	} catch {
		status = "Could not save the PNG"
		openMenu()
	}
}

async function share(): Promise<void> {
	status = ""
	try {
		if (!(await nativeShare(shareState, shareUrl(window.location.href)))) {
			openMenu()
		}
	} catch (error) {
		if (isShareAbort(error)) return
		status = "Could not share"
		openMenu()
	}
}

async function copy(): Promise<void> {
	try {
		if (navigator.clipboard === undefined) throw new Error("Clipboard unavailable")
		await navigator.clipboard.writeText(shareUrl(window.location.href))
		status = "Link copied"
	} catch {
		status = "Could not copy the link"
	}
}
</script>

<svelte:window onkeydown={onKeydown} />

<div class="chart-share">
	<div class="chart-share-actions" role="group" aria-label="Share the chart">
		<button
			class="window-tab"
			type="button"
			onclick={download}
			disabled={bars.length === 0}
		>
			Download PNG
		</button>
		<button
			bind:this={shareButton}
			class="window-tab"
			type="button"
			onclick={share}
			disabled={bars.length === 0}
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
				href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(takeaway)}&url=${encodeURIComponent(shareLink)}`}
				target="_blank"
				rel="noopener noreferrer"
			>
				Post on X
			</a>
			<a
				class="window-tab"
				href={`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(shareLink)}`}
				target="_blank"
				rel="noopener noreferrer"
			>
				Share on LINE
			</a>
			<a
				class="window-tab"
				href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareLink)}`}
				target="_blank"
				rel="noopener noreferrer"
			>
				Share on Facebook
			</a>
		</div>
	{/if}
	<p
		class="chart-share-status"
		class:visually-hidden={status === ""}
		role="status"
		aria-live="polite"
	>
		{status}
	</p>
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

	@media (pointer: coarse) {
		.chart-share .window-tab {
			min-height: 44px;
		}
	}
</style>
