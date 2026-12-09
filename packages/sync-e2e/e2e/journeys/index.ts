import { deleteAgainstAnEdit } from "./delete-against-an-edit"
import type { Journey } from "./journey"
import { offlineEditsConverge } from "./offline-edits-converge"
import { recoveryKeyAndSecondPhone } from "./recovery-key-and-second-phone"

/** Every journey, which each relay kind runs. Each journey gets a fresh world of its own. */
export const journeys: readonly Journey[] = [
	recoveryKeyAndSecondPhone,
	offlineEditsConverge,
	deleteAgainstAnEdit,
]
