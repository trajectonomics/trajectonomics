/**
 * The answers step Have & owe would save right now, for the picture's net worth line before the person presses Next:
 * an unchanged form reads the stored rows exactly, and nothing is written here.
 */
import type { Snapshot } from "../lib/contract"
import { haveAnswersOf } from "../lib/view/start/have"
import { startAnswersOf } from "./setup-retry.svelte.js"
import type { StartHaveSession } from "./start-have.svelte.js"

/** Whether this visit changed a new row or a listed Account's owner from what the ledger and plan store. */
export function haveChanged(session: StartHaveSession, snapshot: Snapshot): boolean {
	return (
		JSON.stringify(session.answersOf(snapshot)) !==
		JSON.stringify(haveAnswersOf(snapshot, startAnswersOf(snapshot)))
	)
}
