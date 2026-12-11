import { describe, expect, it } from "bun:test"
import { skillFrontmatter } from "./skill-frontmatter"
import {
	codeSpans,
	ONBOARDING_SKILL_PATH,
	OPERATING_SKILL_PATH,
	read,
	SKILL_VERSION,
	SKILLS_SOURCE,
	section,
	WEBSITE_COMMAND,
} from "./skills-test-support"

/**
 * Static checks on the first-party onboarding Skill the website installs. The networked check that
 * runs the install has its own file, `check-skills-install.test.ts`.
 */
const CLI_REPOSITORY = "https://github.com/trajectonomics/trajectonomics/tree/main/apps/cli"
const CLI_PACKAGE = "@trajectonomics/cli"
/** The raw-content manifest template at a pinned commit, in both Skills: the blob page is HTML. */
const RAW_MANIFEST_URL =
	"https://raw.githubusercontent.com/trajectonomics/trajectonomics/<commit>/skills/customer/skills.manifest.json"
/**
 * The Ledger File: the one path that says the ledger has been opened on this machine. `TRAJ_HOME` is
 * the command line's own override, so the Skill tests the same file the CLI would open. The `${` is
 * escaped because it is part of the path, not a placeholder in this file.
 */
const LEDGER_FILE = `\${TRAJ_HOME:-~/.traj}/traj.db`

