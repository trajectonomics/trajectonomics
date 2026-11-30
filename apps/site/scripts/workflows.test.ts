import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"

type Step = { run?: string; with?: Record<string, unknown>; env?: Record<string, unknown> }
type Job = {
	uses?: string
	permissions?: Record<string, string>
	steps?: Step[]
	"timeout-minutes"?: number
}
type Workflow = {
	on?: Record<string, unknown>
	permissions?: Record<string, string>
	jobs?: Record<string, Job>
}

// The workflows live at the monorepo root, which is three folders up from this file.
const WORKFLOWS = join(import.meta.dir, "..", "..", "..", ".github", "workflows")

function load(file: string): Workflow {
	return Bun.YAML.parse(readFileSync(join(WORKFLOWS, file), "utf8")) as Workflow
}

/** A workflow here is one job; a second job means the file no longer does one thing. */
function soleJob(workflow: Workflow): Job {
	const jobs = Object.values(workflow.jobs ?? {})
	expect(jobs).toHaveLength(1)
	return jobs[0]!
}

function runsOf(job: Job): string[] {
	return (job.steps ?? []).flatMap((step) => (step.run === undefined ? [] : [step.run]))
}

describe("ci.yml, the one CI for the monorepo", () => {
	const workflow = load("ci.yml")
	// The packages job runs every package but the Dashboard, which has its own jobs (docs/runbooks/ci.md).
	const job = () => workflow.jobs?.["packages"] ?? { steps: [] }
	const WITHOUT_WEB = "--filter='!@trajectonomics/web'"

	it("runs on every pull request, whatever its base, on pushes to main, and by hand", () => {
		expect(workflow.on).toHaveProperty("pull_request")
		expect(workflow.on?.["pull_request"]).toBeNull()
		expect(workflow.on?.["push"]).toEqual({ branches: ["main"] })
		expect(workflow.on).toHaveProperty("workflow_dispatch")
		expect(workflow.permissions).toEqual({ contents: "read" })
	})

	it("checks only the packages a pull request affects, against its base commit", () => {
		const affected = (job().steps ?? []).find((step) => step.run?.includes("--affected"))
		expect(affected?.run).toContain(
			`bunx turbo run check --affected ${WITHOUT_WEB} --concurrency=4`,
		)
		expect(String(affected?.env?.["TURBO_SCM_BASE"])).toContain(
			"github.event.pull_request.base.sha",
		)
	})

	it("checks every package on main and by hand, four tasks at a time", () => {
		const full = (job().steps ?? []).find(
			(step) => step.run === `bunx turbo run check ${WITHOUT_WEB} --concurrency=4`,
		)
		expect(full).toBeDefined()
	})

	it("fetches the whole history, so turbo can compare a pull request with its base", () => {
		const checkout = (job().steps ?? []).find((step) => step.with?.["fetch-depth"] !== undefined)
		expect(checkout?.with?.["fetch-depth"]).toBe(0)
	})
})

describe("pr-title.yml, the conventional commit check", () => {
	const workflow = load("pr-title.yml")

	it("runs on every pull request event that sets a title", () => {
		expect(workflow.on?.["pull_request"]).toEqual({
			types: ["opened", "edited", "synchronize", "reopened"],
		})
	})

	it("accepts only the monorepo's scopes", () => {
		const script = runsOf(soleJob(workflow)).join("\n")
		for (const scope of ["site", "docs", "core", "money", "sim", "brand", "skills", "monorepo"]) {
			expect(script).toContain(scope)
		}
	})
})

