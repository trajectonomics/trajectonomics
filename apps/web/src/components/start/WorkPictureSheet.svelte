<script lang="ts">
import { startWork } from "../../client/start-work.svelte.js"
import { START_WORDS as W } from "../../lib/view/start/words"
import type { WorkScene as Scene } from "../../lib/view/start/work-scene"
import Drawer from "../ui/Drawer.svelte"
import WorkScene from "./WorkScene.svelte"

interface Props {
	/** The picture the strip opens as a sheet on a phone. */
	scene: Scene
}

let { scene }: Props = $props()
</script>

<Drawer
	open={startWork.sheetOpen}
	title={W.pictureSheet}
	onClose={() => (startWork.sheetOpen = false)}
>
	<WorkScene {scene} />
</Drawer>
