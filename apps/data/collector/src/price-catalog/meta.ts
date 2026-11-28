import { type PlanPrice, plan } from "./types"

const MUSE = "https://dev.meta.ai/products/muse-code"

/** Muse Code's four usage tiers, each with the monthly price its page states. */
export const meta: readonly PlanPrice[] = [
	plan("Everyday Usage", 5, MUSE, "$5.00/month"),
	plan("High Usage", 15, MUSE, "$15.00/month"),
	plan("Power Usage", 50, MUSE, "$50.00/month"),
	plan("Maximum Usage", 200, MUSE, "$200.00/month"),
]
