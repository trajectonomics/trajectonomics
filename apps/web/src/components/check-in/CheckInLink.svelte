<script lang="ts">
import type { Snippet } from "svelte"
import type { HTMLAnchorAttributes } from "svelte/elements"
import SiteLink from "../ui/SiteLink.svelte"

interface Props extends Omit<HTMLAnchorAttributes, "href"> {
	/** A page of the Dashboard, such as "/net-worth/". */
	href: string
	children: Snippet
}

let { href, children, ...rest }: Props = $props()
</script>

<!-- One way to follow from Check in to the page that answers the next question. -->
<SiteLink
	{href}
	class="rounded-md font-medium text-accent underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
	{...rest}
>
	{@render children()}
</SiteLink>
