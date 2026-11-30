<script lang="ts">
import { FEEDBACK_CHOICES, feedbackIssueUrl } from "./feedback"

let { pathname }: { pathname: string } = $props()
</script>

<div role="group" aria-label="Feedback on this demo" class="flex items-center gap-1">
	<span class="text-xs text-muted-foreground">Feedback</span>
	{#each FEEDBACK_CHOICES as choice (choice.id)}
		<a
			href={feedbackIssueUrl(choice.label, pathname)}
			target="_blank"
			rel="noopener"
			aria-label="Feedback: {choice.label}, opens GitHub in a new tab"
			title={choice.label}
			class="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
		>
			<!-- Slab Cut: an octagon face with square eyes and a mouth bar, drawn in fill like the icon set. -->
			<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
				<path
					fill-rule="evenodd"
					d="M5 1.5H11L14.5 5V11L11 14.5H5L1.5 11V5Z M5.5 4H10.5L12 5.5V10.5L10.5 12H5.5L4 10.5V5.5Z"
				/>
				<rect x="5" y="6" width="2" height="2" />
				<rect x="9" y="6" width="2" height="2" />
				{#if choice.id === "good"}
					<path d="M5 9H6.5L8 10L9.5 9H11V10.5H9.5L8 11.5L6.5 10.5H5Z" />
				{:else if choice.id === "okay"}
					<rect x="5" y="10" width="6" height="1.5" />
				{:else}
					<path d="M5.5 10H6.5L8 9L9.5 10H10.5V11.5H9.5L8 10.5L6.5 11.5H5.5Z" />
				{/if}
			</svg>
		</a>
	{/each}
</div>
