import { describe, expect, it } from "bun:test"
import { signInOptions } from "./sign-in-options"

const LINE_FIRST = ["line-th", "google", "github", "passkey"] as const
const GOOGLE_FIRST = ["google", "github", "passkey"] as const

describe("signInOptions", () => {
	it("puts local LINE first for a web client, then Google, GitHub and the passkey", () => {
		expect(
			signInOptions({ clientId: "traj-data-web", country: "TH", lineConfigured: true }),
		).toEqual({ main: [...LINE_FIRST], more: [], soon: [] })
		expect(
			signInOptions({ clientId: "traj-data-web", country: null, lineConfigured: true }),
		).toEqual({ main: [...LINE_FIRST], more: [], soon: [] })
	})

	it("moves a non-local LINE under More for a web client", () => {
		expect(
			signInOptions({ clientId: "traj-data-web", country: "US", lineConfigured: true }),
		).toEqual({ main: [...GOOGLE_FIRST], more: ["line-th"], soon: [] })
	})

	it("shows LINE as Coming soon in Thailand and an unknown country, never as a button", () => {
		for (const country of ["TH", null]) {
			const options = signInOptions({ clientId: "traj-data-web", country, lineConfigured: false })
			expect(options).toEqual({ main: [...GOOGLE_FIRST], more: [], soon: ["line-th"] })
			expect(options.main).not.toContain("line-th")
			expect(options.more).not.toContain("line-th")
		}
	})

	it("hides LINE entirely outside Thailand when the channel is not configured", () => {
		expect(
			signInOptions({ clientId: "traj-data-web", country: "US", lineConfigured: false }),
		).toEqual({ main: [...GOOGLE_FIRST], more: [], soon: [] })
	})

	it("keeps a configured local LINE first and offers nothing soon", () => {
		const options = signInOptions({
			clientId: "traj-data-web",
			country: "TH",
			lineConfigured: true,
		})
		expect(options.main[0]).toBe("line-th")
		expect(options.soon).toEqual([])
	})

	it("keeps OpenJot's main column to LINE and Google, with the rest under More", () => {
		expect(signInOptions({ clientId: "openjot", country: "TH", lineConfigured: true })).toEqual({
			main: ["line-th", "google"],
			more: ["github", "passkey"],
			soon: [],
		})
		expect(signInOptions({ clientId: "openjot", country: null, lineConfigured: true })).toEqual({
			main: ["line-th", "google"],
			more: ["github", "passkey"],
			soon: [],
		})
	})

	it("puts a non-local LINE first under OpenJot's More, then GitHub and the passkey", () => {
		expect(signInOptions({ clientId: "openjot", country: "US", lineConfigured: true })).toEqual({
			main: ["google"],
			more: ["line-th", "github", "passkey"],
			soon: [],
		})
	})

	it("shows OpenJot's unconfigured LINE as Coming soon in Thailand, after its main column", () => {
		for (const country of ["TH", null]) {
			expect(signInOptions({ clientId: "openjot", country, lineConfigured: false })).toEqual({
				main: ["google"],
				more: ["github", "passkey"],
				soon: ["line-th"],
			})
		}
	})

	it("keeps OpenJot's main column to Google and hides LINE outside Thailand", () => {
		expect(signInOptions({ clientId: "openjot", country: "US", lineConfigured: false })).toEqual({
			main: ["google"],
			more: ["github", "passkey"],
			soon: [],
		})
	})

	it("treats a page with no client as the full web list", () => {
		expect(signInOptions({ clientId: null, country: "TH", lineConfigured: true })).toEqual({
			main: [...LINE_FIRST],
			more: [],
			soon: [],
		})
		expect(signInOptions({ clientId: null, country: "US", lineConfigured: true })).toEqual({
			main: [...GOOGLE_FIRST],
			more: ["line-th"],
			soon: [],
		})
		expect(signInOptions({ clientId: null, country: null, lineConfigured: false })).toEqual({
			main: [...GOOGLE_FIRST],
			more: [],
			soon: ["line-th"],
		})
	})
})
