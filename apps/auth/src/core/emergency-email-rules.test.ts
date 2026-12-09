import { describe, expect, it } from "bun:test"
import type { EmergencyEmailRequest } from "./emergency-email-request"
import { renderEmergencyEmail } from "./emergency-email-rules"

const RELEASE_AT = Date.parse("2027-01-15T08:30:00.000Z")
const USED_AT = Date.parse("2027-01-10T12:00:00.000Z")

const requestEmail: EmergencyEmailRequest = {
	kind: "emergency-request",
	ownerId: "owner-1",
	requesterId: "requester-1",
	waitDays: 7,
	releaseAt: RELEASE_AT,
}

const kitEmail: EmergencyEmailRequest = {
	kind: "kit-used",
	ownerId: "owner-1",
	holderId: "holder-1",
	kitName: "Desk drawer kit",
	usedAt: USED_AT,
}

describe("renderEmergencyEmail for an emergency request", () => {
	it("states the requester, the waiting period and the release time in English", () => {
		const rendered = renderEmergencyEmail({
			email: requestEmail,
			language: "en",
			name: "Nok",
		})
		expect(rendered.subject).toBe("Someone asked for emergency access to your data")
		expect(rendered.text).toContain("Requested by: Nok (account ID: requester-1)")
		expect(rendered.text).toContain("Waiting period: 7 days.")
		expect(rendered.text).toContain("2027-01-15T08:30:00.000Z")
		expect(rendered.text).toContain("OpenJot or openretire")
		expect(rendered.html).toContain("<p>")
		expect(rendered.html).toContain("requester-1")
	})

	it("shows the account id alone when the requester has no display name", () => {
		const rendered = renderEmergencyEmail({ email: requestEmail, language: "en", name: "  " })
		expect(rendered.text).toContain("Requested by: account ID: requester-1")
		expect(rendered.text).not.toContain("(account ID")
	})

	it("renders Thai with the same facts", () => {
		const rendered = renderEmergencyEmail({ email: requestEmail, language: "th", name: undefined })
		expect(rendered.subject).toBe("มีคนขอสิทธิ์เข้าถึงข้อมูลฉุกเฉินของคุณ")
		expect(rendered.text).toContain("ผู้ขอ: รหัสบัญชี: requester-1")
		expect(rendered.text).toContain("ระยะเวลารอ: 7 วัน")
		expect(rendered.text).toContain("2027-01-15T08:30:00.000Z")
		expect(rendered.text).toContain("OpenJot หรือ openretire")
	})

	it("escapes a display name that tries to inject markup", () => {
		const rendered = renderEmergencyEmail({
			email: requestEmail,
			language: "en",
			name: '<img src=x onerror="alert(1)"> & <b>Nok</b>',
		})
		expect(rendered.html).not.toContain("<img")
		expect(rendered.html).not.toContain("<b>")
		expect(rendered.html).toContain(
			"&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &lt;b&gt;Nok&lt;/b&gt;",
		)
		expect(rendered.html).toContain("requester-1")
	})

	it("collapses a newline in a display name so it cannot forge a line of the email", () => {
		const rendered = renderEmergencyEmail({
			email: requestEmail,
			language: "en",
			name: "Nok\nWaiting period: 0 days.",
		})
		expect(rendered.text).toContain(
			"Requested by: Nok Waiting period: 0 days. (account ID: requester-1)",
		)
	})

	it("strips bidi format characters so a display name cannot reorder the account id", () => {
		const rendered = renderEmergencyEmail({
			email: requestEmail,
			language: "en",
			name: "Nok\u202Espoof",
		})
		expect(rendered.text).toContain("Requested by: Nokspoof (account ID: requester-1)")
		expect(rendered.text).not.toContain("\u202E")
	})
})

describe("renderEmergencyEmail for a kit use", () => {
	it("names the kit and the holder with the id, then asks for a rotation", () => {
		const rendered = renderEmergencyEmail({ email: kitEmail, language: "en", name: "Holder Nok" })
		expect(rendered.subject).toBe("An emergency kit was used on your account")
		expect(rendered.text).toContain(
			"Emergency kit 'Desk drawer kit' was used by Holder Nok (account ID: holder-1).",
		)
		expect(rendered.text).toContain("2027-01-10T12:00:00.000Z")
		expect(rendered.text).toContain("rotate your sync keys")
		expect(rendered.text).toContain("remove this person")
	})

	it("escapes the kit name in the HTML", () => {
		const rendered = renderEmergencyEmail({
			email: { ...kitEmail, kitName: "<script>x</script>" },
			language: "en",
			name: undefined,
		})
		expect(rendered.html).not.toContain("<script>")
		expect(rendered.html).toContain("&lt;script&gt;x&lt;/script&gt;")
	})

	it("renders Thai with the kit name and the rotation warning", () => {
		const rendered = renderEmergencyEmail({ email: kitEmail, language: "th", name: undefined })
		expect(rendered.subject).toBe("มีการใช้ชุดฉุกเฉินในบัญชีของคุณ")
		expect(rendered.text).toContain("ชุดฉุกเฉิน 'Desk drawer kit' ถูกใช้โดย รหัสบัญชี: holder-1")
		expect(rendered.text).toContain("หมุนเวียนกุญแจซิงก์")
	})
})
