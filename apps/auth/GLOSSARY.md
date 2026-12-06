# Glossary

The auth pages' words for the Language rule. Code, tests, commit messages and ADRs use them
exactly. The platform words (Person, Grant, Resource, Consent) are ADR 0001–0003's.

## Language

A code the pages speak, `en` or `th`, from `@trajectonomics/language`. Every Language is an entry in
`LANGUAGES`.
_Avoid_: Locale, translation, language code

## Root Language

The Language built at the root tree, English: `/`, `/sign-in/`, `/account/` and the rest of the
unprefixed pages. It is a build fact (`ROOT_LANGUAGE`), not the Language a request gets when nothing
chooses.
_Avoid_: Default language, fallback language

## Default Language

The Language the shared rule answers when no Visitor signal chooses: Thai. It lives in
`@trajectonomics/language`'s `DEFAULT_LANGUAGE`, never in this app.
_Avoid_: Root language, fallback

## Language Tree

Every page in one Language: English at `/`, Thai under `/th/`. Both trees have every page, and the
Language menu links between them.
_Avoid_: Locale tree, language folder

## Language Choice Cookie

The one first-party cookie `traj_lang`, written only when a person picks a Language in the
**Language Menu**, with a one-year lifetime. On `platform.trajectonomics.com` it names
`Domain=trajectonomics.com`, so the Site, the blog and the auth pages read the same choice; the
writer expires the old host-only cookie first. A header with several values answers with the last
one the rule speaks.
_Avoid_: Language cookie, locale cookie, preference cookie

## Language Choice Parameter

The query parameter `lang` a **Language Menu** entry carries. The Worker stores the choice it names
and answers 302 to the same page with every other parameter kept byte for byte, because an OAuth
query is signed and a device code must survive.
_Avoid_: Language query, locale parameter

## Language Menu

The header's links to the same page in every Language Tree, each named in its own Language, each
carrying `?lang=<code>`. Its inline script completes the link with the current query and hash,
joined with `&`, so a signed OAuth query or `user_code` survives a switch.
_Avoid_: Switcher, language toggle

## Language Redirect

The 302 an English page the apps emit (`/`, `/sign-in/`, `/welcome/`, `/device/`, `/consent/`,
`/account/`) answers when the chosen Language is Thai. It keeps the raw query, carries `no-store`
and `Vary: Cookie, Accept-Language, CF-IPCountry`, and never happens on `/privacy/`, `/terms/` or a
page already under `/th/`.
_Avoid_: Language detection, auto redirect

## Account Audience

The RFC 8707 resource `https://platform.trajectonomics.com/account` (ADR 0007). A token issued for
it carries `openid`, `profile` and `offline_access` only, so its holder can read a name and a
picture from `/userinfo` but never an email.
_Avoid_: Account scope, profile audience

## Sign-in Method

One way into the platform that the sign-in page can offer: `line-th`, `google`, `github` or
`passkey`. `src/core/sign-in-options.ts` decides which methods are in the main column, which the
"More ways to sign in" control reveals and which are shown disabled with a "Coming soon" badge, from
the OAuth `client_id`, the visitor's country and whether the LINE channel is configured. Only the
first main method is the page's primary action.
_Avoid_: Login provider, auth option

## Live Sign-in

One refresh-token family that can still refresh: the chain of `oauthRefreshToken` rows one
authorization code starts, which share its `authorizationCodeId`, while its head is not revoked, has
not expired, and the user's consent for the client is inside the grant's ninety days (ADR 0008).
OpenJot calls each one a phone. `GET /api/auth/account/sign-ins` counts them for the token's `sub`
and `azp`.
_Avoid_: Device, session, grant family (that is all of one client's chains together, ADR 0002)

## Your data

The account page's sections, in the owner's order (ADR 0008): profile and sign-in methods,
connected apps, consent history, slip donations, feedback sent, AI-usage contributions, Sync,
download everything and delete account. Download everything is an allowlisted JSON export built by
`src/core/account-export.ts`.
_Avoid_: Privacy dashboard, data page
