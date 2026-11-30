/** The heights a mascot is drawn at on screen, in pixels. A pose is never drawn taller than its file allows. */
export const MASCOT_SIZE_HEIGHTS = { sm: 40, md: 80, lg: 160 } as const

/** The display heights of a mascot: a small hello, a medium empty state, a large greeting or error. */
export type MascotSize = keyof typeof MASCOT_SIZE_HEIGHTS

/** One pose of the brand's mascot: the size of its WebP file, and the display sizes it may be drawn at. */
export interface MascotPoseFile {
	readonly width: number
	readonly height: number
	readonly sizes: readonly MascotSize[]
}

/**
 * The poses the Dashboard uses, by name, with each WebP's file size. A display size is allowed only when the
 * file has at least 1.5 times the height it is drawn at, so a large pose stays sharp on a high-density screen.
 */
export const MASCOT_POSES = {
	hello: { width: 180, height: 120, sizes: ["sm"] },
	wave: { width: 239, height: 340, sizes: ["sm", "md", "lg"] },
	lost: { width: 221, height: 380, sizes: ["sm", "md", "lg"] },
	open: { width: 144, height: 203, sizes: ["sm", "md"] },
	think: { width: 134, height: 280, sizes: ["sm", "md", "lg"] },
	chart: { width: 176, height: 300, sizes: ["sm", "md", "lg"] },
	peek: { width: 240, height: 161, sizes: ["sm", "md"] },
	same: { width: 128, height: 135, sizes: ["sm", "md"] },
	local: { width: 144, height: 223, sizes: ["sm", "md"] },
	tax: { width: 144, height: 168, sizes: ["sm", "md"] },
	sit: { width: 209, height: 240, sizes: ["sm", "md", "lg"] },
} as const satisfies Readonly<Record<string, MascotPoseFile>>

/** A pose the Dashboard may draw, such as "hello" or "lost". */
export type MascotPose = keyof typeof MASCOT_POSES

/** The box a pose is drawn in: the display height, and the width the file's aspect ratio gives it. */
export interface MascotBox {
	readonly width: number
	readonly height: number
}

/** The width and height a pose is drawn at, in pixels, rounded to whole pixels. */
export function mascotBox(pose: MascotPose, size: MascotSize = "sm"): MascotBox {
	const file = MASCOT_POSES[pose]
	const height = MASCOT_SIZE_HEIGHTS[size]
	return { width: Math.round((file.width * height) / file.height), height }
}
