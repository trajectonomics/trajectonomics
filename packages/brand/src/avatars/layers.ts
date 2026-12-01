import { existsSync } from "node:fs"
import { join } from "node:path"
import { BRANDS_DIRECTORY, DEFAULT_BRAND } from "../brands"
import { AVATAR_LAYER_IDS, type AvatarLayerId } from "./names"

function setDirectory(brandsDirectory: string, brand: string): string {
	return join(brandsDirectory, brand, "assets", "avatars")
}

/**
 * The folder a brand's avatar layers come from: its own `assets/avatars/` when it has one,
 * else the default brand's. A set is whole: the two are never mixed, because an outfit only
 * fits the bodies drawn with it.
 */
export function avatarDirectory(brand: string, brandsDirectory: string = BRANDS_DIRECTORY): string {
	if (!existsSync(join(brandsDirectory, brand))) {
		throw new Error(`${brand} is not a brand: ${join(brandsDirectory, brand)} does not exist.`)
	}
	const own = setDirectory(brandsDirectory, brand)
	return existsSync(own) ? own : setDirectory(brandsDirectory, DEFAULT_BRAND)
}

/** The SVG file a brand shows for each avatar layer, as an absolute path. */
export function avatarLayers(
	brand: string,
	brandsDirectory: string = BRANDS_DIRECTORY,
): Readonly<Record<AvatarLayerId, string>> {
	const directory = avatarDirectory(brand, brandsDirectory)
	const entries = AVATAR_LAYER_IDS.map((id) => [id, join(directory, `${id}.svg`)] as const)
	return Object.freeze(Object.fromEntries(entries) as Record<AvatarLayerId, string>)
}
