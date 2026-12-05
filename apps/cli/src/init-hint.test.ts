import { describe, expect, it } from "bun:test"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { makeTempDir } from "./temp-dir"
import { capture, errorOf } from "./test-support"

/** A data directory that does not exist, made through the package's helper (#224). */
const emptyHome = () => join(makeTempDir("traj-init-hint-"), "home")

describe("the way out of a first-run failure", () => {
	it("names openretire init when flag validation fails before a ledger is opened", async () => {
		const home = emptyHome()
		for (const argv of [["balance"], ["tx", "add"]]) {
			const res = await capture([...argv, "--json"], { TRAJ_HOME: home })
			expect(res.code).toBe(2)
			const error = errorOf(res)
			expect(error.code).toBe("invalid_input")
			expect(error.hint).toContain(`No ledger yet at ${home}: run openretire init first.`)
			expect(error.hint).toContain('Run "openretire help')
			expect(Object.keys(error).sort()).toEqual(
				["code", "details", "exitCode", "hint", "message", "path"].sort(),
			)
		}
		expect(existsSync(home)).toBe(false)
	})

	it("names openretire init in the human rendering of the same failure", async () => {
		const home = emptyHome()
		const res = await capture(["balance"], { TRAJ_HOME: home })
		expect(res.code).toBe(2)
		expect(res.err).toContain('hint: Run "openretire help balance" to see its flags.')
		expect(res.err).toContain(`No ledger yet at ${home}: run openretire init first.`)
		expect(res.err.split("\n")).toHaveLength(2)
	})

	it("keeps the ledger_missing hint once, without a second sentence", async () => {
		const home = emptyHome()
		const res = await capture(["account", "list", "--json"], { TRAJ_HOME: home })
		expect(res.code).toBe(4)
		expect(errorOf(res).hint).toBe('Run "openretire init" to create one.')
	})

	it("says nothing about init once the data directory holds a ledger", async () => {
		const home = emptyHome()
		expect((await capture(["init", "--json"], { TRAJ_HOME: home })).code).toBe(0)
		const res = await capture(["balance", "--json"], { TRAJ_HOME: home })
		expect(res.code).toBe(2)
		expect(errorOf(res).hint).toBe('Run "openretire help balance" to see its flags.')
	})

	it("leaves an incomplete command line to its own hint", async () => {
		const home = emptyHome()
		const res = await capture(["report", "--json"], { TRAJ_HOME: home })
		expect(errorOf(res).hint).toBe('Run "openretire help report" to list its commands.')
	})

	it("leaves commands that never open a ledger to their own hint", async () => {
		const home = emptyHome()
		for (const argv of [
			["help", "nope"],
			["schema", "nope"],
			["version", "extra"],
			["feedback", "send", ""],
		]) {
			const res = await capture([...argv, "--json"], { TRAJ_HOME: home })
			expect(errorOf(res).hint ?? "").not.toContain("No ledger yet")
		}
	})

	it("tells a newcomer where to start in the top-level help", async () => {
		const lines = (await capture(["help"])).out.split("\n")
		expect(lines.slice(0, 6)).toContain("First run? openretire init creates your ledger.")
		expect(lines[0]).toBe("Usage: openretire <command> [options]")
	})
})
