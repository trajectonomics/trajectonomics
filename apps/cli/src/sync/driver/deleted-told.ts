import type { AppError } from "../../errors"
import { markDeletedTold, untoldDeletedSpaces } from "../store/tables"
import type { Session } from "./session"
import { immediate } from "./tx"

/**
 * The end of a successful `sync pull` or `sync push`: every space stored as deleted whose deletion no earlier
 * reporting run told the person about, in id order, marked told in the same write. It is the leaves' step, never
 * an inner pull's, so a deletion another command commits (or a failed run commits before failing) is told here,
 * once, and a failed run marks nothing.
 */
export async function reportUntoldDeleted(session: Session): Promise<string[] | AppError> {
	return immediate(session.db, async () => {
		const untold = untoldDeletedSpaces(session.db)
		markDeletedTold(session.db, untold)
		return { commit: true, value: untold }
	})
}
