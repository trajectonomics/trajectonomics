import { describe, expect, it } from "bun:test"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { avatarDirectory, avatarLayers } from "./layers"
import { AVATAR_LAYER_IDS } from "./names"

describe("avatar layers", () => {
	it("names three bodies, eleven outfits and two figures, one id per file", () => {
		expect(AVATAR_LAYER_IDS).toHaveLength(16)
		expect(new Set(AVATAR_LAYER_IDS).size).toBe(16)
		expect(AVATAR_LAYER_IDS.filter((id) => id.startsWith("body-"))).toHaveLength(3)
		expect(AVATAR_LAYER_IDS.filter((id) => id.startsWith("outfit-"))).toHaveLength(11)
	})

	it("takes a brand's whole set when it has one, and the default brand's when it has none", async () => {
		// A fresh CI runner has no ~/.cache yet, and mkdtemp makes only the last path segment.
		const cache = join(homedir(), ".cache")
		await mkdir(cache, { recursive: true })
		const brandsDirectory = await mkdtemp(join(cache, "brand-avatars-"))
		try {
			const own = join(brandsDirectory, "own", "assets", "avatars")
			await mkdir(own, { recursive: true })
			await mkdir(join(brandsDirectory, "plain"))
			const inherited = join(brandsDirectory, "trajectonomics", "assets", "avatars")
			expect(avatarDirectory("own", brandsDirectory)).toBe(own)
			expect(avatarDirectory("plain", brandsDirectory)).toBe(inherited)
			expect(avatarLayers("own", brandsDirectory).child).toBe(join(own, "child.svg"))
			expect(avatarLayers("plain", brandsDirectory)["body-man"]).toBe(
				join(inherited, "body-man.svg"),
			)
		} finally {
			await rm(brandsDirectory, { recursive: true, force: true })
		}
	})

	it("refuses a name that is not a brand", () => {
		expect(() => avatarLayers("nope")).toThrow("nope is not a brand")
	})
})
