<script lang="ts">
import { focusIfBody, subscribeOutsideClick } from "../../client/menu"
import type { MilestoneJumps } from "../../lib/view/milestones/jumps"
import { cx } from "./cx"
import Icon from "./Icon.svelte"
import MilestoneJumpsMenu from "./MilestoneJumpsMenu.svelte"

interface Props {
	jumps: MilestoneJumps
	month: string
	onPick: (month: string) => unknown
}

let { jumps, month, onPick }: Props = $props()
let open = $state(false)
let root: HTMLDivElement | undefined = $state()
let button: HTMLButtonElement | undefined = $state()
const menuId = $props.id()
let initialIndex = $state(0)
const FIELD =
	"rounded-md border border-border bg-card px-2 py-1.5 text-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"

/** Shuts the menu and gives focus back to the button after a pick or Escape. */
function hide(): void {
	open = false
	button?.focus()
}

/** A Tab moves focus on by itself, so the button does not take it back. */
function dismiss(): void {
	open = false
}

function onOutsideClick(): void {
	open = false
	focusIfBody(button)
}

function onButtonKey(event: KeyboardEvent): void {
	if (event.key === "Escape") {
		if (open) hide()
		return
	}
	if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
	event.preventDefault()
	openOn(event.key === "ArrowUp")
}

/** Every way in opens here: ArrowUp on the last item; a click, Enter, Space or ArrowDown on the month on screen, or the first item. */
function openOn(last: boolean): void {
	initialIndex = last
		? jumps.reached.length + jumps.unreached.length - 1
		: Math.max(
				0,
				jumps.reached.findIndex((jump) => jump.month === month),
			)
	open = true
}

$effect(() => {
	if (!open || root === undefined) return
	return subscribeOutsideClick(root, onOutsideClick)
})
</script>

<!-- The Milestones button sits beside the month and year selects, which are native and cannot hold a menu. -->
<div bind:this={root} class="relative">
	<button
		type="button"
		bind:this={button}
		aria-haspopup="menu"
		aria-expanded={open}
		aria-controls={menuId}
		onclick={() => (open ? hide() : openOn(false))}
		onkeydown={onButtonKey}
		class={cx(FIELD, "flex items-center gap-1")}
	>
		Milestones
		<Icon name="chevron-down" class="size-3.5 shrink-0" />
	</button>
	{#if open}
		<MilestoneJumpsMenu
			{jumps}
			{month}
			id={menuId}
			{initialIndex}
			{onPick}
			onClose={hide}
			onDismiss={dismiss}
		/>
	{/if}
</div>
