import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { MASCOT_POSES, type MascotPose } from "../src/lib/view/mascot"

/** The Dashboard's folder, from this file in scripts/. */
const APP = join(import.meta.dir, "..")

/** One WebP's VP8X canvas size: bytes 24–26 are the width minus one, 27–29 the height minus one, little-endian. */
function canvasOf(pose: MascotPose): { width: number; height: number } {
	const file = Bun.resolveSync(`@trajectonomics/brand/current/mascot/${pose}.webp`, APP)
	const webp = readFileSync(file)
	expect(webp.toString("ascii", 12, 16), `${pose}.webp is a VP8X image`).toBe("VP8X")
	return { width: webp.readUIntLE(24, 3) + 1, height: webp.readUIntLE(27, 3) + 1 }
}

describe("the mascot's files", () => {
	test("each pose's WebP canvas is the size the Dashboard holds for it", () => {
		for (const pose of Object.keys(MASCOT_POSES) as MascotPose[]) {
			const { width, height } = MASCOT_POSES[pose]
			expect(canvasOf(pose), `${pose}.webp`).toEqual({ width, height })
		}
	})
})
