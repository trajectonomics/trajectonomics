import { afterAll, describe, expect, test } from "bun:test"
import { join } from "node:path"
import { cliEnv } from "./cli-run"
import { makeTempDir, removeTempDirs, tempBase } from "./temp"

afterAll(() => removeTempDirs())

const SINK = "http://127.0.0.1:4001"
const device = () => ({ home: makeTempDir("cli-home"), trajHome: makeTempDir("cli-traj") })

describe("a CLI device's environment", () => {
	test("is a whitelist: no inherited TRAJ_* or RELAY_* reaches a run", () => {
		const dirs = device()
		const env = cliEnv(dirs, SINK, undefined, {
			PATH: "/usr/bin",
			HOME: "/real/home",
			TRAJ_HOME: "/real/traj",
			TRAJ_SYNC_URL: "https://stray.example.com",
			TRAJ_SYNC_TOKEN: "stray-token",
			TRAJ_FORMAT: "json",
			RELAY_TOKEN: "stray-relay-token",
		})
		expect(env).toEqual({
			PATH: "/usr/bin",
			HOME: dirs.home,
			TRAJ_HOME: dirs.trajHome,
			DO_NOT_TRACK: "1",
			NO_PROXY: "127.0.0.1,localhost",
			no_proxy: "127.0.0.1,localhost",
			HTTP_PROXY: SINK,
			http_proxy: SINK,
			HTTPS_PROXY: SINK,
			https_proxy: SINK,
			ALL_PROXY: SINK,
			all_proxy: SINK,
		})
	})

	test("carries the token only when the run asks for it", () => {
		const dirs = device()
		expect(cliEnv(dirs, SINK, "the-token", {})["TRAJ_SYNC_TOKEN"]).toBe("the-token")
		expect(cliEnv(dirs, SINK, undefined, {})["TRAJ_SYNC_TOKEN"]).toBeUndefined()
	})

	test("refuses an empty TRAJ_HOME, which would fall back to ~/.traj", () => {
		const dirs = device()
		expect(() => cliEnv({ ...dirs, trajHome: "" }, SINK)).toThrow("TRAJ_HOME is empty")
	})

	test("refuses a TRAJ_HOME outside the harness scratch", () => {
		const dirs = device()
		expect(() => cliEnv({ ...dirs, trajHome: join(tempBase(), "..", "elsewhere") }, SINK)).toThrow(
			"outside the harness scratch",
		)
		expect(() => cliEnv({ ...dirs, trajHome: "/home/someone/.traj" }, SINK)).toThrow(
			"outside the harness scratch",
		)
	})
})
