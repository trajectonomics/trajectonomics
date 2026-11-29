<script lang="ts">
import { PERSON_ICON_NODES } from "./person-icon"
</script>

<!-- Lucide's "user", drawn beside a person's name: decoration, so the reader does not hear it. -->
<svg
	xmlns="http://www.w3.org/2000/svg"
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width="2"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
	class="size-4"
>
	{#each PERSON_ICON_NODES as [tag, attrs]}
		<svelte:element this={tag} {...attrs} />
	{/each}
</svg>
