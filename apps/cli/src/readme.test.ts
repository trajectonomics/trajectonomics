import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { root } from "./commands"
import { ROOT } from "./launcher-test-support"
import { checkReleaseDocs } from "./release-docs"
import { capture } from "./test-support"
import { leavesOf } from "./tree"

const readme = readFileSync(join(ROOT, "README.md"), "utf8")

// The first screen is everything above the Development heading, the part most visitors read.
// Prose wraps and uses inline code, so words are matched with whitespace collapsed and backticks
// removed: a visitor sees the same words however the page is wrapped or marked up. Commands are
// matched against the raw slice, where a broken or wrapped shell line must fail.
const DEVELOPMENT_HEADING = "\n## Development\n"
const [beforeDevelopment = "", development = ""] = readme.split(DEVELOPMENT_HEADING)
const firstScreen = beforeDevelopment.replaceAll("`", "").replace(/\s+/g, " ")
const SCRIPT_INSTALL =
	"curl -fsSL https://github.com/trajectonomics/trajectonomics/releases/latest/download/install.sh | sh"
const WINDOWS_INSTALL =
	"irm https://github.com/trajectonomics/trajectonomics/releases/latest/download/install.ps1 | iex"
const NPM_INSTALL = "npx @trajectonomics/cli@latest --version"
const BUNX_INSTALL = "bunx @trajectonomics/cli@latest --version"
// Both Skills publish from `skills/customer` in this repository (skills ADR-0003, ADR-0005). `trajectonomics/internal-skills`
// keeps only the Skills an internal session runs, so an install line that names it gives a customer
// no `traj` once the internal copy is retired, and one that drops `--skill traj` would add an
// internal session's Skills to their repository (cli#152).
const SKILL_SOURCE = "trajectonomics/trajectonomics/skills/customer"
const SETUP_SKILL_COMMAND = `npx -y skills@1.9.0 add ${SKILL_SOURCE} --skill traj-onboarding -g -y`
const OPERATOR_SKILL_COMMAND = `npx -y skills@1.9.0 add ${SKILL_SOURCE} --skill traj -g -y`
const INSTALL_COMMANDS = [SCRIPT_INSTALL, WINDOWS_INSTALL, NPM_INSTALL, BUNX_INSTALL]

// The section that describes projections, fi and scenario tax, which the release ships (ADR-0034).
const FUTURE_HEADING = "\n## Reading the future\n"
const [, afterFuture = ""] = readme.split(FUTURE_HEADING)
const futureSection = afterFuture.split("\n## ")[0] ?? ""

// The unscoped npm package `traj` belongs to someone else: npx/bunx must never take it bare.
const UNSCOPED_TRAJ = /\b(?:npx|bunx)\s+(?:-\S+\s+)*traj\b/

const at = (needle: string) => beforeDevelopment.indexOf(needle)
const visibleAt = (needle: string | RegExp) =>
	typeof needle === "string" ? firstScreen.indexOf(needle) : firstScreen.search(needle)
const CHANNELS = /which channel/i
const UNINSTALL = /uninstall/i

