<script lang="ts">
import type { StateIconName } from "../../lib/view/icon-names"
import { cx } from "./cx"
import Icon from "./Icon.svelte"

/** The states a figure, a check or a badge may be in. */
export type State = "ok" | "done" | "warning" | "behind" | "info" | "error"

interface Props {
	state: State
	/** The state in words, when the icon stands alone. Without it the icon is decoration beside a word. */
	label?: string | undefined
}

let { state, label }: Props = $props()

/** Each state's Slab Cut icon and its colour, written out so Tailwind finds the classes. */
const ICONS: Readonly<Record<State, { name: StateIconName; tone: string }>> = {
	ok: { name: "circle-check", tone: "text-success" },
	done: { name: "party-popper", tone: "text-accent" },
	warning: { name: "triangle-alert", tone: "text-warning" },
	behind: { name: "clock", tone: "text-info" },
	info: { name: "info", tone: "text-info" },
	error: { name: "circle-alert", tone: "text-destructive" },
}
const icon = $derived(ICONS[state])
</script>

<!-- A state as a shape: its icon in its colour. A label makes the icon stand alone; without one it sits beside a word. -->
<span
	role={label === undefined ? undefined : "img"}
	aria-label={label}
	aria-hidden={label === undefined ? "true" : undefined}
	class="inline-flex shrink-0 items-center"
>
	<Icon name={icon.name} class={cx("size-4", icon.tone)} />
</span>
