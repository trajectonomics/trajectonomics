import type { CSSProperties } from "react"

/**
 * The quiet strip of trust facts under the hero (the Site's ADR 0051, ported by ADR 0021): two by two on a
 * phone and one row from 48 rem, its columns set by the count. Each fact is one the Docs Portal already
 * states, so the strip adds no claim.
 */
export function TrustStrip({ items }: { readonly items: readonly string[] }) {
	return (
		<div className="trust-band">
			<ul
				className="trust font-(family-name:--font-meta) text-xs text-fd-muted-foreground"
				style={{ "--trust-count": items.length } as CSSProperties}
			>
				{items.map((item) => (
					<li key={item} className="trust-item">
						{item}
					</li>
				))}
			</ul>
		</div>
	)
}
