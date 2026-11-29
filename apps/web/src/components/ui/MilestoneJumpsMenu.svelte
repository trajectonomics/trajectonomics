<script lang="ts">
import { focusedMenuItem, focusMenuItem, menuItemCount } from "../../client/menu"
import type { Jump, MilestoneJumps } from "../../lib/view/milestones/jumps"
import { menuTarget } from "../../lib/view/plans/menu"
import { cx } from "./cx"

interface Props {
	jumps: MilestoneJumps
	month: string
	id: string
	/** The choice that takes focus as the menu opens: the current month, the first, or the last. */
	initialIndex: number
	onPick: (month: string) => unknown
	onClose: () => void
	onDismiss: () => void
}

let { jumps, month, id, initialIndex, onPick, onClose, onDismiss }: Props = $props()
let menu: HTMLDivElement | undefined = $state()

// On opening, focus the choice the button's key named, as a keyboard reader expects.
$effect(() => {
	if (menu !== undefined) focusMenuItem(menu, initialIndex)
})

function onKeydown(event: KeyboardEvent): void {
	if (event.key === "Escape") {
		event.preventDefault()
		onClose()
		return
	}
	// Tab is not caught: the items are out of the tab order, so focus moves on and the menu shuts.
	if (event.key === "Tab") {
		onDismiss()
		return
	}
	if (menu === undefined) return
	const next = menuTarget(event.key, focusedMenuItem(menu), menuItemCount(menu))
	if (next === null) return
	event.preventDefault()
	focusMenuItem(menu, next)
}

function pick(jump: Jump): void {
	onPick(jump.month)
	onClose()
}
</script>

<!-- The reached Milestones first, then the unreached ones, which stay focusable but do nothing. -->
<div
	bind:this={menu}
	{id}
	role="menu"
	aria-label="Milestones"
	tabindex="-1"
	onkeydown={onKeydown}
	class="absolute top-full left-0 z-30 mt-1 max-h-[70vh] w-64 max-w-[80vw] overflow-y-auto rounded-md border border-border bg-card p-1 shadow-lg"
>
	{#each jumps.reached as jump (jump.id)}
		<button
			type="button"
			role="menuitem"
			tabindex="-1"
			aria-label={`${jump.label}, ${jump.monthText}`}
			aria-current={month === jump.month ? "date" : undefined}
			onclick={() => pick(jump)}
			class={cx(
				"flex w-full items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
				month === jump.month
					? "bg-secondary font-medium text-foreground"
					: "text-foreground hover:bg-muted",
			)}
		>
			<span class="min-w-0 truncate">
				{#if jump.unnamed}<code>{jump.label}</code>{:else}{jump.label}{/if}
			</span>
			<span class="shrink-0 text-muted-foreground">{jump.monthText}</span>
		</button>
	{/each}
	{#if jumps.unreached.length > 0}
		<div role="separator" class="my-1 border-t border-border"></div>
		{#each jumps.unreached as jump (jump.id)}
			<button
				type="button"
				role="menuitem"
				tabindex="-1"
				aria-disabled="true"
				class="flex w-full cursor-not-allowed items-center rounded-md px-2.5 py-1.5 text-left text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			>
				{#if jump.unnamed}<code>{jump.label}</code>{:else}{jump.label}{/if} · not reached
			</button>
		{/each}
	{/if}
</div>
