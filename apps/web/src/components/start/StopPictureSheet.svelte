<script lang="ts">
import { startStop } from "../../client/start-stop.svelte.js"
import type { StopTimeline } from "../../lib/view/start/stop-timeline"
import { START_WORDS as W } from "../../lib/view/start/words"
import Drawer from "../ui/Drawer.svelte"
import StopScene from "./StopScene.svelte"

interface Props {
	/** The picture the strip opens as a sheet on a phone. */
	timeline: StopTimeline
}

let { timeline }: Props = $props()
</script>

<Drawer
	open={startStop.sheetOpen}
	title={W.pictureSheet}
	onClose={() => (startStop.sheetOpen = false)}
>
	<StopScene {timeline} />
</Drawer>
