/**
 * The hero's live window's words (ADR 0035), in Thai: the window's title bar, the zoom controls, the
 * facade's start label and the iframe's title. They live here rather than in `th-sections.ts` so that
 * file stays under the one-file line limit.
 */
export const THAI_LIVE_DEMO = Object.freeze({
	liveDemoTitle: "พรีวิวแอปเดสก์ท็อป Trajectonomics",
	liveDemoZoom: "ซูม",
	liveDemoZoomOut: "ซูมออก",
	liveDemoZoomIn: "ซูมเข้า",
	liveDemoZoomReset: "รีเซ็ตการซูม",
	liveDemoStart: "ลองใช้แอปจริง",
	liveDemoOpen: "เปิดเต็มหน้า",
	liveDemoFrameTitle: "เดโมแอปเดสก์ท็อป Trajectonomics",
})
