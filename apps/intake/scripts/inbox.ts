#!/usr/bin/env bun
/**
 * The owner's private list of submissions (ADR 0001, decision 9). It reads D1 through the owner's
 * own wrangler login, prints rows and never writes them to a file. There is no admin route.
 */
import { body, head, type Row } from "./inbox-print"

type Args = {
	donations: boolean
	all: boolean
	markRead: boolean
	local: boolean
	persistTo: string | null
}
type BoolFlag = "donations" | "all" | "markRead" | "local"

const TARGET = "traj-intake"
const FLAGS: Record<string, BoolFlag> = {
	"--donations": "donations",
	"--all": "all",
	"--mark-read": "markRead",
	"--local": "local",
}
const COLUMNS =
	"rowid, id, kind, app, app_version, platform, lang, created_on, expires_on, read, message, " +
	"reply_email, notified, qr_bank_code, album_name, guessed_bank, chosen_bank, masked_text, image_key"

function fail(message: string): never {
	throw new Error(`intake inbox: ${message}`)
}

function take(args: Args, argv: string[], index: number): number {
	const flag = argv[index] ?? ""
	if (flag === "--persist-to") {
		const value = argv[index + 1] ?? fail("--persist-to needs a directory")
		args.persistTo = value
		return index + 2
	}
	const name = FLAGS[flag] ?? fail(`unknown flag ${flag}`)
	args[name] = true
	return index + 1
}

export function parseArgs(argv: string[]): Args {
	const args: Args = {
		donations: false,
		all: false,
		markRead: false,
		local: false,
		persistTo: null,
	}
	for (let index = 0; index < argv.length; ) index = take(args, argv, index)
	if (args.persistTo !== null && !args.local) fail("--persist-to needs --local")
	return args
}

function wrangler(args: Args, sql: string): Row[] {
	const command = ["bunx", "wrangler", "d1", "execute", TARGET, "--json", "--command", sql]
	command.push(args.local ? "--local" : "--remote")
	if (args.persistTo !== null) command.push("--persist-to", args.persistTo)
	const result = Bun.spawnSync({ cmd: command, stdout: "pipe", stderr: "pipe" })
	if (result.exitCode !== 0) fail(result.stderr.toString().trim() || "wrangler failed")
	const parsed = JSON.parse(result.stdout.toString()) as { results?: Row[] }[]
	return parsed[0]?.results ?? []
}

function markRead(args: Args, rows: Row[]): number {
	const rowids = rows.map((row) => Number(row["rowid"])).filter((rowid) => Number.isInteger(rowid))
	if (rowids.length === 0) return 0
	wrangler(args, `update submission set read = 1 where rowid in (${rowids.join(",")})`)
	return rowids.length
}

const args = parseArgs(process.argv.slice(2))
if (!args.local && (process.env.CLOUDFLARE_ACCOUNT_ID ?? "") === "") {
	fail("--remote needs CLOUDFLARE_ACCOUNT_ID set to the Trajectonomics account")
}
const filters: string[] = []
if (args.donations) filters.push("kind = 'donation'")
if (!args.all) filters.push("read = 0")
const where = filters.length === 0 ? "" : ` where ${filters.join(" and ")}`
const rows = wrangler(args, `select ${COLUMNS} from submission${where} order by rowid`)
if (rows.length === 0) {
	console.log("No submissions.")
	process.exit(0)
}
for (const row of rows) {
	console.log(head(row))
	body(row)
}
if (args.markRead) console.log(`Marked ${markRead(args, rows)} as read.`)
