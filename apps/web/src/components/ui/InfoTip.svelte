<script lang="ts">
import type { Snippet } from "svelte"
import { cx } from "./cx"

interface Props {
	/** The button's accessible name, such as "How the chance is worked out". */
	label: string
	/** The disclosure's body: words, facts and links. */
	children: Snippet
	/** Which edge of the button the body lines up with. */
	align?: "start" | "end"
}

let { label, children, align = "start" }: Props = $props()
const id = $props.id()
let open = $state(false)
let pinned = $state(false)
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

function onPointerEnter(event: PointerEvent): void {
	if (event.pointerType === "mouse") open = true
}

function onPointerLeave(event: PointerEvent): void {
	if (event.pointerType === "mouse" && !pinned) open = false
}

function onKey(event: KeyboardEvent): void {
	if (event.key !== "Escape" || !open) return
	event.preventDefault()
	close()
	button?.focus()
}

function onOutside(event: PointerEvent): void {
	const target = event.target
	if (!open || root === undefined || (target instanceof Node && root.contains(target))) return
	close()
}

function onFocusOut(event: FocusEvent): void {
	if (!open || root === undefined) return
	const next = event.relatedTarget
	if (next instanceof Node && root.contains(next)) return
	close()
}
</script>

<svelte:window onkeydown={onKey} onpointerdown={onOutside} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<span
	bind:this={root}
	class="relative inline-flex align-middle"
	onpointerenter={onPointerEnter}
	onpointerleave={onPointerLeave}
	onfocusout={onFocusOut}
>
	<button
		type="button"
		bind:this={button}
		data-info-tip
		aria-label={label}
		aria-expanded={open}
		aria-controls={id}
		onclick={toggle}
		class="rounded-full text-muted-foreground hover:text-foreground print:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
	>
		<svg
			class="size-4"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			stroke-linecap="round"
			aria-hidden="true"
			focusable="false"
		>
			<circle cx="12" cy="12" r="9" />
			<path d="M12 11v5" />
			<path d="M12 8h.01" />
		</svg>
	</button>
	{#if open}
		<div
			id={id}
			data-info-tip-body
			class={cx(
				"absolute top-full z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-md border border-border bg-popover p-3 text-sm text-popover-foreground shadow-md",
				align === "end" ? "right-0" : "left-0",
			)}
		>
			{@render children()}
		</div>
	{/if}
	<div class="hidden text-sm print:block" aria-hidden="true">{@render children()}</div>
</span>
