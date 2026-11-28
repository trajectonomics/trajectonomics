<script lang="ts">
import type { Snippet } from "svelte"
import { cx } from "./cx"
import StateIcon, { type State } from "./StateIcon.svelte"

interface Props {
	children: Snippet
	/** "accent" marks a state the reader must notice, such as demo data. Defaults to "neutral". */
	tone?: "neutral" | "accent" | "success" | "warning" | "info" | "done"
}

let { children, tone = "neutral" }: Props = $props()

/** The state icon a tinted tone draws beside its word, or null for the quiet tones. */
const ICON_STATES: Readonly<Record<NonNullable<Props["tone"]>, State | null>> = {
	neutral: null,
	accent: null,
	success: "ok",
	warning: "warning",
	info: "info",
	done: "done",
}
const iconState = $derived(ICON_STATES[tone])
</script>

<span
	class={cx(
		"inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium",
		tone === "neutral" && "border-border bg-secondary text-secondary-foreground",
		tone === "accent" && "border-accent text-accent",
		tone === "success" && "border-success-soft bg-success-soft text-success",
		tone === "warning" && "border-warning-soft bg-warning-soft text-warning",
		tone === "info" && "border-info-soft bg-info-soft text-info",
		tone === "done" && "border-accent-soft bg-accent-soft text-accent",
	)}
>
	{#if iconState !== null}<StateIcon state={iconState} />{/if}
	{@render children()}
</span>