describe("the README first screen", () => {
	it("ends at the Development heading", () => {
		expect(readme).toContain(DEVELOPMENT_HEADING)
	})

	it("says what openretire is, who operates it, and that it never calls a model", () => {
		expect(firstScreen).toContain("free, open-source financial simulation software")
		expect(firstScreen).toMatch(/an AI agent operates it/i)
		expect(firstScreen).toMatch(/never calls a model/i)
	})

	it("keeps the published install commands character for character", () => {
		for (const command of INSTALL_COMMANDS) {
			expect(at(command)).toBeGreaterThan(-1)
		}
	})

	it("names the setup skill first and the operator skill second, above the channels", () => {
		const channels = visibleAt(CHANNELS)
		const uninstall = visibleAt(UNINSTALL)
		// Each command is one line of the raw slice, so a broken or wrapped shell line fails here.
		for (const command of [...INSTALL_COMMANDS, SETUP_SKILL_COMMAND, OPERATOR_SKILL_COMMAND]) {
			expect(at(command)).toBeGreaterThan(-1)
		}
		expect(channels).toBeGreaterThan(-1)
		expect(uninstall).toBeGreaterThan(-1)
		expect(at(SETUP_SKILL_COMMAND)).toBeGreaterThan(at(BUNX_INSTALL))
		expect(at(OPERATOR_SKILL_COMMAND)).toBeGreaterThan(at(SETUP_SKILL_COMMAND))
		expect(visibleAt(SETUP_SKILL_COMMAND)).toBeLessThan(channels)
		expect(visibleAt(OPERATOR_SKILL_COMMAND)).toBeLessThan(channels)
		expect(visibleAt(OPERATOR_SKILL_COMMAND)).toBeLessThan(uninstall)
	})

	it("gives each skill command one sentence of its own", () => {
		const setupStep = firstScreen.slice(
			visibleAt(SETUP_SKILL_COMMAND),
			visibleAt(OPERATOR_SKILL_COMMAND),
		)
		const operatorStep = firstScreen.slice(visibleAt(OPERATOR_SKILL_COMMAND), visibleAt(CHANNELS))
		expect(setupStep).toMatch(/asks about your situation and goal/i)
		expect(setupStep).toMatch(
			/installs the traj operating skill from skills\/customer in this repository/i,
		)
		expect(operatorStep).toMatch(/already set up/i)
		expect(firstScreen).not.toMatch(/adds only the traj skill/i)
	})

	it("installs both Skills from the repository that publishes them", () => {
		const sources = [...readme.matchAll(/npx (?:-y skills@[\d.]+|skills) add (\S+) --skill/g)].map(
			(match) => match[1] ?? "",
		)
		expect(sources).toEqual([SKILL_SOURCE, SKILL_SOURCE])
		expect(firstScreen).not.toContain("trajectonomics/internal-skills")
	})

	it("says the skill step needs Node, which the install scripts do not", () => {
		const channels = visibleAt(CHANNELS)
		const skill = visibleAt(SETUP_SKILL_COMMAND)
		expect(skill).toBeGreaterThan(-1)
		expect(channels).toBeGreaterThan(skill)
		const step = firstScreen.slice(skill, channels)
		expect(step).toMatch(/\bneeds? Node\b/)
		expect(step).toMatch(/install scripts do not/)
	})

	it("leaves the Bun-only sentence to Development", () => {
		expect(firstScreen).not.toContain("Bun-only")
		expect(development).toContain("The sources are Bun-only; a released binary needs nothing.")
	})

	it("claims no tax meaning and offers no Homebrew", () => {
		expect(firstScreen).not.toMatch(/\btax/i)
		expect(firstScreen).not.toMatch(/thailand/i)
		expect(firstScreen).not.toMatch(/financial independence/i)
		expect(firstScreen).not.toMatch(/\b(?:homebrew|brew)\b/i)
	})

	it("links the product page and the docs page, and no other site host", () => {
		// A trajectonomics.com link, on any of its hosts, is allowed only for OpenRetire's page and the docs path.
		const siteUrls = [
			"https://trajectonomics.com/openretire/",
			"https://trajectonomics.com/docs/",
			// The `tx` page of the Docs Portal, which documents `traj tx import` (cli#96).
			"https://trajectonomics.com/docs/cli/commands/tx/",
		]
		const linked =
			beforeDevelopment.match(/https?:\/\/(?:[\w-]+\.)?trajectonomics\.com[^\s)\]]*/g) ?? []
		expect(linked.length).toBeGreaterThan(0)
		for (const url of linked) {
			expect(siteUrls).toContain(url)
		}
		for (const url of siteUrls) {
			expect(linked).toContain(url)
		}
		expect(firstScreen).not.toMatch(/workers\.dev/i)
	})
})

// The install page is where a person hands their bank history to an agent, so it names the
// ledger beside the download cache and the command that takes a lossless copy (cli#143).
const LEDGER_PATH = "~/.traj/traj.db"
const EXPORT_COMMAND = "openretire export --format jsonl --out backup"

