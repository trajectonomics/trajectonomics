import { toHex } from "../../src/index"
import { FIX } from "./fixtures"
import { fixed, fixedHex } from "./helpers"
import { accountOf } from "./log-people"

export const SECRET = fixedHex("invite secret", 32)
export const OTHER_SECRET = fixedHex("another invite secret", 32)
export const SPACE = FIX.spaceId
export const OTHER_SPACE = toHex(fixed("another space id", 16))
export const GENESIS = fixedHex("genesis entry hash", 32)
export const INVITER = accountOf("ana")
export const INVITEE = accountOf("bo")
export const NONCE = fixedHex("invite card nonce", 24)
export const OTHER_NONCE = fixedHex("another invite card nonce", 24)
export const LINK_RELAY = "https://relay.example.org"
