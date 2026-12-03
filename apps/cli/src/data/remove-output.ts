import { z } from "zod"
import { countsSchema } from "../counts"

/** What `data remove` reports: the files it deleted, the files it kept and the rows that went. */
export const removedOutput: z.ZodType = z.strictObject({
	directory: z.string().describe("The data directory the database was removed from."),
	database: z.string().describe("The database file removed, an absolute path."),
	backup: z.string().describe("The backup file that held a copy of the removed data."),
	removed: z.array(z.string()).describe("Every file removed, absolute paths."),
	kept: z.array(z.string()).describe("What remains in the data directory, sorted by name."),
	rows: countsSchema.describe("Rows that were removed, tombstones included."),
})
