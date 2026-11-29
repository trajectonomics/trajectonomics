<script lang="ts">
import type { FlowIconName } from "../../lib/view/plan-items/flow-icon"
import type { IconName } from "../../lib/view/routes"
import { ICON_NODES, type IconElement } from "../shell/nav-icons"
import { FLOW_ICON_NODES } from "./flow-icons"
import { STATE_ICON_NODES, type StateIconName } from "./state-icons"

interface Props {
	/** The icon's Lucide name, such as "house" or "circle-check". */
	name: IconName | StateIconName | FlowIconName
	/** Classes for the SVG, such as its size and colour. */
	class?: string | undefined
}

let { name, class: className }: Props = $props()

/** The navigation's icons, the states' icons and the planner's category icons, drawn the same way. */
const ICONS: Readonly<Record<IconName | StateIconName | FlowIconName, readonly IconElement[]>> = {
	...ICON_NODES,
	...STATE_ICON_NODES,
	...FLOW_ICON_NODES,
}
const elements = $derived(ICONS[name])
</script>

<!-- An icon beside a label or on its own: decoration, so the reader does not hear it. -->
<svg
	xmlns="http://www.w3.org/2000/svg"
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="2"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
	class={className}
>
	{#each elements as [tag, attrs]}
		<svelte:element this={tag} {...attrs} />
	{/each}
</svg>
