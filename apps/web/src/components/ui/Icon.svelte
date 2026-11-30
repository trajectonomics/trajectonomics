<script lang="ts">
import { type IconName as BrandIconName, ICONS } from "@trajectonomics/brand/current/icons.mjs"
import type { StateIconName } from "../../lib/view/icon-names"
import type { FlowIconName } from "../../lib/view/plan-items/flow-icon"
import type { IconName } from "../../lib/view/routes"

interface Props {
	/** The icon's Slab Cut name, such as "house" or "circle-check". The brand set must hold every Dashboard name. */
	name: (IconName | StateIconName | FlowIconName | "user") & BrandIconName
	/** Classes for the SVG, such as its size and colour. */
	class?: string | undefined
}

let { name, class: className }: Props = $props()

const elements = $derived(ICONS[name])
</script>

<!-- An icon beside a label or on its own: decoration, so the reader does not hear it. -->
<svg
	xmlns="http://www.w3.org/2000/svg"
	viewBox="0 0 24 24"
	fill="currentColor"
	aria-hidden="true"
	focusable="false"
	class={className}
>
	{#each elements as [tag, attrs]}
		<svelte:element this={tag} {...attrs} />
	{/each}
</svg>
