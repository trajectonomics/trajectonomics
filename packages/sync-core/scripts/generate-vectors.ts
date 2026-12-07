import { writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { buildVectorFiles } from "./vectors/build"

// Writes every vector file under vectors/. The test fails if a committed file differs from this output.
const directory = fileURLToPath(new URL("../vectors/", import.meta.url))
const files = await buildVectorFiles()
for (const [name, text] of Object.entries(files)) {
	writeFileSync(`${directory}${name}`, text)
}
console.log(`wrote ${Object.keys(files).length} vector files to ${directory}`)
