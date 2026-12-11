/**
 * Thailand personal income tax filing statuses under Revenue Code Section 57. Plain
 * `"single"`/`"married_joint"` strings are accepted wherever {@link ThFilingStatus} is
 * expected; a value outside this set is refused at runtime (see `resolveThFilingStatus`
 * in `../validate`), never silently read as `"single"`.
 *
 * @statute Thailand Revenue Code Section 57.
 */
export const ThFilingStatus = {
	Single: "single",
	MarriedNoIncomeSpouse: "married_no_income_spouse",
	MarriedSeparate: "married_separate",
	MarriedJoint: "married_joint",
	MarriedSeparate40_1JointRest: "married_separate_40_1_joint_rest",
} as const

/** Union of {@link ThFilingStatus} values. */
export type ThFilingStatus = (typeof ThFilingStatus)[keyof typeof ThFilingStatus]
