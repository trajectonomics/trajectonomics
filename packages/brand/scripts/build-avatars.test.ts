import { describe, expect, it } from "bun:test"
import { cp, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { avatarDirectory } from "../src/avatars/layers"
import { buildAvatars } from "./build-avatars"

describe("avatar build", () => {
	it("writes nothing when a set misses a layer, adds a file or carries active content", async () => {
		// A fresh CI runner has no ~/.cache yet, and mkdtemp makes only the last path segment.
		const cache = join(homedir(), ".cache")
		await mkdir(cache, { recursive: true })
		const root = await mkdtemp(join(cache, "brand-avatar-build-"))
		try {
			const source = join(root, "avatars")
			const output = join(root, "dist")
			await cp(avatarDirectory("trajectonomics"), source, { recursive: true })
			await rm(join(source, "elder.svg"))
			await expect(buildAvatars(source, output)).rejects.toThrow("missing elder.svg; extra none")
			await writeFile(join(source, "elder.svg"), '<svg viewBox="0 0 120 240"><script/></svg>')
			await expect(buildAvatars(source, output)).rejects.toThrow(
				`${join(source, "elder.svg")} cannot ship as an avatar layer: script`,
			)
			await writeFile(join(source, "pirate.svg"), '<svg viewBox="0 0 120 240"/>')
			await expect(buildAvatars(source, output)).rejects.toThrow("extra pirate.svg")
			expect(await readdir(root)).toEqual(["avatars"])
		} finally {
			await rm(root, { recursive: true, force: true })
		}
	})
})
