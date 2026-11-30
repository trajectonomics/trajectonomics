import { describe, expect, test } from "bun:test"
import {
	MASCOT_POSES,
	MASCOT_SIZE_HEIGHTS,
	type MascotPose,
	type MascotSize,
	mascotBox,
} from "./mascot"

const POSES = Object.keys(MASCOT_POSES) as MascotPose[]

describe("the mascot's boxes", () => {
	test("draws hello small at 60 by 40, the pose Home already shows", () => {
		expect(mascotBox("hello", "sm")).toEqual({ width: 60, height: 40 })
	})

	test("gives every pose a width from its file's aspect ratio and the display height", () => {
		for (const pose of POSES) {
			const file = MASCOT_POSES[pose]
			for (const size of file.sizes) {
				const height = MASCOT_SIZE_HEIGHTS[size]
				expect(mascotBox(pose, size)).toEqual({
					width: Math.round((file.width * height) / file.height),
					height,
				})
			}
		}
	})

	test("allows a display size only when the file has 1.5 times its height", () => {
		for (const pose of POSES) {
			const file = MASCOT_POSES[pose]
			for (const size of file.sizes) {
				expect(
					file.height,
					`${pose} at ${size} has at least 1.5 times ${MASCOT_SIZE_HEIGHTS[size]}px`,
				).toBeGreaterThanOrEqual(1.5 * MASCOT_SIZE_HEIGHTS[size])
			}
		}
	})

	test("allows large only for wave, lost, think, chart and sit", () => {
		const large = POSES.filter((pose) =>
			(MASCOT_POSES[pose].sizes as readonly MascotSize[]).includes("lg"),
		).sort()
		expect(large).toEqual(["chart", "lost", "sit", "think", "wave"])
	})
})
