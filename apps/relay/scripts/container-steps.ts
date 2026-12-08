import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { MARKER } from "../src/bun/test-records"
import { docker } from "./container-docker"

/** `RELAY_TEST_IMAGE` gives a run its own tag, so two runs on one machine never replace each other's image. */
export const IMAGE = process.env["RELAY_TEST_IMAGE"] ?? "trajectonomics-relay:test"
const DOCKERFILE = "apps/relay/Dockerfile"
const ROOT = join(import.meta.dir, "..", "..", "..")

/** One line per step, so a CI log shows how far the run got. */
export function ok(step: string): void {
	console.log(`ok ${step}`)
}

export async function buildImage(): Promise<void> {
	const build = Bun.spawn(["docker", "build", "-f", DOCKERFILE, "-t", IMAGE, "."], {
		cwd: ROOT,
		stdout: "inherit",
		stderr: "inherit",
	})
	if ((await build.exited) !== 0) throw new Error(`docker build of ${IMAGE} failed`)
	ok(`built ${IMAGE} from ${DOCKERFILE}`)
}

export async function requireImage(): Promise<void> {
	if ((await docker(["image", "inspect", IMAGE])).code !== 0) {
		throw new Error(`${IMAGE} is not built: run without --no-build`)
	}
	ok(`${IMAGE} exists (--no-build)`)
}

/** Off loopback the server needs a token, so a container without one exits non-zero and says so. */
export async function refusesWithoutToken(): Promise<void> {
	const run = await docker(["run", "--rm", IMAGE])
	if (run.code === 0 || !run.err.includes("RELAY_TOKEN is required")) {
		throw new Error(`expected a refusal without RELAY_TOKEN, got exit ${run.code}: ${run.err}`)
	}
	ok(`without RELAY_TOKEN the container exits ${run.code} and names the token`)
}

/** A clean stop leaves `relay.state` behind. */
export function checkStopped(dir: string): void {
	if (!existsSync(join(dir, "relay.state"))) throw new Error("no relay.state after a clean stop")
	ok("docker stop (SIGTERM) exits 0 and writes relay.state")
}

const holdsMarker = (bytes: Buffer): boolean => bytes.indexOf(Buffer.from(MARKER)) !== -1

/**
 * No file holds the plaintext marker. Two controls keep the scan honest: the same search finds the
 * marker once it is planted in a copy of relay.sqlite, and the first record's ciphertext is there.
 */
export function scanDataDir(dir: string, firstCiphertext: Uint8Array): void {
	const names = readdirSync(dir)
	for (const name of names) {
		if (holdsMarker(readFileSync(join(dir, name)))) {
			throw new Error(`${name} holds the plaintext ${MARKER}`)
		}
	}
	const database = readFileSync(join(dir, "relay.sqlite"))
	if (!holdsMarker(Buffer.concat([database, Buffer.from(MARKER)]))) {
		throw new Error("the scan misses a planted marker: it proves nothing")
	}
	if (database.indexOf(firstCiphertext) === -1) {
		throw new Error("relay.sqlite lacks the first record's ciphertext: the scan proves nothing")
	}
	ok(`no plaintext in ${names.length} data files, and the ciphertext is in relay.sqlite`)
}
