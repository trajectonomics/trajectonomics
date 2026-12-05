// The fields a stored claim alone keeps on step Tax: each is drawn with the line that says why, and its select offers
// the stored count.
import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { render } from "svelte/server"
import { setTestUrl } from "../../../scripts/svelte/app-stub"
import { snapshotLoader } from "../../client/browser"
import { editSession } from "../../client/edit.svelte.js"
import { replaceSnapshot } from "../../client/snapshot.svelte.js"
import { startTax } from "../../client/start-tax.svelte.js"
import { setClaim } from "../../client/start-tax-actions"
import type { Snapshot, TaxProfile } from "../../lib/contract"
import { coupleBody } from "../../lib/edit/setup-couple-fixtures.test-support"
import { COUPLE_TAX_PROFILE, taxSnapshot } from "../../lib/view/start/tax-fixtures.test-support"
import { TAX_WORDS } from "../../lib/view/start/tax-words"
import { LOADING } from "../../lib/view/state"
import StartTaxPage from "../pages/StartTaxPage.svelte"

type Claims = Partial<NonNullable<TaxProfile["returns"]>[string]>

/** A separate-filing couple whose holder stores these claims, filed as fees, with or without the child. */
function storedOnly(claims: Claims, childless = true): Snapshot {
	const me = { children: 0, childrenAtHigherRate: 0, ...claims }
	const base = coupleBody({ tax: null })
	const people = childless ? base.people.filter((one) => one.id !== "dep-1") : base.people
	return taxSnapshot(
		{
			...base,
			people,
			costs: [],
			tax: {
				filing: "separate",
				labels: [
					{ flow: "in-1", label: "income.section40_2" },
					{ flow: "in-4", label: "income.section40_2" },
				],
				returns: [],
			},
		},
		{ tax: { ...COUPLE_TAX_PROFILE, socialSecurity: 0, ...me, returns: { me } } },
	)
}

/** A separate-filing couple whose partner stores these claims, with no parent or child in the household. */
function partnerOnly(claims: Claims): Snapshot {
	const base = coupleBody({ tax: null })
	const people = base.people.filter((one) => one.id !== "dep-1")
	return taxSnapshot(
		{
			...base,
			people,
			costs: [],
			tax: {
				filing: "separate",
				labels: [
					{ flow: "in-1", label: "income.section40_2" },
					{ flow: "in-4", label: "income.section40_2" },
				],
				returns: [],
			},
		},
		{
			tax: {
				...COUPLE_TAX_PROFILE,
				socialSecurity: 0,
				returns: {
					me: { children: 0, childrenAtHigherRate: 0 },
					partner: { children: 0, childrenAtHigherRate: 0, ...claims },
				},
			},
		},
	)
}

/** The page of one Snapshot. */
function pageOf(snapshot: Snapshot): string {
	replaceSnapshot(snapshot)
	return render(StartTaxPage).body
}

/** The values one select offers. */
function offered(body: string, id: string): readonly string[] {
	const select =
		new RegExp(`<select[^>]*id="${id}"[^>]*>([\\s\\S]*?)</select>`).exec(body)?.[1] ?? ""
	return [...select.matchAll(/<option value="(\d+)"/g)].map((found) => found[1] ?? "")
}

beforeEach(() => {
	editSession.token = "token"
	editSession.clear()
	startTax.reset()
	setTestUrl("http://127.0.0.1/start/tax/")
})

afterAll(() => {
	setTestUrl("http://127.0.0.1/")
	editSession.token = null
	startTax.reset()
	snapshotLoader.replace(LOADING)
})

describe("a field only a stored claim keeps drawn", () => {
	test("draws parents with its line, and offers a stored count above the limit after 0 is chosen", () => {
		const snapshot = storedOnly({ children: 0, childrenAtHigherRate: 0, parents: 3 })
		const body = pageOf(snapshot)
		expect(body).toContain("Parents Ploy claims")
		expect(body).toContain(TAX_WORDS.taxNoParentStored)
		setClaim(startTax, snapshot, "me", "parents", "0")
		expect(offered(render(StartTaxPage).body, "tax-parents-me")).toEqual(["0", "1", "2", "3"])
	})

	test("offers the stored child count after 0 is chosen", () => {
		const snapshot = storedOnly({ children: 2, childrenAtHigherRate: 2 })
		expect(pageOf(snapshot)).toContain(TAX_WORDS.taxNoChildStored)
		setClaim(startTax, snapshot, "me", "children", "0")
		expect(offered(render(StartTaxPage).body, "tax-children-me")).toEqual(["0", "1", "2"])
	})

	test("says a stored child count is above the one child left, and never that no child is", () => {
		const body = pageOf(storedOnly({ children: 2, childrenAtHigherRate: 2 }, false))
		expect(body).toContain(TAX_WORDS.taxFewerChildrenStored)
		expect(body).not.toContain(TAX_WORDS.taxNoChildStored)
	})

	test("draws social security with its line on an income that doesn't pay it", () => {
		const body = pageOf(storedOnly({ socialSecurity: 10500 }))
		expect(body).toContain('id="tax-ss-me"')
		expect(body).toContain(TAX_WORDS.taxNoSocialStored)
	})

	test("draws parents' health insurance with its line and no parent in the household", () => {
		const body = pageOf(storedOnly({ parentHealthInsurance: 15000 }))
		expect(body).toContain('id="tax-extra-me-parent-health"')
		expect(body).toContain(TAX_WORDS.taxNoParentHealthStored)
	})

	test("draws a partner's stored disclosure on the partner's own card, with its line", () => {
		const body = pageOf(partnerOnly({ parentHealthInsurance: 15000 }))
		expect(body).toContain('id="tax-extra-partner-parent-health"')
		expect(body).toContain("Ton's tax profile claims these. Clear one unless Ton still pays it.")
		expect(body).toContain(TAX_WORDS.taxNoParentHealthStored)
		expect(body).not.toContain('id="tax-extra-me-parent-health"')
	})

	test("draws none of them, and none of their lines, with nothing stored", () => {
		const body = pageOf(storedOnly({ children: 0, childrenAtHigherRate: 0 }))
		for (const id of ["tax-ss-me", "tax-parents-me", "tax-extra-me-parent-health"]) {
			expect(body).not.toContain(`id="${id}"`)
		}
		for (const line of [TAX_WORDS.taxNoParentStored, TAX_WORDS.taxNoSocialStored]) {
			expect(body).not.toContain(line)
		}
	})
})
