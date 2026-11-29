<script lang="ts">
import type { JumpOption } from "../../lib/view/viewing-date/jump"
import { cx } from "../ui/cx"

interface Props {
	options: readonly JumpOption[]
	active: number
	current: string
	pick: (option: JumpOption) => void
}

let { options, active, current, pick }: Props = $props()

const items: (HTMLElement | undefined)[] = $state([])
const monthsAt = $derived(options.findIndex((one) => one.kind === "month"))
const taxYearsAt = $derived(options.findIndex((one) => one.kind === "tax-year"))
const reportingYearsAt = $derived(options.findIndex((one) => one.kind === "year"))
const groupAt = $derived(
	reportingYearsAt >= 0 ? reportingYearsAt : monthsAt >= 0 ? monthsAt : taxYearsAt,
)
const groupLabel = $derived(
	reportingYearsAt >= 0 ? "Years" : monthsAt >= 0 ? "Months" : taxYearsAt >= 0 ? "Tax years" : "",
)

// A key that moves the active option keeps it in sight inside the scrolling list.
$effect(() => {
	if (active >= 0) items[active]?.scrollIntoView({ block: "nearest" })
})
// Opening the list shows the month, or the tax year, the page is on.
$effect(() => {
	const index = options.findIndex((one) => one.id === current)
	if (index >= 0) items[index]?.scrollIntoView({ block: "center" })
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
		{#if index === groupAt}
			<li
				role="presentation"
				class="px-2 pt-2 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
			>
				{groupLabel}
			</li>
		{/if}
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
