import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"

/**
 * The staging environment of `wrangler.jsonc` (ADR 0003, decision 1): what must differ from production, and what must
 * match it. The file is JSONC; `Bun.JSONC` reads its comments and trailing commas.
 */

type Settings = {
	readonly name?: string
	readonly routes?: readonly { readonly pattern: string; readonly custom_domain?: boolean }[]
	readonly workers_dev?: boolean
	readonly durable_objects: {
		readonly bindings: readonly { readonly name: string; readonly class_name: string }[]
	}
	readonly migrations: readonly {
		readonly tag: string
		readonly new_sqlite_classes?: readonly string[]
	}[]
	readonly d1_databases: readonly {
		readonly binding: string
		readonly database_id: string
		readonly database_name: string
		readonly migrations_dir: string
	}[]
	readonly triggers: { readonly crons: readonly string[] }
	readonly ratelimits: readonly { readonly name: string; readonly namespace_id: string }[]
	readonly vars: Readonly<Record<string, string>>
}

type Config = Settings & { readonly env: { readonly staging: Settings } }

const config = Bun.JSONC.parse(
	readFileSync(join(import.meta.dir, "..", "..", "wrangler.jsonc"), "utf8"),
) as Config
const staging = config.env.staging

describe("the staging relay in wrangler.jsonc", () => {
	test("staging is the relay-staging Worker on its own Custom Domain, never workers.dev", () => {
		expect(config.name).toBe("relay")
		expect(staging.name).toBe("relay-staging")
		expect(staging.routes).toEqual([
			{ pattern: "sync-staging.trajectonomics.com", custom_domain: true },
		])
		expect(staging.workers_dev).toBe(false)
	})

	test("staging has the same Durable Object classes and migration as production", () => {
		expect(staging.durable_objects).toEqual(config.durable_objects)
		expect(staging.durable_objects.bindings.map((binding) => binding.class_name)).toEqual([
			"SpaceObject",
			"AccountObject",
			"GuardObject",
		])
		expect(staging.migrations).toEqual(config.migrations)
	})

	test("staging binds its own D1 database and rate-limit namespaces", () => {
		const [stagingDb] = staging.d1_databases
		const [productionDb] = config.d1_databases
		expect(stagingDb?.binding).toBe("BILLING")
		expect(stagingDb?.database_name).toBe("traj-relay-staging")
		expect(stagingDb?.database_id).toBe("5d201979-02ef-43c3-839f-bebb00579463")
		expect(stagingDb?.database_id).not.toBe(productionDb?.database_id)
		expect(stagingDb?.migrations_dir).toBe("migrations")
		for (const [name, id] of [
			["REQUESTS", "11971"],
			["CREATES", "11972"],
		] as const) {
			const stagingLimit = staging.ratelimits.find((limit) => limit.name === name)
			const productionLimit = config.ratelimits.find((limit) => limit.name === name)
			expect(stagingLimit?.namespace_id).toBe(id)
			expect(stagingLimit?.namespace_id).not.toBe(productionLimit?.namespace_id)
		}
	})

	test("staging runs no cron, and production keeps the Polar reconcile", () => {
		expect(staging.triggers.crons).toEqual([])
		expect(config.triggers.crons).toEqual(["17 3 * * *"])
	})

	test("both environments admit only the allow-list and name the canary's account", () => {
		for (const vars of [config.vars, staging.vars]) {
			expect(vars["RELAY_STAGE"]).toBe("allow-list")
			expect(vars["RELAY_CANARY_ACCOUNT"]).toBe("traj-sync-canary")
		}
	})

	test("staging keeps production's relay rules, and its billing stays off", () => {
		// Only the rules a device meets must match; billing differs on purpose: staging has no reconcile cron, so it
		// never sets `RELAY_PAID_FROM` (ADR 0003, decision 1).
		const shared = [
			"RELAY_ISSUER",
			"RELAY_AUDIENCE",
			"RELAY_HISTORY_DAYS",
			"RELAY_RATE_LIMIT",
			"RELAY_MAX_SPACE_BYTES",
			"RELAY_MAX_SPACES",
		]
		for (const name of shared) expect(staging.vars[name]).toBe(config.vars[name])
		expect(staging.vars["RELAY_PAID_FROM"]).toBe("")
	})

	test("the build dry-runs staging as well as production", () => {
		const pkg: { scripts: Record<string, string> } = JSON.parse(
			readFileSync(join(import.meta.dir, "..", "..", "package.json"), "utf8"),
		)
		expect(pkg.scripts["build"]).toContain(
			"wrangler deploy --dry-run --env staging --outdir .wrangler/deploy-staging",
		)
	})
})
