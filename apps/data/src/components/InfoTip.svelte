<script lang="ts">
// biome-ignore-all lint/correctness/noUnusedImports: Biome does not read a Svelte template, so it cannot see the imports it renders.
// biome-ignore-all lint/correctness/noUnusedVariables: Biome does not read a Svelte template, so it cannot see these.
import type { Snippet } from "svelte"
import { placeInfoPanel } from "../client/info-tip"

let {
	label,
	children,
}: {
	label: string
	children?: Snippet
} = $props()

const id = $props.id()
const panelId = `${id}-panel`
</script>

<button class="info-tip" type="button" popovertarget={panelId} aria-label={label}>
	<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
		<circle cx="8" cy="8" r="6.75" fill="none" stroke="currentColor" stroke-width="1.25" />
		<path
			d="M8 7.25v4"
			fill="none"
			stroke="currentColor"
			stroke-width="1.5"
			stroke-linecap="round"
		/>
		<circle cx="8" cy="4.75" r="1" fill="currentColor" />
	</svg>
</button>

<div
	id={panelId}
	class="info-tip-panel"
	popover
	role="dialog"
	aria-label={label}
	tabindex="-1"
	ontoggle={placeInfoPanel}
>
	{@render children?.()}
</div>
