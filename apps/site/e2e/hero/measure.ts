import type { Page } from "@playwright/test"
import type { TextBox } from "./boxes"

/** What one element measured: its contrast against the ground, and what it must clear. */
export interface Contrast {
	readonly label: string
	readonly ratio: number
	readonly background: number
	readonly required: number
}

/**
 * The contrast of every box's text against the 95th-percentile relative luminance of the pixels under
 * it, read by the page's own canvas from one screenshot of the viewport.
 */
export async function measure(
	page: Page,
	boxes: readonly TextBox[],
	png: Buffer,
): Promise<readonly Contrast[]> {
	return page.evaluate(
		async ({ boxes, base64 }) => {
			const linear = (channel: number): number =>
				channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
			const textLuminance = (color: string): number => {
				const channels = (/rgba?\(([^)]+)\)/.exec(color)?.[1] ?? "0 0 0")
					.split(/[\s,/]+/)
					.filter(Boolean)
					.map(Number)
				// The ratio treats the text colour as opaque; a translucent one would be scored too high.
				if ((channels[3] ?? 1) < 1) throw new Error(`hero text colour ${color} is translucent`)
				return (
					0.2126 * linear((channels[0] ?? 0) / 255) +
					0.7152 * linear((channels[1] ?? 0) / 255) +
					0.0722 * linear((channels[2] ?? 0) / 255)
				)
			}
			const percentile = (values: number[]): number => {
				values.sort((left, right) => left - right)
				return values[Math.floor(values.length * 0.95)] ?? 0
			}
			const image = new Image()
			image.src = `data:image/png;base64,${base64}`
			await image.decode()
			const canvas = document.createElement("canvas")
			canvas.width = image.width
			canvas.height = image.height
			const context = canvas.getContext("2d")
			if (context === null) throw new Error("the page has no 2d context")
			context.drawImage(image, 0, 0)
			const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height)
			const scaleX = width / window.innerWidth
			const scaleY = height / window.innerHeight
			const backgroundOf = (entry: TextBox): number => {
				const left = Math.max(0, Math.floor(entry.box.x * scaleX))
				const right = Math.min(width, Math.ceil((entry.box.x + entry.box.width) * scaleX))
				const top = Math.max(0, Math.floor(entry.box.y * scaleY))
				const bottom = Math.min(height, Math.ceil((entry.box.y + entry.box.height) * scaleY))
				const values: number[] = []
				for (let y = top; y < bottom; y += 1) {
					for (let x = left; x < right; x += 1) {
						const index = (y * width + x) * 4
						const red = linear((data[index] ?? 0) / 255)
						const green = linear((data[index + 1] ?? 0) / 255)
						const blue = linear((data[index + 2] ?? 0) / 255)
						values.push(0.2126 * red + 0.7152 * green + 0.0722 * blue)
					}
				}
				return percentile(values)
			}
			return boxes.map((entry) => {
				const background = backgroundOf(entry)
				const large = entry.fontSize >= 24 || (entry.fontSize >= 18.66 && entry.fontWeight >= 700)
				const text = textLuminance(entry.color)
				return {
					label: entry.label,
					ratio: (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05),
					background,
					required: large ? 3 : 4.5,
				}
			})
		},
		{ boxes, base64: png.toString("base64") },
	)
}
