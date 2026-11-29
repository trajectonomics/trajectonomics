import { describe, expect, test } from "bun:test"
import { wealthGroups } from "./wealth-groups"
import type { WealthColumn, WealthPart } from "./wealth-points"

function column(
	date: string,
	kind: WealthColumn["kind"],
	parts: readonly [string, string, number][],
	net: string | null = "100.00",
): WealthColumn {
	return {
		date,
		kind,
		net,
		parts: parts.map(
			([key, label, value]): WealthPart => ({
				key,
				label,
				amount: String(value),
				value,
				debt: value < 0,
			}),
		),
	}
}

describe("wealthGroups", () => {
	test("a debt paid down to zero still stacks with the debts, never as an asset", () => {
		const paid: WealthColumn = {
			date: "2026-10-31",
			kind: "history",
			net: "100",
			parts: [
				{ key: "bank", label: "Bank", amount: "100", value: 100, debt: false },
				{ key: "card", label: "Card", amount: "0.00", value: 0, debt: true },
			],
		}
		const bands = wealthGroups([paid])
		expect(bands.find((band) => band.tone === "debt")).toBeDefined()
		expect(bands.some((band) => band.tone !== "debt" && band.label === "Card")).toBe(false)
	})

	test("ranks the last history column's three biggest assets and folds the rest together", () => {
		const groups = wealthGroups([
			column("2025-09-30", "history", [
				["small", "Small", 10],
				["big", "Big", 300],
				["mid", "Mid", 200],
				["last", "Last", 100],
				["debt", "Loan", -50],
			]),
			column("2025-10-31", "history", [
				["small", "Small", 11],
				["big", "Big", 400],
				["mid", "Mid", 210],
				["last", "Last", 100],
				["debt", "Loan", -60],
			]),
		])
		expect(groups.map((group) => group.label)).toEqual([
			"Big",
			"Mid",
			"Last",
			"Other assets",
			"Debts",
		])
		expect(groups.map((group) => group.tone)).toEqual(["one", "two", "three", "other", "debt"])
		expect(groups[0]?.values).toEqual([300, 400])
		expect(groups[3]?.values).toEqual([10, 11])
		expect(groups[4]?.values).toEqual([-50, -60])
	})

	test("breaks equal values by the account's name", () => {
		const groups = wealthGroups([
			column("2026-10-31", "history", [
				["z", "Zulu", 100],
				["a", "Alpha", 100],
			]),
		])
		expect(groups.map((group) => group.label)).toEqual(["Alpha", "Zulu"])
	})

	test("a plan-only account never takes a named band when history exists", () => {
		const groups = wealthGroups([
			column("2026-10-31", "history", [
				["a", "A", 100],
				["b", "B", 90],
				["c", "C", 80],
			]),
			column("2030-10-31", "plan", [
				["a", "A", 120],
				["b", "B", 95],
				["c", "C", 85],
				["new", "New home", 1000],
				["loan", "New loan", -700],
			]),
		])
		expect(groups.map((group) => group.label)).toEqual(["A", "B", "C", "Other assets", "Debts"])
		expect(groups.at(-1)?.values).toEqual([0, -700])
	})

	test("ranks plan accounts when there is no history, and keeps at most five bands", () => {
		const groups = wealthGroups([
			column("2027-10-31", "plan", [
				["a", "A", 100],
				["b", "B", 90],
				["c", "C", 80],
				["d", "D", 70],
				["loan", "Loan", -20],
			]),
		])
		expect(groups.map((group) => group.label)).toEqual(["A", "B", "C", "Other assets", "Debts"])
	})

	test("a column with no rows is a gap in every band", () => {
		const groups = wealthGroups([
			column("2026-10-31", "history", [["a", "A", 100]]),
			column("2026-11-30", "history", [], null),
		])
		expect(groups.every((group) => group.values[1] === null)).toBe(true)
	})
})
