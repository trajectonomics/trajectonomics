/**
 * The hero's live window's words (ADR 0035), in Thai: the window's title bar, the zoom controls, the
 * facade's start label and the iframe's title. They live here rather than in `th-sections.ts` so that
 * file stays under the one-file line limit.
 */
export const THAI_LIVE_DEMO = Object.freeze({
	liveDemoTitle: "OpenRetire · ข้อมูลตัวอย่าง",
	liveDemoZoom: "ซูม",
	liveDemoZoomOut: "ซูมออก",
	liveDemoZoomIn: "ซูมเข้า",
	liveDemoZoomReset: "ขนาดปกติ",
	liveDemoStart: "ลองใช้แอป",
	liveDemoLoading: "กำลังโหลด…",
	liveDemoOpen: "เปิดเต็มจอ",
	liveDemoFrameTitle: "OpenRetire ด้วยข้อมูลตัวอย่าง",
})
