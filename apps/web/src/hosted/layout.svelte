<script lang="ts">
import type { Snippet } from "svelte"
import HostedFence from "../components/hosted/HostedFence.svelte"
import HostedNotice from "../components/hosted/HostedNotice.svelte"
import Layout from "../routes/+layout.svelte"

// The hosted build's root layout: the loopback layout with the fence around the whole, and the notice
// handed to the shell, which draws it after the top bar in the page order (#1659) — Tab starts in the
// navigation, and the notice keeps itself visually on top.
let { children }: { children: Snippet } = $props()
</script>

{#snippet page()}
	{@render children()}
{/snippet}

{#snippet demoNotice()}
	<HostedNotice />
{/snippet}

<HostedFence>
	<Layout children={page} notice={demoNotice} />
</HostedFence>