describe("browser.yml, the workflow that needs a browser", () => {
	const workflow = load("browser.yml")
	const steps = () => soleJob(workflow).steps ?? []

	it("runs on pull requests and on pushes to main that touch the site, its Demos' inputs, the brand or the lockfile", () => {
		const paths = [
			"apps/site/**",
			"apps/web/**",
			"apps/cli/src/**",
			"apps/openjot/src/**",
			"apps/openjot/static/**",
			"apps/openjot/docs/**",
			"apps/openjot/package.json",
			"apps/openjot/svelte.config.js",
			"apps/openjot/vite.config.js",
			"apps/openjot/turbo.json",
			"apps/openjot/scripts/**",
			"packages/core/**",
			"packages/brand/**",
			"packages/language/**",
			"bun.lock",
		]
		expect(workflow.on?.["pull_request"]).toEqual({ paths })
		expect(workflow.on?.["push"]).toEqual({ branches: ["main"], paths })
	})

	it("is one job with a hard 15 minute limit and read-only permissions", () => {
		const job = soleJob(workflow)
		expect(job.uses).toBeUndefined()
		expect(job["timeout-minutes"]).toBe(15)
		expect(workflow.permissions).toEqual({ contents: "read" })
	})

	it("builds the Site once through turbo and runs the Playwright and performance steps inside apps/site", () => {
		const playwright = steps().filter((step) => step.run?.includes("playwright install"))
		expect(playwright).toHaveLength(1)
		expect(steps().some((step) => step.run?.includes("@trajectonomics/site#build"))).toBe(true)
		expect(steps().some((step) => step.run?.includes("playwright test"))).toBe(true)
		expect(steps().some((step) => step.run?.includes("scripts/performance.ts"))).toBe(true)
	})
})

describe("release-drift.yml, the weekly release report", () => {
	const workflow = load("release-drift.yml")
	const steps = () => soleJob(workflow).steps ?? []

	it("runs weekly and by hand, because a missed refresh is found by the report", () => {
		expect(workflow.on?.["schedule"]).toEqual([{ cron: "0 6 * * 2" }])
		expect(workflow.on).toHaveProperty("workflow_dispatch")
	})

	it("reads contents for the whole workflow, and grants issues to the drift job alone", () => {
		expect(workflow.permissions).toEqual({ contents: "read" })
		expect(soleJob(workflow).permissions).toEqual({ contents: "read", issues: "write" })
	})

	it("is one job that runs the check in apps/site, and opens no branch, pull request or deploy", () => {
		expect(Object.values(workflow.jobs ?? {})).toHaveLength(1)
		const run = steps().find((step) => step.run === "bun run release:drift")
		expect(run).toBeDefined()
		expect(steps().some((step) => step.run?.includes("bun install"))).toBe(false)
		expect(
			runsOf(soleJob(workflow)).some((script) => /\bgh pr\b|wrangler|git push/.test(script)),
		).toBe(false)
	})
})

describe("deploy.yml, the daily star refresh", () => {
	const workflow = load("deploy.yml")
	const deploy = () => workflow.jobs?.["deploy"] ?? { steps: [] }

	it("runs every day, so the star count is read again", () => {
		const schedule = workflow.on?.["schedule"] as { cron: string }[] | undefined
		expect(schedule).toHaveLength(1)
		expect(schedule?.[0]?.cron).toMatch(/^\d+ \d+ \* \* \*$/)
	})

	it("redeploys the Site when the OpenJot app, which builds its Demo, changes", () => {
		const plan = Object.values(workflow.jobs ?? {})
			.flatMap((job) => job.steps ?? [])
			.find((step) => step.run?.includes("site_shared="))
		expect(plan?.run).toBeDefined()
		for (const path of [
			"apps/openjot/src",
			"apps/openjot/static",
			"apps/openjot/docs",
			"apps/openjot/package.json",
			"apps/openjot/svelte.config.js",
			"apps/openjot/vite.config.js",
			"apps/openjot/turbo.json",
			"apps/openjot/scripts",
		]) {
			expect(plan?.run).toContain(path)
		}
	})

	it("redeploys every app that reads the shared Language rule when it changes", () => {
		const plan = Object.values(workflow.jobs ?? {})
			.flatMap((job) => job.steps ?? [])
			.find((step) => step.run?.includes("site_shared="))
		expect(plan?.run).toBeDefined()
		// The one Language rule and choice cookie is a shared input, not a Site-only Demo input.
		expect(plan?.run).toMatch(/shared=\([^)]*packages\/language/)
		expect(plan?.run).not.toMatch(/site_shared=\([^)]*packages\/language/)
	})

	it("refreshes the star count before the Site's build, and never fails the deploy over it", () => {
		const steps = deploy().steps ?? []
		const refresh = steps.findIndex((step) => step.run?.startsWith("bun run stars:update"))
		const build = steps.findIndex((step) => step.run?.includes("turbo run build"))
		expect(refresh).toBeGreaterThan(-1)
		expect(refresh).toBeLessThan(build)
		expect(steps[refresh]?.run).toContain("||")
	})
})
