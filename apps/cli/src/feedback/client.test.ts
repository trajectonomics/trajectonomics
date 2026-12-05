import { describe, expect, it } from "bun:test"
import { isAppError } from "../errors"
import { DEFAULT_INTAKE_URL, intakeBaseUrl, intakeClient, platformText } from "./client"

function codeOf(outcome: unknown): string {
	return isAppError(outcome) ? outcome.body.code : "ok"
}

describe("the intake client identity", () => {
	it("names traj and the CLI version when the desktop app sets nothing", () => {
		expect(intakeClient({}, "1.2.3")).toEqual({
			app: "traj",
			appVersion: "1.2.3",
			header: "traj/1.2.3",
		})
	})

	it("takes a desktop client for both the header and the body", () => {
		expect(intakeClient({ TRAJ_INTAKE_CLIENT: "desktop/0.3.0" }, "9.9.9")).toEqual({
			app: "desktop",
			appVersion: "0.3.0",
			header: "desktop/0.3.0",
		})
	})

	it("takes traj with a prerelease version", () => {
		expect(intakeClient({ TRAJ_INTAKE_CLIENT: "traj/1.2.3-rc.1+build" }, "9.9.9")).toMatchObject({
			app: "traj",
			appVersion: "1.2.3-rc.1+build",
		})
	})

	for (const value of [
		"nope",
		"desktop",
		"desktop/",
		"desktop/0.3.0/extra",
		`desktop/${"1".repeat(33)}`,
		"openjot/1.0.0",
		"traj/0.3.0 beta",
		"",
	]) {
		it(`refuses TRAJ_INTAKE_CLIENT=${JSON.stringify(value)}`, () => {
			expect(codeOf(intakeClient({ TRAJ_INTAKE_CLIENT: value }, "1.0.0"))).toBe(
				"intake_client_invalid",
			)
		})
	}
})

describe("the intake base URL", () => {
	it("defaults to the production service", () => {
		expect(intakeBaseUrl({})).toBe(DEFAULT_INTAKE_URL)
	})

	it("takes an https URL and drops a trailing slash", () => {
		expect(intakeBaseUrl({ TRAJ_INTAKE_URL: "https://example.com" })).toBe("https://example.com")
		expect(intakeBaseUrl({ TRAJ_INTAKE_URL: "https://example.com/" })).toBe("https://example.com")
		expect(intakeBaseUrl({ TRAJ_INTAKE_URL: "https://example.com/api/" })).toBe(
			"https://example.com/api",
		)
	})

	it("takes a loopback http URL with a port", () => {
		expect(intakeBaseUrl({ TRAJ_INTAKE_URL: "http://127.0.0.1:8787" })).toBe(
			"http://127.0.0.1:8787",
		)
		expect(intakeBaseUrl({ TRAJ_INTAKE_URL: "http://localhost:3000/" })).toBe(
			"http://localhost:3000",
		)
	})

	for (const value of [
		"http://example.com",
		"http://127.0.0.1",
		"http://localhost",
		"ftp://example.com",
		"https://user:pass@example.com",
		"https://example.com/?q=1",
		"https://example.com/#x",
		"not a url",
		"",
	]) {
		it(`refuses TRAJ_INTAKE_URL=${JSON.stringify(value)}`, () => {
			expect(codeOf(intakeBaseUrl({ TRAJ_INTAKE_URL: value }))).toBe("intake_url_invalid")
		})
	}
})

describe("the platform text", () => {
	it("joins platform and architecture", () => {
		expect(platformText("linux", "x64")).toBe("linux x64")
	})

	it("cuts to forty printable ASCII characters", () => {
		expect(platformText("p".repeat(60), "arm64")).toHaveLength(40)
		expect(platformText("lin\u0000ux", "x64")).toBe("linux x64")
	})

	it("is null when nothing printable is left", () => {
		expect(platformText("", "")).toBeNull()
		expect(platformText("\u0000", "\u0001")).toBeNull()
	})
})
