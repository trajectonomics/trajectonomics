<script lang="ts">
import { START_WORDS as W } from "../../lib/view/start/words"
import SiteLink from "../ui/SiteLink.svelte"
</script>

<!-- A plan the setup did not make: one sentence and the Plan page, with no step content (design A). -->
<div class="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-4 px-6">
	<header>
		<h1 class="text-2xl font-semibold tracking-tight wrap-anywhere">
			{W.madeInTraj}
			<SiteLink
				href="/projection/"
				class="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
				>{W.changeOnPlan}</SiteLink
			>
		</h1>
	</header>
</div>
