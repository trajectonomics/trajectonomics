<script lang="ts">
import { startHave } from "../../client/start-have.svelte.js"
import type { HaveScene as Scene } from "../../lib/view/start/have-scene"
import { START_WORDS as W } from "../../lib/view/start/words"
import Drawer from "../ui/Drawer.svelte"
import HaveScene from "./HaveScene.svelte"

interface Props {
	/** The picture the strip opens as a sheet on a phone. */
	scene: Scene
}

let { scene }: Props = $props()
</script>

<Drawer
	open={startHave.sheetOpen}
	title={W.pictureSheet}
	onClose={() => (startHave.sheetOpen = false)}
>
	<HaveScene {scene} />
</Drawer>