describe("the README says where the ledger lives", () => {
	it("names the ledger in the data directory, and TRAJ_HOME when it is set", () => {
		expect(firstScreen).toContain(`keeps the ledger in ${LEDGER_PATH}`)
		expect(firstScreen).toContain("traj.db inside TRAJ_HOME")
		expect(firstScreen).toContain("the same path on Linux, macOS and Windows")
	})

	it("says the bin cache is disposable and the data directory is not", () => {
		expect(firstScreen).toContain("disposable bin/ download cache")
		expect(firstScreen).toContain("deleting the data directory deletes the ledger")
	})

	it("names the lossless copy after the uninstall step, so the passage explains the directory", () => {
		// `uninstall` mentions the cache first; the ledger path is what disambiguates it.
		const uninstall = visibleAt(UNINSTALL)
		expect(at(EXPORT_COMMAND)).toBeGreaterThan(-1)
		expect(visibleAt(LEDGER_PATH)).toBeGreaterThan(uninstall)
		expect(visibleAt(EXPORT_COMMAND)).toBeGreaterThan(uninstall)
	})

	it("removes both bin names on every channel it lists", () => {
		const step = firstScreen.slice(visibleAt(UNINSTALL), visibleAt(LEDGER_PATH))
		expect(step).toContain("~/.local/bin/openretire")
		expect(step).toContain("%LOCALAPPDATA%\\traj\\bin")
		expect(step).toContain("traj")
		expect(step).toContain("npx")
	})

	it("says --out must not exist yet and that JSONL is the only lossless format", () => {
		expect(firstScreen).toContain("must not exist yet")
		expect(firstScreen).toContain("JSONL is the only lossless export format")
	})
})

// A person with a real ledger loads a statement with one command, so the front door names it (cli#96).
const IMPORT_HEADING = "\n## Importing a statement\n"
const [, afterImport = ""] = readme.split(IMPORT_HEADING)
const importSection = afterImport.split("\n## ")[0] ?? ""

describe("the README's import section", () => {
	it("follows the first commands and comes before Development", () => {
		const first = readme.indexOf("\n## Your first commands\n")
		const importAt = readme.indexOf(IMPORT_HEADING)
		expect(first).toBeGreaterThan(-1)
		expect(importAt).toBeGreaterThan(first)
		expect(readme.indexOf(DEVELOPMENT_HEADING)).toBeGreaterThan(importAt)
	})

	it("names the template, the dry run and stdin", () => {
		expect(importSection).toContain("openretire tx import --template")
		expect(importSection).toContain("--dry-run")
		expect(importSection).toContain("`-`")
	})

	it("prints the template header the importer reads, and that is all", async () => {
		const header = "date,from,to,amount,memo,external_ref,project"
		expect(importSection).toContain(`
${header}
`)
		const printed = await capture(["tx", "import", "--template"], {})
		expect(printed.out).toBe(header)
	})

	it("links the docs page for tx, and sample rows stay out of it", () => {
		expect(importSection).toContain("https://trajectonomics.com/docs/cli/commands/tx/")
		// ADR-0025: the template prints no sample row, so the README copies none.
		expect(importSection).not.toMatch(/^\d{4}-\d{2}-\d{2},/m)
	})
})

describe("the README's projection section", () => {
	it("describes the projection, fi and scenario tax commands", () => {
		expect(readme).toContain(FUTURE_HEADING)

		for (const command of [
			"openretire projection run",
			"openretire projection compare",
			"openretire fi",
			"openretire scenario tax",
		]) {
			expect(futureSection).toContain(command)
		}
	})
})

describe("the README anywhere", () => {
	it("never sends a reader to the unscoped package", () => {
		expect(readme).not.toMatch(UNSCOPED_TRAJ)
	})

	it("tells a reader to type openretire, and keeps traj only as the old name", () => {
		// A `traj <command>` mention is a copyable command under the retired name.
		expect(readme).not.toMatch(/(?<![\w./\\-])traj\s+[a-z]/)
	})

	it("names only commands this tree has, or marks the section that ships them", () => {
		// The offline half of the release-docs check (ADR-0034): no network, so the tree's own
		// paths stand in for a release and the freshness rule stays with the weekly run.
		const known = leavesOf(root).map(({ path }) => path.join(" "))
		expect(checkReleaseDocs({ readme, known, notes: [] })).toEqual([])
	})
})
