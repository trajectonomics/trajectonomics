import { describe, expect, it } from "bun:test"
import { readdir, readFile } from "node:fs/promises"
import { join } from "node:path"

const SITE_MASCOT = join(import.meta.dir, "..", "public", "mascot")
// The brand lives at the monorepo root, which is three folders up from this file.
const BRAND_MASCOT = join(
	import.meta.dir,
	"..",
	"..",
	"..",
	"packages",
	"brand",
	"brands",
	"trajectonomics",
	"assets",
	"mascot",
)

async function poses(directory: string): Promise<readonly string[]> {
	return (await readdir(directory)).filter((name) => name.endsWith(".webp")).sort()
}

describe("the mascot poses the Site serves", () => {
	it("are the brand's poses, byte-identical", async () => {
		const sitePoses = await poses(SITE_MASCOT)
		const brandPoses = await poses(BRAND_MASCOT)

		expect(sitePoses.length).toBeGreaterThan(0)
		// The Site serves only the poses it draws, so the brand may ship more (peek and wave stay in the brand's folder).
		for (const pose of sitePoses) {
			expect(brandPoses, `${pose} is one of the brand's poses`).toContain(pose)
			expect(await readFile(join(SITE_MASCOT, pose))).toEqual(
				await readFile(join(BRAND_MASCOT, pose)),
			)
		}
	})
})
