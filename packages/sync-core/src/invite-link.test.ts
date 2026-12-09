import { describe, expect, test } from "bun:test"
import { DEFAULT_RELAY, formatInviteLink, parseInviteLink, SyncError } from "./index"

const genesisHash = new Uint8Array(32).fill(3)
const secret = new Uint8Array(32).fill(4)
const spaceId = "0123456789abcdef0123456789abcdef"

describe("invite links (ADR 0010, decision 2)", () => {
	test("a link round-trips its space, genesis hash, inviter and secret", () => {
		const link = formatInviteLink({ spaceId, genesisHash, inviter: "acc-ana", secret })
		expect(parseInviteLink(link)).toEqual({ spaceId, genesisHash, inviter: "acc-ana", secret })
	})

	test("the default relay is left out of a link", () => {
		const link = formatInviteLink({
			spaceId,
			genesisHash,
			inviter: "acc-ana",
			secret,
			relay: DEFAULT_RELAY,
		})
		expect(link).not.toContain("&r=")
	})

	test("another relay is carried in the link and parsed back", () => {
		const relay = "https://relay.example.org"
		const link = formatInviteLink({ spaceId, genesisHash, inviter: "acc-ana", secret, relay })
		expect(parseInviteLink(link).relay).toBe(relay)
	})

	test("a space id that is not 32 lowercase hex characters is refused", () => {
		const format = () =>
			formatInviteLink({
				spaceId: spaceId.toUpperCase(),
				genesisHash,
				inviter: "acc-ana",
				secret,
			})
		expect(format).toThrow(SyncError)
	})
})
