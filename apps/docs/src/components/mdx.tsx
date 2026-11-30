import { DocsBody } from "fumadocs-ui/layouts/notebook/page"
import defaultMdxComponents from "fumadocs-ui/mdx"
import type { MDXComponents } from "mdx/types"
import { SlabCodeBlock } from "./code-block"
import { brandHeading } from "./heading"

/** MDX components of the Docs Portal pages. */
export function getMDXComponents(components?: MDXComponents): MDXComponents {
	return { ...defaultMdxComponents, ...components }
}

// `wrapper` gives the content its prose styles (Fumadocs Astro integration); `pre` draws the
// brand's copy control and the headings draw the brand's anchor glyphs (brand ADR 0007).
export default getMDXComponents({
	wrapper: DocsBody,
	pre: SlabCodeBlock,
	h1: brandHeading("h1"),
	h2: brandHeading("h2"),
	h3: brandHeading("h3"),
	h4: brandHeading("h4"),
	h5: brandHeading("h5"),
	h6: brandHeading("h6"),
})
