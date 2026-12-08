import { HomeLayout } from "fumadocs-ui/layouts/home"
import { baseOptions } from "../lib/layout.shared"
import { TABS, tabUrl } from "../lib/tabs"
import { TRUST_FACTS } from "../lib/trust-facts"
import { HeaderTabs, headerSearchTrigger, headerTabs } from "./docs-shell"
import { PageHero } from "./landing/page-hero"
import { AgentPrompt } from "./landing/prompt"
import { AgentRoutes, AudienceEntries } from "./landing/sections"
import { Provider, type ProviderProps } from "./provider"

/**
 * React island for the Landing Page, in the Site's format (ADR 0021, the Site's ADR 0051): the hero with the
 * prompt a reader hands their Agent, the trust facts under it, one entry per audience and the three ways an
 * Agent reads the Portal on its own. The header carries the same centred Tabs as every docs page from `lg`
 * up, with neither current, and the search in its right slot.
 */
export function Landing(props: ProviderProps) {
	const options = baseOptions()
	const [operator, contributor] = TABS

	return (
		<Provider {...props}>
			<HomeLayout
				{...options}
				nav={{ ...options.nav, children: <HeaderTabs tabs={headerTabs(props.pathname)} /> }}
				slots={{ searchTrigger: headerSearchTrigger }}
			>
				<div id="landing-body" className="flex w-full flex-1 flex-col">
					<PageHero
						eyebrow="Docs"
						headingPrefix="Your Agent asks."
						headingAccent="traj computes."
						lede="traj never calls a model, so every number is computed."
						primary={{ label: "Start with traj", href: tabUrl(operator) }}
						secondary={{ label: "Contribute to the tax rules", href: tabUrl(contributor) }}
						trust={TRUST_FACTS}
						visual={<AgentPrompt />}
					/>
					<AudienceEntries />
					<AgentRoutes />
				</div>
			</HomeLayout>
		</Provider>
	)
}
