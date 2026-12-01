/** The props step Spending's form takes, kept beside the component so its script stays short. */
import type { CategoryChange, FreeChange } from "../../client/start-spend-actions"
import type { DependentChange } from "../../client/start-spend-dependent"
import type { SetupRefusal } from "../../lib/edit/setup-refusal"
import type { SpendAnswers } from "../../lib/view/start/spend"
import type { SetupPerson } from "../../lib/view/start/you"

/** Everything the Spending form renders, and the callbacks it reports. */
export interface SpendingStepProps {
	readonly answers: SpendAnswers
	readonly people: readonly SetupPerson[]
	readonly hasPartner: boolean
	readonly holderName: string
	readonly partnerName: string
	readonly problems: ReadonlyMap<string, string>
	readonly refusal: SetupRefusal | null
	/** A refusal no cost row draws, such as one on a person, shown above the primary. */
	readonly refusalAbove: SetupRefusal | null
	readonly editable: boolean
	readonly busy: boolean
	readonly onCategory: (name: string, change: CategoryChange) => void
	readonly onAddFree: () => `out-${number}`
	readonly onFree: (id: string, change: FreeChange) => void
	readonly onRemoveFree: (id: string) => void
	readonly onDependent: (person: string, change: DependentChange) => void
	readonly onNext: () => void
}
