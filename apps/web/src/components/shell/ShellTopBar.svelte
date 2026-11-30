<script lang="ts">
import { afterNavigate } from "$app/navigation"
import { shellPanels } from "../../client/shell.svelte.js"
import { ONE_PLAN_MVP } from "../../lib/view/mvp"
import type { PlanRow } from "../../lib/view/plans/rows"
import type { Span } from "../../lib/view/viewing-date/span"
import { cx } from "../ui/cx"
import NavIcon from "./NavIcon.svelte"
import PlanButton from "./PlanButton.svelte"
import SnapshotStatus from "./SnapshotStatus.svelte"
import ViewingGroup from "./ViewingGroup.svelte"
import type { Viewing } from "./viewing"

interface Props {
	/** The Scenario names the Snapshot holds, and the one the pages show. */
	names: readonly string[]
	selected: string
	onPlan: (name: string) => unknown
	/** What the Snapshot says of each plan, for the Main tag. */
	rows?: readonly PlanRow[]
	/** Whether the server answers Edits, so the plan menu offers a new plan. */
	editable?: boolean
	/** The viewing date's menu, built by the layout only when the Snapshot is ready and the page uses it. */
	viewing?: Viewing | null
	/** The Year / Month switch, on the pages whose answer changes with the span (web ADR 0047). */
	spanControl?: { value: Span; onChange: (value: Span) => unknown } | null
}

let {
	names,
	selected,
	onPlan,
	rows = [],
	editable = false,
	viewing = null,
	spanControl = null,
}: Props = $props()

let menuButton: HTMLButtonElement | undefined = $state()
let wasOpen = false

// When the menu drawer closes, focus goes back to the button that opened it, so a keyboard reader keeps
// their place. The button is hidden on a wide screen, where the drawer never opens.
$effect(() => {
	const open = shellPanels.menu
	if (wasOpen && !open) menuButton?.focus()
	wasOpen = open
})

// A link in the drawer is followed, so SvelteKit puts focus back on the body: the menu button takes it again.
afterNavigate(() => {
	if (!shellPanels.menuFocusPending) return
	shellPanels.menuFocusPending = false
	menuButton?.focus()
})

const BUTTON = cx(
	"inline-flex size-[34px] shrink-0 items-center justify-center rounded-md border border-border bg-card",
	"text-muted-foreground hover:text-foreground",
	"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
)
</script>

<!-- The menu button (narrow screens) and the plan switcher: which plan the pages show. -->
<header class="print:hidden sticky top-0 z-20 border-b border-border bg-background">
	<div
		class={cx(
			"mx-auto flex w-full max-w-6xl items-center gap-2 px-4 py-2 sm:gap-3 sm:px-6",
			spanControl && "flex-wrap",
		)}
	>
		<button
			type="button"
			bind:this={menuButton}
			class={cx(BUTTON, "lg:hidden")}
			aria-controls="page-menu"
			aria-expanded={shellPanels.menu}
			aria-label="Open the menu"
			title="Open the menu"
			onclick={() => shellPanels.openMenu()}
		>
			<NavIcon name="menu" />
		</button>
		<div class="min-w-0 flex-1">
			<!-- One-plan MVP: hidden while ONE_PLAN_MVP is on (web ADR 0049). -->
			{#if !ONE_PLAN_MVP}
				<PlanButton {names} {selected} onChange={onPlan} {editable} {rows} />
			{/if}
		</div>
		{#if viewing || spanControl}
			<ViewingGroup {viewing} {spanControl} />
		{/if}
	</div>
	<SnapshotStatus />
</header>
