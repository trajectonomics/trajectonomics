<script lang="ts">
import { currentPathname } from "../../client/location.svelte.js"
import { shellPanels } from "../../client/shell.svelte.js"
import FeedbackFaces from "./FeedbackFaces.svelte"
import { INSTALL_URL } from "./message"
</script>

<!-- One line above the top bar on every hosted page: the figures are made up, the Edit controls are off, and the way
	to get OpenRetire itself. The shell draws this after the top bar in the page order, so Tab starts in the navigation
	(#1659); order:-1 (an inline style, so the loopback stylesheet gains no hosted-only class) keeps it visually on top.
	The shell column already pads past the sidebar on a wide screen, so this strip needs no padding of its own. -->
<div
	role="note"
	aria-label="About this demo"
	inert={shellPanels.menu}
	style="order: -1"
	class="border-b border-border bg-muted text-xs text-muted-foreground print:hidden"
>
	<div
		class="flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-1.5 sm:px-6"
	>
		<p>Demo with made-up numbers. Changes are switched off.</p>
		<a
			href={INSTALL_URL}
			class="font-medium text-foreground underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
			>Get OpenRetire — free, on your computer</a
		>
		<FeedbackFaces pathname={currentPathname()} />
	</div>
</div>
