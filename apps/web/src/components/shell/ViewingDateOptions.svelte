<script lang="ts">
import type { JumpOption } from "../../lib/view/viewing-date/jump"
import { cx } from "../ui/cx"

interface Props {
	options: readonly JumpOption[]
	active: number
	pick: (option: JumpOption) => void
}

let { options, active, pick }: Props = $props()

const items: (HTMLElement | undefined)[] = $state([])

// A key that moves the active option keeps it in sight inside the scrolling list.
$effect(() => {
	if (active >= 0) items[active]?.scrollIntoView({ block: "nearest" })
})
</script>

<!-- The list stays beside the input's focus: a pointer press must not blur it before the choice is made. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<ul
	id="viewing-date-list"
	role="listbox"
	aria-label="Viewing dates"
	class="absolute top-full right-0 z-30 mt-1 max-h-[60vh] w-64 max-w-[80vw] overflow-y-auto rounded-md border border-border bg-card p-1 shadow-lg"
	onpointerdown={(event) => event.preventDefault()}
>
	{#each options as option, index (option.id)}
		<!-- Keyboard choices are handled by the combobox: the options stay out of the tab order. -->
		<!-- svelte-ignore a11y_click_events_have_key_events -->
		<li
			bind:this={items[index]}
			id={`viewing-date-option-${index}`}
			role="option"
			aria-selected={index === active}
			class={cx(
				"flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm text-foreground",
				index === active && "bg-secondary",
			)}
			onclick={() => pick(option)}
		>
			<span class="min-w-0 truncate">{option.label}</span>
			{#if option.detail}<span class="ml-auto shrink-0 text-muted-foreground">{option.detail}</span>{/if}
		</li>
	{/each}
</ul>
