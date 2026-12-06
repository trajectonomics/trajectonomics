/**
 * The hero ground's clock (ADR 0044's 2026-12-06 amendment). It turns wall time, a frame counter and
 * the click's age into the shader's bounded uniforms: three flow phases wrapped to [0, 2π), a grain
 * frame in [0, 256), and a click age of at most 9 s. Pure data in, data out, so the shader never sees
 * a growing number that a phone's 16-bit float (its `mediump`) cannot hold.
 */

/** One full turn. Every time term reaches the shader inside `sin`/`cos`, which repeat over this. */
const TURN = Math.PI * 2

/** The click age, in seconds, the shader reads as "no swirl": its fade has ended by 2.4 s. */
const NO_CLICK = 9

/** The grain frame's period, so the hash's inputs stay small. */
const GRAIN_FRAMES = 256

/** The shader's uniforms: the flow phases, the grain frame, and the click's age. */
export interface HeroUniforms {
	/** The phases of `t * .21`, `t * .17` and `t * .29`, each in [0, 2π). */
	readonly phases: readonly [number, number, number]
	/** The grain frame, an integer in [0, 256). */
	readonly grain: number
	/** The seconds since the click, at most 9; 9 when there was no click. */
	readonly clickAge: number
}

/** Wrap one growing phase into [0, 2π): a full turn draws the same picture. */
function wrap(seconds: number, rate: number): number {
	return (seconds * rate) % TURN
}

/** The bounded uniforms for one frame; `clickAgeMs` is null until the visitor clicks. */
export function heroUniforms(
	nowMs: number,
	frame: number,
	clickAgeMs: number | null,
): HeroUniforms {
	const seconds = nowMs / 1000
	return {
		phases: [wrap(seconds, 0.21), wrap(seconds, 0.17), wrap(seconds, 0.29)],
		grain: frame % GRAIN_FRAMES,
		clickAge: clickAgeMs === null ? NO_CLICK : Math.min(Math.max(clickAgeMs / 1000, 0), NO_CLICK),
	}
}
