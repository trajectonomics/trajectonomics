import { readdirSync, readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import type { JsonObject } from "../src/index"
import { duplicateProblems, type Frozen, freezeEntries } from "./vectors/frozen"

// Adds every current vector case to released-vectors.json. A case already there keeps its frozen digest.
const directory = fileURLToPath(new URL("../vectors/", import.meta.url))
const releasedPath = fileURLToPath(new URL("../released-vectors.json", import.meta.url))
const files = Object.fromEntries(
	readdirSync(directory)
		.sort()
		.map((name) => [name, JSON.parse(readFileSync(`${directory}${name}`, "utf8")) as JsonObject]),
)
const problems = duplicateProblems(files)
if (problems.length > 0) {
	console.error(problems.join("\n"))
	process.exit(1)
}
const released = JSON.parse(readFileSync(releasedPath, "utf8")) as Frozen
const current = freezeEntries(files)
const merged = Object.fromEntries(
	Object.keys({ ...released, ...current })
		.sort()
		.map((file) => {
			const cases = { ...current[file], ...released[file] }
			return [
				file,
				Object.fromEntries(
					Object.keys(cases)
						.sort()
						.map((name) => [name, cases[name]]),
				),
			]
		}),
)
writeFileSync(releasedPath, `${JSON.stringify(merged, null, "\t")}\n`)
console.log(
	`froze ${Object.values(merged).reduce((total, cases) => total + Object.keys(cases).length, 0)} cases in ${releasedPath}`,
)
