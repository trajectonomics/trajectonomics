import { readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { checkFrozen, type Frozen, freezeEntries, readVectorFiles } from "./vectors/frozen"

// Adds every current vector case to released-vectors.json. It refuses to run while a frozen case has
// changed or gone, or a name repeats, so a release can never freeze over a broken contract.
const directory = fileURLToPath(new URL("../vectors/", import.meta.url))
const releasedPath = fileURLToPath(new URL("../released-vectors.json", import.meta.url))
const files = readVectorFiles(directory)
const released = JSON.parse(readFileSync(releasedPath, "utf8")) as Frozen
const problems = checkFrozen(released, files)
if (problems.length > 0) {
	console.error(problems.join("\n"))
	process.exit(1)
}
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