describe("the traj-onboarding Skill", () => {
	const { fields, block, body } = skillFrontmatter(
		read(ONBOARDING_SKILL_PATH),
		ONBOARDING_SKILL_PATH,
	)

	it("is named traj-onboarding and fires on getting started with someone's money", () => {
		expect(fields.get("name")).toBe("traj-onboarding")
		const description = fields.get("description") ?? ""
		expect(description.length).toBeGreaterThan(0)
		expect(description.length).toBeLessThanOrEqual(1024)
		const lower = description.toLowerCase()
		for (const trigger of ["get started", "install", "financial situation", "goal"]) {
			expect(lower).toContain(trigger)
		}
	})

	it("is loaded by the agent itself, so a visitor needs no slash command", () => {
		expect(fields.has("disable-model-invocation")).toBe(false)
	})

	it("carries the stable release version in frontmatter metadata, which the Site announces", () => {
		expect(block).toMatch(/^metadata:/m)
		expect(block).toContain(`\n  version: "${SKILL_VERSION}"`)
	})

	it("says it sets up a returning person too, as well as someone starting out", () => {
		const description = (fields.get("description") ?? "").toLowerCase()
		expect(description).toContain("already has a ledger")
	})

	it("names one install command, the one the README documents, with -y stated once", () => {
		const installLines = body.split("\n").filter((line) => line.trim().startsWith(WEBSITE_COMMAND))
		expect(installLines).toEqual([WEBSITE_COMMAND])
		expect(body.split("an unattended run appends `-y`")).toHaveLength(2)
	})

	it("installs the published set globally, from the commit the global lock records", () => {
		const stepTwo = section(body, "Step 3: Install the skill that operates `traj`")
		expect(stepTwo).toContain(`\`\${XDG_STATE_HOME}/skills/.skill-lock.json\``)
		expect(stepTwo).toContain("`~/.agents/.skill-lock.json`")
		expect(stepTwo).not.toContain("`./skills-lock.json`")
		expect(stepTwo).toContain("Never install from `main`")
		expect(stepTwo).toContain("skills.manifest.json")
		expect(stepTwo).toContain(`npx -y skills@1.9.0 add ${SKILLS_SOURCE}#<commit> --skill <name> -g`)
		expect(stepTwo).toContain("into the global scope with `-g`")
		expect(stepTwo).not.toContain("add `-g` when the project list")
		expect(stepTwo).toContain("Skip a row below its floor")
		expect(stepTwo).toContain("install `traj` alone from the pin")
		expect(body).toContain("skills@1.9.0 list -g --json")
		expect(body).not.toContain("skills@1.9.0 list --json")
		expect(body).not.toContain("internal-skills")
	})

	it("installs this skill globally first when the global lock has no entry, then reads its pin", () => {
		const stepTwo = section(body, "Step 3: Install the skill that operates `traj`")
		expect(stepTwo).toContain(
			"npx -y skills@1.9.0 add trajectonomics/trajectonomics/skills/customer --skill traj-onboarding -g -y",
		)
		expect(stepTwo).toContain("then read the global lock again")
		expect(stepTwo).toContain("A project copy that was already")
		expect(stepTwo).toContain("never delete it")
		expect(stepTwo).toContain("`npx -y skills@1.9.0 remove <name>`")
	})

	it("runs the scoped command line package and points PATH installs at the CLI repository", () => {
		expect(body).toContain(CLI_PACKAGE)
		expect(body).toContain(CLI_REPOSITORY)
		expect(body).not.toMatch(/\bnpx\s+(?:-y\s+)?traj\b/)
	})

	it("tests for the Ledger File, at the path the command line fixes on every platform", () => {
		const check = section(body, "Check what is already done")
		expect(check).toContain(LEDGER_FILE)
		expect(codeSpans(check).filter((span) => span.includes("TRAJ_HOME"))).toEqual([LEDGER_FILE])
	})

	it("checks the Ledger File first, before the two install checks run", () => {
		const check = section(body, "Check what is already done")
		const ledgerAt = check.indexOf(LEDGER_FILE)
		expect(ledgerAt).toBeGreaterThan(-1)
		expect(ledgerAt).toBeLessThan(check.indexOf("**Command line**"))
		expect(ledgerAt).toBeLessThan(check.indexOf("**Scope and operating skill**"))
	})

	it("names only the version and schema of its own, so the rest comes from traj schema", () => {
		const commands = codeSpans(body).filter((span) => span.startsWith("traj "))
		expect([...new Set(commands)].sort()).toEqual(["traj --version", "traj schema"])
	})

	it("defines the resolved form once in Step 1 and uses it for init and doctor in Step 2", () => {
		const stepOne = section(body, "Step 1: Install the command line")
		expect(stepOne).toContain("**The resolved form.**")
		expect(stepOne).toContain(
			"bare `traj` if Step 1 found it on PATH, else the same pinned npx spec that passed Step 1",
		)
		expect(stepOne).toContain("`npx -y @trajectonomics/cli@<version>`")
		expect(body.indexOf("**The resolved form.**")).toBeLessThan(
			body.indexOf("## Step 2: Create the ledger"),
		)
		const stepTwo = section(body, "Step 2: Create the ledger")
		expect(stepTwo).toContain("<resolved form> init --json")
		expect(stepTwo).toContain("<resolved form> doctor --json")
		expect(stepTwo).toContain("run the resolved form from Step 1")
		expect(stepTwo).toContain("Run the doctor in the resolved form")
		expect(stepTwo).not.toContain("traj init --json")
		expect(stepTwo).not.toContain("traj doctor --json")
	})

	it("gates on the skills CLI's Node floor before any download, separate from the CLI's", () => {
		const gates = section(body, "Before anything downloads")
		expect(gates).toContain("`skills@1.9.0` needs Node 22.20 or later")
		expect(gates).toContain("separate from the command line's Node 20 floor")
		expect(gates).toContain("Say so before the version checks")
		expect(body.indexOf("## Before anything downloads")).toBeLessThan(
			body.indexOf("## Check what is already done"),
		)
	})

	it("gives the raw manifest URL at the pin in both Skills, never the blob page", () => {
		expect(body).toContain(RAW_MANIFEST_URL)
		expect(body).not.toContain("blob/<commit>/skills/customer/skills.manifest.json")
		const operating = read(OPERATING_SKILL_PATH)
		expect(operating).toContain(RAW_MANIFEST_URL)
		expect(operating).not.toContain("blob/<commit>/skills/customer/skills.manifest.json")
	})

	it("opens Step 4 from what the Ledger File check found, in five fixed lead-ins", () => {
		const stepThree = section(body, "Step 4: Ask once, then hand over")
		for (const leadIn of [
			"**A ledger file already exists.**",
			"**It holds rows.**",
			"**It holds nothing yet.**",
			"**The read failed.**",
			"**No ledger file yet.**",
		])
			expect(stepThree).toContain(leadIn)
	})

	it("asks the two questions from zero only where there is no Ledger File", () => {
		const stepThree = section(body, "Step 4: Ask once, then hand over")
		const fromZeroAt = stepThree.indexOf("**No ledger file yet.**")
		expect(fromZeroAt).toBeGreaterThan(-1)
		expect(stepThree.slice(0, fromZeroAt)).not.toContain("their financial situation")
		expect(stepThree.slice(fromZeroAt)).toContain("their financial situation, and their goal")
	})

	it("confirms what the ledger holds with one question, and asks the goal again", () => {
		const stepThree = section(body, "Step 4: Ask once, then hand over")
		expect(stepThree).toContain("does that match, and what is their goal")
	})

	it("reports a read that failed and hands over, rather than interviewing the person", () => {
		const stepThree = section(body, "Step 4: Ask once, then hand over")
		expect(stepThree).toMatch(/read failed\.\*\* Report what the command line said/)
		expect(stepThree).toContain("without an interview")
	})

	it("says another machine needs setup once, instead of that setup is never needed again", () => {
		expect(body).toContain("another machine needs setup once")
		expect(body).not.toContain("never needed again")
	})

	it("creates the ledger after the CLI check, from the output's database path, with a doctor check", () => {
		const stepTwo = section(body, "Step 2: Create the ledger")
		expect(body).toContain("## Step 1: Install the command line")
		expect(body.indexOf("## Step 1: Install the command line")).toBeLessThan(
			body.indexOf("## Step 2: Create the ledger"),
		)
		expect(stepTwo).toContain("<resolved form> init --json")
		expect(stepTwo).toContain('"created":false')
		expect(stepTwo).toContain("Read `database` from the output")
		expect(stepTwo).toContain("Never remove, overwrite or re-create a ledger a person already has")
		expect(stepTwo).toContain("<resolved form> doctor --json")
		expect(stepTwo).toContain("the `exists` field of the `database` object is true")
		expect(stepTwo).toContain("record their first account or transaction in this same session")
		expect(stepTwo).toContain("the doctor's `database` object has `exists` set to true")
	})
})
