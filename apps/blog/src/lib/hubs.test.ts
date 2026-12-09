import { describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { join } from "node:path"
import {
	groupByType,
	HUB_PRODUCTS,
	hubAlternates,
	hubOf,
	hubPath,
	hubPostsOf,
	newestEditOf,
} from "./hubs"
import { LANGUAGES, type Language } from "./languages"
import { POST_TYPES, type PostType, typeFolder } from "./posts"
import { PRODUCTS, type Product } from "./products"

/** The blog's pages, where each hub's route files live. */
const PAGES = join(import.meta.dir, "..", "pages")

describe("the hub products", () => {
	test("name OpenJot and nothing else, and every one is a Product", () => {
		expect([...HUB_PRODUCTS]).toEqual(["openjot"])
		for (const product of HUB_PRODUCTS) {
			expect(PRODUCTS).toContain(product as Product)
		}
	})

	test("never collide with a Language, a Post Type or a Post Type's folder", () => {
		const taken: readonly string[] = [...LANGUAGES, ...POST_TYPES, ...POST_TYPES.map(typeFolder)]
		for (const product of HUB_PRODUCTS) {
			expect(taken).not.toContain(product)
		}
	})

	test("have both route files, with the product named as a static folder", () => {
		for (const product of HUB_PRODUCTS) {
			expect(existsSync(join(PAGES, product, "index.astro"))).toBe(true)
			expect(existsSync(join(PAGES, "[lang]", product, "index.astro"))).toBe(true)
		}
	})
})

describe("a hub's addresses", () => {
	test("sit at the product's folder in each Language Tree", () => {
		expect(hubPath("openjot", "en")).toBe("/blog/openjot/")
		expect(hubPath("openjot", "th")).toBe("/th/blog/openjot/")
	})

	test("state reciprocal alternates, with x-default on the English address", () => {
		expect(hubAlternates("openjot")).toEqual([
			{ hreflang: "en", path: "/blog/openjot/" },
			{ hreflang: "th", path: "/th/blog/openjot/" },
			{ hreflang: "x-default", path: "/blog/openjot/" },
		])
	})
})

/** A Post's facts for the selection tests: only what the hub reads. */
function fact(
	type: PostType,
	products: readonly Product[],
	languages: readonly Language[],
	publishedOn: string,
	updatedOn?: string,
) {
	return {
		type,
		products,
		languages,
		publishedOn: new Date(publishedOn),
		...(updatedOn === undefined ? {} : { updatedOn: new Date(updatedOn) }),
	}
}

describe("the Posts a hub lists", () => {
	const guideBoth = fact("guide", ["openjot"], ["en", "th"], "2026-12-07")
	const compareEn = fact("compare", ["openjot"], ["en"], "2026-11-28")
	const essayTraj = fact("essay", ["traj"], ["en", "th"], "2026-11-22")
	const generalEn = fact("guide", [], ["en"], "2026-11-20")
	const guideTh = fact("guide", ["openjot"], ["th"], "2026-12-01")
	const posts = [guideBoth, compareEn, essayTraj, generalEn, guideTh]

	test("keep only the Posts about the product that are written in the Language, in order", () => {
		expect(hubPostsOf(posts, "openjot", "en")).toEqual([guideBoth, compareEn])
		expect(hubPostsOf(posts, "openjot", "th")).toEqual([guideBoth, guideTh])
	})

	test("group by Post Type in the front page's order, and leave an empty type out", () => {
		const groups = groupByType(hubPostsOf(posts, "openjot", "en"))
		expect(groups.map((group) => group.type)).toEqual(["compare", "guide"])
		expect(groupByType([guideBoth])).toEqual([{ type: "guide", posts: [guideBoth] }])
		expect(groupByType([])).toEqual([])
	})

	test("state the newest last edit, which is the update where a Post has one", () => {
		const edited = [fact("guide", ["openjot"], ["en"], "2026-11-23", "2026-12-07")]
		expect(newestEditOf([...edited, fact("compare", ["openjot"], ["en"], "2026-11-28")])).toEqual(
			new Date("2026-12-07"),
		)
		expect(newestEditOf([])).toBeUndefined()
	})

	test("name the hub a Post's trail goes through, and none for a general Post or a traj Post", () => {
		expect(hubOf({ products: ["openjot"] })).toBe("openjot")
		expect(hubOf({ products: ["traj", "openjot"] })).toBe("openjot")
		expect(hubOf({ products: ["traj"] })).toBeUndefined()
		expect(hubOf({ products: [] })).toBeUndefined()
	})
})
