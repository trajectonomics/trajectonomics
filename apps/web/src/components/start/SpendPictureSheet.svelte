<script lang="ts">
import { startSpend } from "../../client/start-spend.svelte.js"
import type { SpendScene as Scene } from "../../lib/view/start/spend-scene"
import { START_WORDS as W } from "../../lib/view/start/words"
import Drawer from "../ui/Drawer.svelte"
import SpendScene from "./SpendScene.svelte"

interface Props {
	/** The picture the strip opens as a sheet on a phone. */
	scene: Scene
}

let { scene }: Props = $props()
</script>

<Drawer
	open={startSpend.sheetOpen}
	title={W.pictureSheet}
	onClose={() => (startSpend.sheetOpen = false)}
>
	<SpendScene {scene} />
</Drawer>
