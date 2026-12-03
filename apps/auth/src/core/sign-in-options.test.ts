import { describe, expect, it } from "bun:test"
import { signInOptions } from "./sign-in-options"

const LINE_FIRST = ["line-th", "google", "github", "passkey"] as const
const GOOGLE_FIRST = ["google", "github", "passkey"] as const

describe("signInOptions", () => {
	it("puts local LINE first for a web client, then Google, GitHub and the passkey", () => {
		expect(
			signInOptions({ clientId: "traj-data-web", country: "TH", lineConfigured: true }),
		).toEqual({ main: [...LINE_FIRST], more: [] })
		expect(
			signInOptions({ clientId: "traj-data-web", country: null, lineConfigured: true }),
		).toEqual({ main: [...LINE_FIRST], more: [] })
	})

	it("moves a non-local LINE under More for a web client", () => {
		expect(
			signInOptions({ clientId: "traj-data-web", country: "US", lineConfigured: true }),
		).toEqual({ main: [...GOOGLE_FIRST], more: ["line-th"] })
	})

	it("offers no LINE when the channel is not configured", () => {
		for (const country of ["TH", "US", null]) {
			expect(signInOptions({ clientId: "traj-data-web", country, lineConfigured: false })).toEqual({
				main: [...GOOGLE_FIRST],
				more: [],
			})
		}
	})

	it("keeps OpenJot's main column to LINE and Google, with the rest under More", () => {
		expect(signInOptions({ clientId: "openjot", country: "TH", lineConfigured: true })).toEqual({
			main: ["line-th", "google"],
			more: ["github", "passkey"],
		})
		expect(signInOptions({ clientId: "openjot", country: null, lineConfigured: true })).toEqual({
			main: ["line-th", "google"],
			more: ["github", "passkey"],
		})
	})

	it("puts a non-local LINE first under OpenJot's More, then GitHub and the passkey", () => {
		expect(signInOptions({ clientId: "openjot", country: "US", lineConfigured: true })).toEqual({
			main: ["google"],
			more: ["line-th", "github", "passkey"],
		})
	})

	it("keeps OpenJot's main column to Google when LINE is not configured", () => {
		for (const country of ["TH", "US", null]) {
			expect(signInOptions({ clientId: "openjot", country, lineConfigured: false })).toEqual({
				main: ["google"],
				more: ["github", "passkey"],
			})
		}
	})

	it("treats a page with no client as the full web list", () => {
		expect(signInOptions({ clientId: null, country: "TH", lineConfigured: true })).toEqual({
			main: [...LINE_FIRST],
			more: [],
		})
		expect(signInOptions({ clientId: null, country: "US", lineConfigured: true })).toEqual({
			main: [...GOOGLE_FIRST],
			more: ["line-th"],
		})
		expect(signInOptions({ clientId: null, country: null, lineConfigured: false })).toEqual({
			main: [...GOOGLE_FIRST],
			more: [],
		})
	})
})
