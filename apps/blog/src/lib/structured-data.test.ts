import { describe, expect, test } from "bun:test"
import { type BlogPostingInput, blogPosting, serializeJsonLd, website } from "./structured-data"
import { breadcrumbList, faqPage } from "./structured-data-hub"

const POST: BlogPostingInput = {
	headline: "A guide to traj",
	description: "How traj works, with every number from a test.",
	datePublished: "2026-11-20",
	image: "https://trajectonomics.com/blog/posts/a/cover.webp",
	inLanguage: "en",
	url: "https://trajectonomics.com/blog/guides/a/",
}

describe("the BlogPosting a Post page states", () => {
	test("names the Post's headline, description, date, language and canonical URL", () => {
		const node = blogPosting(POST)
		expect(node["@type"]).toBe("BlogPosting")
		expect(node.headline).toBe("A guide to traj")
		expect(node.description).toBe(POST.description)
		expect(node.datePublished).toBe("2026-11-20")
		expect(node.inLanguage).toBe("en")
		expect(node.url).toBe(POST.url)
		expect(node.mainEntityOfPage).toBe(POST.url)
	})

	test("names the cover as the image, and the Organization as author and publisher", () => {
		const node = blogPosting(POST)
		expect(node.image).toBe(POST.image)
		const organization = {
			"@type": "Organization" as const,
			name: "Trajectonomics",
			url: "https://trajectonomics.com/",
		}
		expect(node.author).toEqual(organization)
		expect(node.publisher).toEqual(organization)
	})

	test("leaves out the image when the Post names no cover", () => {
		const node = blogPosting({ ...POST, image: undefined })
		expect("image" in node).toBe(false)
	})

	test("states the last edit when the Post says one, and leaves it out otherwise", () => {
		expect(blogPosting({ ...POST, dateModified: "2026-11-30" }).dateModified).toBe("2026-11-30")
		expect("dateModified" in blogPosting(POST)).toBe(false)
	})

	test("is frozen, so a caller cannot change what the page states", () => {
		expect(Object.isFrozen(blogPosting(POST))).toBe(true)
	})

	test("escapes every `<` in the serialized text, so no field can close the script element", () => {
		const written = serializeJsonLd(blogPosting({ ...POST, headline: "a </script> headline" }))
		expect(written).not.toContain("</script>")
		expect(written).toContain("\\u003c/script>")
		expect(JSON.parse(written).headline).toBe("a </script> headline")
	})
})

describe("the WebSite the front page states", () => {
	test("names the blog as a site at the page's own URL, in its language, published by the Organization", () => {
		const node = website({
			description: "Comparisons, guides and news about traj.",
			inLanguage: "th",
			url: "https://trajectonomics.com/th/blog/",
		})
		expect(node["@type"]).toBe("WebSite")
		expect(node.name).toBe("Trajectonomics")
		expect(node.inLanguage).toBe("th")
		expect(node.url).toBe("https://trajectonomics.com/th/blog/")
		expect(node.publisher).toEqual({
			"@type": "Organization" as const,
			name: "Trajectonomics",
			url: "https://trajectonomics.com/",
		})
	})
})

describe("the BreadcrumbList a trail states", () => {
	const node = breadcrumbList([
		{ name: "Blog", url: "https://trajectonomics.com/blog/" },
		{ name: "OpenJot", url: "https://trajectonomics.com/blog/openjot/" },
		{
			name: "Budget from payday",
			url: "https://trajectonomics.com/blog/guides/budget-from-payday/",
		},
	])

	test("lists each step in order, counting positions from one", () => {
		expect(node["@type"]).toBe("BreadcrumbList")
		expect(node.itemListElement.map((item) => item.position)).toEqual([1, 2, 3])
		expect(node.itemListElement.map((item) => item.name)).toEqual([
			"Blog",
			"OpenJot",
			"Budget from payday",
		])
		expect(node.itemListElement[1]).toEqual({
			"@type": "ListItem",
			position: 2,
			name: "OpenJot",
			item: "https://trajectonomics.com/blog/openjot/",
		})
	})

	test("is frozen, so a caller cannot change what the page states", () => {
		expect(Object.isFrozen(node)).toBe(true)
		expect(Object.isFrozen(node.itemListElement)).toBe(true)
	})

	test("refuses a trail with no step, which no page states", () => {
		expect(() => breadcrumbList([])).toThrow("a trail has at least one step")
	})
})

describe("the FAQPage a page states", () => {
	const node = faqPage([
		{ question: "What happened to MooJot?", answer: "MooJot is now OpenJot." },
		{ question: "Does it cost anything?", answer: "No. There are no ads." },
	])

	test("states one Question per question, in the order the page shows them", () => {
		expect(node["@type"]).toBe("FAQPage")
		expect(node.mainEntity.map((entry) => entry.name)).toEqual([
			"What happened to MooJot?",
			"Does it cost anything?",
		])
	})

	test("gives each Question its answer as an Answer's plain text", () => {
		expect(node.mainEntity[0]).toEqual({
			"@type": "Question",
			name: "What happened to MooJot?",
			acceptedAnswer: { "@type": "Answer", text: "MooJot is now OpenJot." },
		})
	})

	test("escapes a `<` in an answer, so the block cannot close its script element", () => {
		const written = serializeJsonLd(faqPage([{ question: "Q?", answer: "a </script> b" }]))
		expect(written).not.toContain("</script>")
		expect(JSON.parse(written).mainEntity[0].acceptedAnswer.text).toBe("a </script> b")
	})

	test("is frozen, so a caller cannot change what the page states", () => {
		expect(Object.isFrozen(node)).toBe(true)
		expect(Object.isFrozen(node.mainEntity)).toBe(true)
	})
})
