<script lang="ts">
import type { Snippet } from "svelte"
import { cx } from "./cx"

interface Props {
	/** The button's accessible name, such as "How the chance is worked out". */
	label: string
	/** The disclosure's body: words, facts and links. */
	children: Snippet
	/** Which edge of the button the body lines up with, from a small screen up. A phone shows it as a bottom sheet. */
	align?: "start" | "end"
}

let { label, children, align = "start" }: Props = $props()
const id = $props.id()
let open = $state(false)
let pinned = $state(false)
let focused = $state(false)
let root: HTMLSpanElement | undefined = $state()
let button: HTMLButtonElement | undefined = $state()

function close(): void {
	open = false
	pinned = false
}

function toggle(): void {
	pinned = !pinned
	open = pinned
}

function hover(event: PointerEvent, on: boolean): void {
	if (event.pointerType === "mouse" && !pinned) open = on
}

/** Escape closes this tip only when it is open; focus goes back to the button only when it was inside. */
function onKey(event: KeyboardEvent): void {
	if (event.key !== "Escape" || !open) return
	event.preventDefault()
	close()
	if (focused) button?.focus()
}

function onOutside(event: PointerEvent): void {
	const target = event.target
	if (!open || root === undefined || (target instanceof Node && root.contains(target))) return
	close()
}

/** Focus moving to another control closes it; a press on the body's own text (no new focus) does not. */
function onFocusOut(event: FocusEvent): void {
	const next = event.relatedTarget
	if (next instanceof Node && root?.contains(next)) return
	focused = false
	if (open && next !== null) close()
}
</script>

<svelte:window onkeydown={onKey} onpointerdown={onOutside} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<span
	bind:this={root}
	class="relative inline-flex align-middle"
	onpointerenter={(event) => hover(event, true)}
	onpointerleave={(event) => hover(event, false)}
	onfocusin={() => (focused = true)}
	onfocusout={onFocusOut}
>
	<button
		type="button"
		bind:this={button}
		data-info-tip
		aria-label={label}
		aria-expanded={open}
		aria-controls={open ? id : undefined}
		onclick={toggle}
		class="rounded-full text-muted-foreground hover:text-foreground print:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
	>
		<svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false">
			<circle cx="12" cy="12" r="9" />
			<path d="M12 11v5" />
			<path d="M12 8h.01" />
		</svg>
	</button>
	{#if open}
		<!-- From a small screen up the body hangs under the button, its gap padded so a mouse can cross it; a phone gets a bottom sheet. -->
		<div
			id={id}
			data-info-tip-body
			class={cx(
				"fixed inset-x-4 bottom-4 z-30 print:hidden sm:absolute sm:inset-x-auto sm:bottom-auto sm:top-full sm:w-72 sm:pt-2",
				align === "end" ? "sm:right-0" : "sm:left-0",
			)}
		>
			<div class="max-h-[60vh] overflow-y-auto rounded-md border border-border bg-popover p-3 text-sm text-popover-foreground shadow-md sm:max-h-none">
				{@render children()}
			</div>
		</div>
	{/if}
	<div class="hidden text-sm print:block" aria-hidden="true">{@render children()}</div>
</span>
