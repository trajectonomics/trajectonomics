<script lang="ts">
import type { Forward } from "../../lib/view/start/forward"
import { BUTTON, PRIMARY } from "../guided/styles"
import SiteLink from "../ui/SiteLink.svelte"

interface Props {
	/** Where the screen goes next, and the skip it offers. */
	forward: Forward
	/** Whether an account form is open: the form's Add is then the one primary action. */
	formOpen: boolean
}

let { forward, formOpen }: Props = $props()
</script>

<div class="flex flex-wrap items-center gap-x-4 gap-y-3">
	<SiteLink
		href={forward.next.href}
		class="{forward.next.primary && !formOpen ? PRIMARY : BUTTON} inline-block"
		>{forward.next.label}</SiteLink
	>
	{#if forward.skip !== null}
		<SiteLink
			href={forward.skip.href}
			class="text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			>{forward.skip.label}</SiteLink
		>
	{/if}
</div>
