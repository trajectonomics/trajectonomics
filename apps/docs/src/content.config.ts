import { defineCollection } from "astro:content"
import { metaLoader, pageLoader } from "@fumadocs/astro/loaders"
import { pageSchema } from "fumadocs-core/source/schema"
import { z } from "zod"
import { pageMascotSchema } from "./lib/mascot-schema"

export const collections = {
	// The docs schema is Fumadocs' own, plus the optional `mascot` pose the page layout draws
	// beside the title (ADR 0018) and the optional `lang` frontmatter the <html> element uses.
	// Everything else about a page is unchanged.
	docs: defineCollection({
		loader: pageLoader(),
		schema: pageSchema.extend({
			mascot: pageMascotSchema,
			lang: z.enum(["en", "th"]).optional(),
		}),
	}),
	meta: defineCollection({ loader: metaLoader() }),
}
