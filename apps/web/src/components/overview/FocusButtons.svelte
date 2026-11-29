<script lang="ts">
import { currentSearch } from "../../client/location.svelte.js"
import { withSearch } from "../../lib/view/links"
import type { FocusButton } from "../../lib/view/overview/focus"
import type { HeroWarning } from "../../lib/view/overview/hero"
import Badge from "../ui/Badge.svelte"
import { PRIMARY_ACTION } from "../ui/focus"
import SiteLink from "../ui/SiteLink.svelte"

interface Props {
	button: FocusButton | null
	/** The CLI's notes worth checking, in their order. */
	warnings: readonly HeroWarning[]
	/** "1 thing to check", "2 things to check", or null when the CLI states none. */
	warningsLabel: string | null
}

/** The focus point's one action when it has one, and beside it the notes the CLI asks the reader to check. */
let { button, warnings, warningsLabel }: Props = $props()
/** The anchor draws no tint of its own: the tone lives on the badge inside it, so it is never a primary action. */
const CHIP =
	"inline-flex rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
/** The first note's anchor, on the FI page, with the address's query string kept before the hash. */
const noteHref = $derived(
	warnings[0] === undefined ? "" : `${withSearch("/fi/", currentSearch())}#${warnings[0].anchor}`,
)
</script>

<div class="flex flex-wrap items-center gap-3">
	{#if button !== null}
		{#if button.external}
			<a data-primary-action href={button.href} class={PRIMARY_ACTION}>{button.label}</a>
		{:else}
			<SiteLink data-primary-action href={button.href} class={PRIMARY_ACTION}>{button.label}</SiteLink>
		{/if}
	{/if}
	{#if warnings.length > 0 && warningsLabel !== null}
		<a data-focus-chip href={noteHref} aria-label={warningsLabel} class={CHIP}>
			<Badge tone="warning">{warningsLabel}</Badge>
		</a>
	{/if}
</div>
