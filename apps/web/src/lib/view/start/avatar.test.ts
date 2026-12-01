import { describe, expect, test } from "bun:test"
import { coupleBody } from "../../edit/setup-couple-fixtures.test-support"
import { avatarLook, avatarSize, fallbackName } from "./avatar"
import type { SetupPerson } from "./you"

const PEOPLE = coupleBody().people
const HOLDER = PEOPLE[0]!
const CHILD = PEOPLE[1]!
const PARTNER: SetupPerson = {
	id: "partner",
	name: "",
	role: "partner",
	born: "2002-03",
	lifeExpectancy: 85,
	gender: "man",
	work: "tech",
}
const NEUTRAL: SetupPerson = {
	id: "me",
	name: "",
	role: "holder",
	born: "2003-06",
	lifeExpectancy: 90,
}
const PARENT: SetupPerson = {
	id: "dep-2",
	name: "",
	role: "dependent",
	relation: "parent",
	born: "1973-06",
	lifeExpectancy: 85,
}
const OTHER: SetupPerson = {
	id: "dep-3",
	name: "",
	role: "dependent",
	relation: "other",
	born: "1973-06",
	lifeExpectancy: 85,
}

describe("the layers a person is drawn from", () => {
	test("an adult is a body with the job's outfit", () => {
		expect(avatarLook(HOLDER)).toEqual({ body: "woman", outfit: "teacher" })
		expect(avatarLook(PARTNER)).toEqual({ body: "man", outfit: "tech" })
	})

	test("an adult who has not said a gender or a job is the neutral body alone", () => {
		expect(avatarLook(NEUTRAL)).toEqual({ body: "neutral" })
	})

	test("a child and a parent are one whole figure, and someone else a neutral adult", () => {
		expect(avatarLook(CHILD)).toEqual({ figure: "child" })
		expect(avatarLook(PARENT)).toEqual({ figure: "elder" })
		expect(avatarLook(OTHER)).toEqual({ body: "neutral" })
	})

	test("sizes adults full height, a parent shorter and a child much shorter", () => {
		expect(avatarSize(HOLDER)).toBe("adult")
		expect(avatarSize(PARENT)).toBe("elder")
		expect(avatarSize(OTHER)).toBe("other")
		expect(avatarSize(CHILD)).toBe("child")
	})
})

describe("the name a picture falls back to", () => {
	test("names the role, or the relation, when the person typed none", () => {
		expect(fallbackName(HOLDER)).toBe("You")
		expect(fallbackName(PARTNER)).toBe("Your partner")
		expect(fallbackName(CHILD)).toBe("Your child")
		expect(fallbackName(PARENT)).toBe("Your parent")
		expect(fallbackName(OTHER)).toBe("Someone you look after")
	})
})
