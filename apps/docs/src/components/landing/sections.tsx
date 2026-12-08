import type { IconName } from "@trajectonomics/brand/current/icons.mjs"
import { AGENT_ROUTES_HEADING, type AgentRoute, agentRoutes } from "../../lib/agent-start"
import { SITE_ORIGIN } from "../../lib/site"
import { TABS, tabUrl } from "../../lib/tabs"
import { Icon } from "../Icon"
import { CopiedStatus, CopyGlyph, useCopy } from "./copy"

/** The ways an Agent reads the Portal, with the Portal's absolute URLs. */
const ROUTES = agentRoutes(SITE_ORIGIN)

/** The icon each Tab's entry carries, in the Tabs' order: the Operator's laptop, the Contributor's fork. */
const TAB_ICONS = ["laptop", "git-fork"] as const satisfies readonly IconName[]

/** The icon each route carries, in the routes' order: the index, a page as Markdown, a request for Markdown. */
const ROUTE_ICONS = ["book-open", "file-text", "scan-line"] as const satisfies readonly IconName[]

/** The home's section head (the Site's ADR 0012): a mono eyebrow, one display heading and an optional lede. */
function SectionHead({
	headingId,
	eyebrow,
	heading,
	lede,
}: {
	readonly headingId: string
	readonly eyebrow: string
	readonly heading: string
	readonly lede?: string | undefined
}) {
	return (
		<div className="section-head">
			<p className="eyebrow font-(family-name:--font-meta) text-xs text-fd-foreground">{eyebrow}</p>
			<h2
				id={headingId}
				className="section-heading font-(family-name:--font-display) text-3xl text-balance text-fd-foreground sm:text-4xl"
			>
				{heading}
			</h2>
			{lede === undefined ? null : <p className="section-lede text-fd-muted-foreground">{lede}</p>}
		</div>
	)
}

/** One entry per Tab: its icon, its `entry` as the card's one link, stretched over the card, and what it gives. */
export function AudienceEntries() {
	return (
		<section id="audiences" aria-labelledby="audiences-heading" className="section-surface">
			<div className="section-inner">
				<SectionHead
					headingId="audiences-heading"
					eyebrow="Read it yourself"
					heading="Two ways in"
				/>
				<ul className="grid gap-4 md:grid-cols-2">
					{TABS.map((tab, at) => {
						const descriptionId = `${tab.folder}-entry-description`
						return (
							<li
								key={tab.folder}
								className="group relative flex flex-col gap-3 rounded-sm border border-fd-border bg-fd-background p-6 transition-[border-color] duration-300 hover:border-fd-accent focus-within:ring-2 focus-within:ring-fd-ring"
							>
								<Icon name={TAB_ICONS[at] ?? "circle"} className="size-5 text-fd-accent" />
								<h3 className="text-lg font-medium text-fd-foreground">
									<a
										href={tabUrl(tab)}
										aria-describedby={descriptionId}
										className="outline-none after:absolute after:inset-0"
									>
										{tab.entry}
									</a>
								</h3>
								<p id={descriptionId} className="text-sm text-fd-muted-foreground">
									{tab.description}
								</p>
							</li>
						)
					})}
				</ul>
			</div>
		</section>
	)
}

/** One route an Agent reads by: its icon, its title, what it does, and its line with a copy control. */
function RouteCard({ route, icon }: { readonly route: AgentRoute; readonly icon: IconName }) {
	const [state, copy] = useCopy(route.snippet)
	return (
		<li className="flex flex-col gap-3 rounded-sm border border-fd-border bg-fd-card p-5 transition-colors duration-300 hover:border-fd-accent">
			<Icon name={icon} className="size-5 text-fd-accent" />
			<h3 className="text-base font-semibold text-fd-foreground">{route.title}</h3>
			<p className="text-sm text-fd-muted-foreground">{route.description}</p>
			<div className="mt-auto flex items-start gap-2 rounded-sm border bg-fd-secondary p-2">
				<code className="min-w-0 flex-1 break-all font-mono text-xs leading-relaxed text-fd-secondary-foreground">
					{route.snippet}
				</code>
				<button
					type="button"
					onClick={copy}
					aria-label={`Copy ${route.title}`}
					className={`shrink-0 rounded-sm p-1 transition-colors hover:text-fd-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fd-ring ${state === "copied" ? "text-fd-accent" : "text-fd-muted-foreground"}`}
				>
					<CopyGlyph state={state} />
				</button>
				<CopiedStatus state={state} what={route.title} />
			</div>
		</li>
	)
}

/** The three ways an Agent reads the Docs Portal, each on its own, with a copy control per route. */
export function AgentRoutes() {
	return (
		<section id="agent-routes" aria-labelledby="agent-routes-heading" className="section-muted">
			<div className="section-inner">
				<SectionHead
					headingId="agent-routes-heading"
					eyebrow={AGENT_ROUTES_HEADING}
					heading="Three ways an Agent reads the Portal"
					lede="Each route works on its own, with no reader's help."
				/>
				<ul className="grid gap-4 md:grid-cols-3">
					{ROUTES.map((route, at) => (
						<RouteCard key={route.title} route={route} icon={ROUTE_ICONS[at] ?? "circle"} />
					))}
				</ul>
			</div>
		</section>
	)
}
