<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import type { Snippet } from "svelte"
import type { PresetName } from "../lib/plan-selection"

let {
	label,
	summary,
	names,
	preset,
	ondefault,
	onall,
	onnone,
	onconfident,
	children,
}: {
	label: string
	summary: string
	names: readonly string[]
	preset: PresetName | null
	ondefault: () => void
	onall: () => void
	onnone: () => void
	/** The Models menu's extra preset; absent menus never see the button. */
	onconfident?: () => void
	children: Snippet<[string]>
} = $props()

let open = $state(false)
let query = $state("")
let root: HTMLDivElement
let trigger: HTMLButtonElement
const panelId = $props.id()
const searchable = $derived(names.length > 8)

function toggle(): void {
	open = !open
	if (!open) query = ""
}

$effect(() => {
	if (!open) return
	function onPointer(event: PointerEvent): void {
		if (
			root instanceof HTMLElement &&
			event.target instanceof Node &&
			!root.contains(event.target)
		) {
			open = false
			query = ""
		}
	}
	function onKey(event: KeyboardEvent): void {
		if (event.key !== "Escape") return
		open = false
		query = ""
		trigger.focus()
	}
	document.addEventListener("pointerdown", onPointer)
	document.addEventListener("keydown", onKey)
	return () => {
		document.removeEventListener("pointerdown", onPointer)
		document.removeEventListener("keydown", onKey)
	}
})
</script>

<div class="filter-menu" bind:this={root}>
	<button
		class="filter-trigger"
		type="button"
		aria-expanded={open}
		aria-controls={panelId}
		bind:this={trigger}
		onclick={toggle}
	>
		<span class="filter-trigger-name">{label}:</span>
		<span class="filter-trigger-value">
			{summary} <span class="filter-caret" aria-hidden="true">▾</span>
		</span>
	</button>
	<div class="filter-panel" id={panelId} hidden={!open} role="group" aria-label={`${label} options`}>
		<div class="filter-presets" role="group" aria-label={`${label} preset`}>
			<button
				class="filter-preset"
				type="button"
				aria-pressed={preset === "all"}
				onclick={onall}
			>
				All
			</button>
			<button
				class="filter-preset"
				type="button"
				aria-pressed={preset === "default"}
				onclick={ondefault}
			>
				Default
			</button>
			{#if onconfident !== undefined}
				<button
					class="filter-preset"
					type="button"
					aria-pressed={preset === "confident"}
					onclick={onconfident}
				>
					High confidence
				</button>
			{/if}
			<button
				class="filter-preset"
				type="button"
				aria-pressed={preset === "none"}
				onclick={onnone}
			>
				None
			</button>
		</div>
		{#if searchable}
			<input
				class="filter-search"
				type="search"
				bind:value={query}
				placeholder={`Search ${label.toLowerCase()}`}
				aria-label={`Search ${label.toLowerCase()}`}
			/>
		{/if}
		{@render children(query)}
	</div>
</div>
