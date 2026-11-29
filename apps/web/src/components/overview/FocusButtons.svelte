<script lang="ts">
import type { FocusButton } from "../../lib/view/overview/focus"
import { PRIMARY_ACTION } from "../ui/focus"
import SiteLink from "../ui/SiteLink.svelte"

interface Props {
	button: FocusButton
}

let { button }: Props = $props()
</script>

<!-- The focus point's one action, whether it stays on the Dashboard or leaves it. -->
<div class="flex flex-wrap items-center gap-3">
	{#if button.external}
		<a data-primary-action href={button.href} class={PRIMARY_ACTION}>{button.label}</a>
	{:else}
		<SiteLink data-primary-action href={button.href} class={PRIMARY_ACTION}>{button.label}</SiteLink>
	{/if}
</div>
