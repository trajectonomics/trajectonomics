import { addDays } from "../core/rules"

/** The window the page-view headline sums: the latest day and the 29 before it. */
export const VIEWS_WINDOW_DAYS = 30

/** The daily chart's own coordinate space; the component stretches it to its width and height. */
export const VIEWS_CHART_WIDTH = 100
export const VIEWS_CHART_HEIGHT = 30

/** One day's page views, as the product read serves it. */
export type ViewDay = { day: string; value: number }

/** The headline's window, total and whether the whole window exists yet. */
export type ViewsSummary = {
	window: ViewDay[]
	total: number
	latest: ViewDay
	complete: boolean
}

/** The last 30 UTC days ending on the latest day, or null before the first day is measured. */
export function viewsSummary(daily: readonly ViewDay[]): ViewsSummary | null {
	const sorted = [...daily].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))
	const latest = sorted.at(-1)
	if (latest === undefined) return null
	const start = addDays(latest.day, -(VIEWS_WINDOW_DAYS - 1))
	const window = sorted.filter((row) => row.day >= start && row.day <= latest.day)
	const total = window.reduce((sum, row) => sum + row.value, 0)
	return { window, total, latest, complete: window.length >= VIEWS_WINDOW_DAYS }
}

const LONG = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	year: "numeric",
	timeZone: "UTC",
})

const SHORT = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "short",
	timeZone: "UTC",
})

const COUNT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 })

/** A day written out: `17 Nov 2026`. */
export function viewDate(day: string): string {
	return LONG.format(new Date(`${day}T00:00:00.000Z`))
}

/** A day on the chart's axis: `17 Nov`. */
export function viewShortDate(day: string): string {
	return SHORT.format(new Date(`${day}T00:00:00.000Z`))
}

/** The tile's label: the full window, or the first day when the series is younger than 30 days. */
export function viewsLabel(summary: ViewsSummary): string {
	if (summary.complete) return "Website page views, last 30 days"
	return `Website page views since ${viewDate(summary.window[0]?.day ?? summary.latest.day)}`
}

/** The secondary figure: `<n> so far on <latest day>`, since that day was still running when read. */
export function viewsLatestLabel(summary: ViewsSummary): string {
	return `${COUNT.format(summary.latest.value)} so far on ${viewDate(summary.latest.day)}`
}

/** One bar in the daily chart, in the SVG's own coordinates. */
export type ViewBar = {
	day: string
	value: number
	x: number
	y: number
	width: number
	height: number
	zero: boolean
}

/** The bars and the highest one, which the chart labels. */
export type ViewsChart = {
	bars: ViewBar[]
	peak: { index: number; day: string; value: number } | null
}

/** The shortest a zero day is drawn: a baseline stub that still says the day exists. */
const STUB = 0.8

function round(value: number): number {
	return Math.round(value * 100) / 100
}

/**
 * One bar per day across the chart's width. A zero day keeps a baseline stub, a measured day keeps
 * at least a hairline, and the peak is the first highest bar, or null when every day is zero.
 */
export function viewsChart(days: readonly ViewDay[], width = 100, height = 30): ViewsChart {
	if (days.length === 0) return { bars: [], peak: null }
	const slot = width / days.length
	const barWidth = slot * 0.72
	const max = Math.max(...days.map((row) => row.value))
	const bars = days.map((row, index) => {
		const barHeight =
			row.value === 0 ? STUB : max === 0 ? STUB : Math.max(1, (row.value / max) * height)
		return {
			day: row.day,
			value: row.value,
			x: round(index * slot + (slot - barWidth) / 2),
			y: round(height - barHeight),
			width: round(barWidth),
			height: round(barHeight),
			zero: row.value === 0,
		}
	})
	const peakIndex = max === 0 ? -1 : days.findIndex((row) => row.value === max)
	const peakDay = peakIndex === -1 ? undefined : days[peakIndex]
	return {
		bars,
		peak:
			peakDay === undefined ? null : { index: peakIndex, day: peakDay.day, value: peakDay.value },
	}
}

/** The chart in words, for a screen reader, which cannot reach the bars inside the image. */
export function viewsChartLabel(summary: ViewsSummary, peak: ViewsChart["peak"]): string {
	const first = summary.window[0]?.day ?? summary.latest.day
	const range = `Website page views per day, ${viewDate(first)} to ${viewDate(summary.latest.day)}`
	const highest =
		peak === null ? "" : ` Most: ${COUNT.format(peak.value)} on ${viewDate(peak.day)}.`
	return `${range}.${highest} ${viewsLatestLabel(summary)}.`
}

/** One bar's title, for the SVG tooltip. */
export function viewBarTitle(bar: ViewBar): string {
	return `${viewDate(bar.day)}: ${COUNT.format(bar.value)} views`
}
