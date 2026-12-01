<script lang="ts">
import type { AvatarLayerId } from "@trajectonomics/brand"
import bodyMan from "@trajectonomics/brand/current/avatars/body-man.svg?raw"
import bodyNeutral from "@trajectonomics/brand/current/avatars/body-neutral.svg?raw"
import bodyWoman from "@trajectonomics/brand/current/avatars/body-woman.svg?raw"
import child from "@trajectonomics/brand/current/avatars/child.svg?raw"
import elder from "@trajectonomics/brand/current/avatars/elder.svg?raw"
import outfitBusiness from "@trajectonomics/brand/current/avatars/outfit-business.svg?raw"
import outfitFreelance from "@trajectonomics/brand/current/avatars/outfit-freelance.svg?raw"
import outfitGovernment from "@trajectonomics/brand/current/avatars/outfit-government.svg?raw"
import outfitHealth from "@trajectonomics/brand/current/avatars/outfit-health.svg?raw"
import outfitHomemaker from "@trajectonomics/brand/current/avatars/outfit-homemaker.svg?raw"
import outfitOffice from "@trajectonomics/brand/current/avatars/outfit-office.svg?raw"
import outfitOther from "@trajectonomics/brand/current/avatars/outfit-other.svg?raw"
import outfitRetired from "@trajectonomics/brand/current/avatars/outfit-retired.svg?raw"
import outfitStudent from "@trajectonomics/brand/current/avatars/outfit-student.svg?raw"
import outfitTeacher from "@trajectonomics/brand/current/avatars/outfit-teacher.svg?raw"
import outfitTech from "@trajectonomics/brand/current/avatars/outfit-tech.svg?raw"
import type { AvatarLook, AvatarSize } from "../../lib/view/start/avatar"

/** The brand's sixteen layers by id; each file draws itself, so the stack is every layer in one grid cell. */
const LAYERS: Readonly<Record<AvatarLayerId, string>> = {
	"body-woman": bodyWoman,
	"body-man": bodyMan,
	"body-neutral": bodyNeutral,
	"outfit-office": outfitOffice,
	"outfit-government": outfitGovernment,
	"outfit-teacher": outfitTeacher,
	"outfit-health": outfitHealth,
	"outfit-tech": outfitTech,
	"outfit-business": outfitBusiness,
	"outfit-freelance": outfitFreelance,
	"outfit-student": outfitStudent,
	"outfit-homemaker": outfitHomemaker,
	"outfit-retired": outfitRetired,
	"outfit-other": outfitOther,
	child: child,
	elder: elder,
}

/** The picture's heights (design D): adults 176px, the elder 160px and a child 112px. */
const BIG: Readonly<Record<AvatarSize, string>> = {
	adult: "h-44 w-[88px]",
	elder: "h-40 w-20",
	child: "h-28 w-14",
	other: "h-[150px] w-[75px]",
}

/** The strip's heights: an adult 56px and a child 40px. */
const SMALL: Readonly<Record<AvatarSize, string>> = {
	adult: "h-14 w-7",
	elder: "h-14 w-7",
	child: "h-10 w-5",
	other: "h-12 w-6",
}

interface Props {
	/** The layers this person is drawn from. */
	look: AvatarLook
	/** How tall the figure stands. */
	size: AvatarSize
	/** True in the phone strip, which draws each figure smaller. */
	small?: boolean
}

let { look, size, small = false }: Props = $props()

/** The layer ids in drawing order: the body, then its outfit, or the one figure. */
function layerIds(current: AvatarLook): AvatarLayerId[] {
	if ("figure" in current) return [current.figure]
	const ids: AvatarLayerId[] = [`body-${current.body}`]
	if (current.outfit !== undefined) ids.push(`outfit-${current.outfit}`)
	return ids
}

const layers = $derived(layerIds(look))
</script>

<!-- Decorative: the name and the age beside the avatar carry the meaning (design D). -->
<span class="relative inline-block shrink-0 {small ? SMALL[size] : BIG[size]}" aria-hidden="true">
	{#each layers as layer (layer)}
		<span class="absolute inset-0 [&>svg]:h-full [&>svg]:w-full">{@html LAYERS[layer]}</span>
	{/each}
</span>
