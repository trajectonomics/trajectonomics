import type { ReactNode } from "react"
import { Icon } from "../Icon"
import { TrustStrip } from "./trust-strip"

/** One link the hero offers: its words and the page it leads to. */
export interface HeroLink {
	readonly label: string
	readonly href: string
}

export interface PageHeroProps {
	/** The small label above the headline. */
	readonly eyebrow: string
	/** The headline's first line, then its accent line; together they keep the headline's words. */
	readonly headingPrefix: string
	readonly headingAccent: string
	/** The one sentence under the headline. */
	readonly lede: string
	/** The one primary action: a filled link. */
	readonly primary: HeroLink
	/** The second start, a text link with an arrow, when the page has one. */
	readonly secondary?: HeroLink | undefined
	/** The three trust facts under the hero. */
	readonly trust: readonly string[]
	/** The page's picture, in the right column from 56.25 rem and under the copy below that. */
	readonly visual: ReactNode
}

/**
 * The hero the Docs Portal's landing takes (the Site's ADR 0051, ported by ADR 0021): the eyebrow, the
 * headline with its accent, the lede and the actions on the left; the picture on the right; the trust facts
 * under both. It is flat on the page's own surface, with no ground and no pill.
 */
export function PageHero({
	eyebrow,
	headingPrefix,
	headingAccent,
	lede,
	primary,
	secondary,
	trust,
	visual,
}: PageHeroProps) {
	return (
		<section data-hero="" className="page-hero bg-fd-background text-fd-foreground">
			<div className="page-hero-inner">
				<div className="page-hero-copy">
					<p className="eyebrow font-(family-name:--font-meta) text-xs text-fd-foreground">
						{eyebrow}
					</p>
					<h1
						data-hero-headline=""
						className="page-hero-heading font-(family-name:--font-display) text-3xl text-fd-foreground sm:text-5xl"
					>
						<span className="page-hero-line">{headingPrefix}</span>{" "}
						<span data-hero-accent="" className="page-hero-line text-fd-accent">
							{headingAccent}
						</span>
					</h1>
					<p data-hero-lede="" className="page-hero-lede text-base text-fd-muted-foreground">
						{lede}
					</p>
					<div className="page-hero-actions">
						<a
							href={primary.href}
							data-hero-primary=""
							className="closing-primary rounded-sm bg-fd-primary font-(family-name:--font-meta) text-xs text-fd-primary-foreground"
						>
							{primary.label}
						</a>
						{secondary === undefined ? null : (
							<a href={secondary.href} className="page-hero-secondary text-sm text-fd-foreground">
								<span className="page-hero-secondary-text">{secondary.label}</span>
								<Icon name="arrow-right" className="page-hero-secondary-arrow" />
							</a>
						)}
					</div>
				</div>
				<div className="page-hero-visual">{visual}</div>
			</div>
			<TrustStrip items={trust} />
		</section>
	)
}
