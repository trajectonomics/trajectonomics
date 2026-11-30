<script lang="ts">
import type { Snippet } from "svelte"
import type { Snapshot } from "../../lib/contract"
import { pageIcon } from "../../lib/view/page-icon"
import { pageMascot } from "../../lib/view/page-mascot"
import type { SnapshotState } from "../../lib/view/state"
import FirstRun from "./FirstRun.svelte"
import Icon from "./Icon.svelte"
import Mascot from "./Mascot.svelte"
import { SNAPSHOT_COMMAND } from "./snapshot-command"

interface Props {
	/** The page's heading, such as "Net worth". */
	title: string
	/** The figures' state: whichever state it is in decides the body. */
	state: SnapshotState
	/** The page's own path, so "View the demo" stays on the page. */
	pathname: string
	/** Renders the page from the ready figures. Runs only when they are ready. */
	children: Snippet<[Snapshot]>
	/** Decoration placed beside the heading, such as the Overview's mascot. Only a ready page shows it. */
	leading?: Snippet | undefined
	/** A control placed at the heading's right, such as the Cash flow page's link to Where money goes. */
	actions?: Snippet | undefined
	/** The viewing date's picker, or another control that needs the figures: it renders only when they are ready. */
	viewing?: Snippet<[Snapshot]> | undefined
}

let { title, state, pathname, children, leading, actions, viewing }: Props = $props()
const icon = $derived(pageIcon(pathname))
const mascot = $derived(pageMascot(pathname))
</script>

<section aria-labelledby="page-title" data-page-frame class="space-y-6">
	<header class="flex items-start gap-3">
		<div class="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 gap-y-2">
			<div class="flex min-h-10 min-w-0 items-center gap-3">
				{#if leading !== undefined && state.status === "ready"}
					{@render leading()}
				{:else if icon !== null}
					<span
						data-page-icon
						aria-hidden="true"
						class="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent print:hidden"
					>
						<Icon name={icon} class="size-5" />
					</span>
				{/if}
				<h1 id="page-title" class="min-w-0 text-xl font-semibold tracking-tight wrap-anywhere">
					{title}
				</h1>
			</div>
			{#if actions || (viewing && state.status === "ready")}
				<div class="flex w-full flex-wrap items-center justify-end gap-x-4 gap-y-2 sm:w-auto">
					{#if actions}{@render actions()}{/if}
					{#if viewing && state.status === "ready"}{@render viewing(state.snapshot)}{/if}
				</div>
			{/if}
		</div>
		{#if mascot !== null && leading === undefined && state.status === "ready"}
			<Mascot pose={mascot} size="sm" page eager />
		{/if}
	</header>
	{#if state.status === "loading"}
		<p role="status" class="text-muted-foreground">Loading…</p>
	{:else if state.status === "missing"}
		<FirstRun {pathname} />
	{:else if state.status === "invalid"}
		<div role="alert" class="rounded-lg border border-destructive p-4 text-sm">
			<p class="font-medium">These figures could not be read</p>
			<p class="mt-1 text-muted-foreground">{state.url} {state.reason}.</p>
			{#if state.details.length > 0}
				<ul class="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
					{#each state.details as detail, index (index)}
						<li>{detail}</li>
					{/each}
				</ul>
			{/if}
			<p class="mt-2 text-muted-foreground">
				Write new figures with <code class="font-mono">{SNAPSHOT_COMMAND}</code>.
			</p>
		</div>
	{:else}
		{@render children(state.snapshot)}
	{/if}
</section>
