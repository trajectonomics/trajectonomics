import type { Group } from "../command"
import { defineGroup } from "../command"
import { PROGRAM_NAME } from "../program-name"
import { account } from "./account"
import { backup } from "./backup"
import { balance } from "./balance"
import { baseline } from "./baseline"
import { dashboard } from "./dashboard"
import { data } from "./data"
import { doctor } from "./doctor"
import { exportCommand } from "./export"
import { feedback } from "./feedback"
import { fi } from "./fi"
import { help } from "./help"
import { init } from "./init"
import { inspect } from "./inspect"
import { projection } from "./projection"
import { report } from "./report"
import { restore } from "./restore"
import { scenario } from "./scenario"
import { schema } from "./schema"
import { sync } from "./sync"
import { telemetry } from "./telemetry"
import { tx } from "./tx"
import { version } from "./version"

/** The command tree. Add a command here: one entry, one file (or folder, for a group). */
export const root: Group = defineGroup({
	name: PROGRAM_NAME,
	summary: "OpenRetire command line",
	children: [
		account,
		backup,
		balance,
		baseline,
		dashboard,
		data,
		doctor,
		exportCommand,
		feedback,
		fi,
		help,
		init,
		inspect,
		projection,
		report,
		restore,
		scenario,
		schema,
		sync,
		telemetry,
		tx,
		version,
	],
})
