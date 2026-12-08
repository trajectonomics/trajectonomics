import { type ScanSql, type StorageScan, scanStorage } from "../storage-scan"
import { assertOpen, type RestoreGate } from "./restore-gate"

/**
 * The canary's read-only scan of one object's storage (ADR 0003, decision 4). It is refused while the object is
 * restoring, as every other call on it is, so a scan never reads the data a restore is replacing.
 */
export function scanObjectStorage(gate: RestoreGate, sql: ScanSql, needles: string[]): StorageScan {
	assertOpen(gate)
	return scanStorage(sql, needles)
}
