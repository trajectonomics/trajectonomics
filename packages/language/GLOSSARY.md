# Language

The one Language rule the static sites and the OpenJot app share: which Language answers a request, which Language a build writes at the assets root, which Language a client shows, and the one cookie and query parameter that store a visitor's choice. The Site, the blog, the auth pages, the OpenJot app and its comparison page are its consumers; the rule itself is pure data in, data out.

## Core Concepts

**Language**:
A code the rule speaks, `en` or `th`. Every Language is an entry in `LANGUAGES`.
_Avoid_: Locale, translation, language code

**Default Language**:
The Language a request gets when no Visitor signal chooses: `th`, the owner's decision of 2026-11-30 ([Site ADR 0042](../../apps/site/docs/adr/0042-thai-is-the-default-language.md)). It lives in `DEFAULT_LANGUAGE`, the one place to change it.
_Avoid_: Fallback, primary language, base language

**Root language**:
The Language a site builds at the assets root, `en` on the Site: the canonical home, `llms.txt`, the Not-found page and the blog path. It is a build fact and does not decide what a visitor gets.
_Avoid_: Default, fallback, main language

**Visitor signal**:
The stored Language choice, then the browser's `Accept-Language`, then the request's country. They are read in that order, and the choice always wins.
_Avoid_: Origin, preference, geolocation

**Language choice cookie**:
The one first-party cookie `traj_lang`, written only when a visitor picks a Language in the menu, with a one-year lifetime. On `trajectonomics.com` and its subdomains it names `Domain=trajectonomics.com`, so the Site, the blog and the auth pages read the same choice; the writer also expires the old host-only cookie the apex wrote before the choice moved to the domain. A header with several values answers with the last one the rule speaks, because a browser sends the older host-only cookie first.
_Avoid_: Language cookie, locale cookie, preference cookie

**Language choice parameter**:
The query parameter `lang` a Language menu entry carries. A Worker removes it from the raw query, stores the choice it names, and redirects to the same page; every other parameter keeps its exact bytes, because an OAuth query is signed.
_Avoid_: Language query, locale parameter

**Language choice link**:
A page's address in another Language Tree with `?lang=<code>` appended. It is a plain GET, so the menu works with JavaScript off, and the menu script completes it with the current query and hash.
_Avoid_: Switcher link, language toggle

**Language tag**:
One `Accept-Language` entry, parsed to its primary subtag and its quality. The highest positive quality among supported Languages wins; the first listed tag wins a tie.
_Avoid_: Locale, header entry

**Client preference**:
One entry in a client's ordered `navigator.languages`, read by `chooseFromPreferences` on its primary subtag: `th-TH` and `th_TH` both name `th`. The stored choice wins, else the first preference the rule speaks, else the Default Language. There is no country step: a client knows its Languages, not its country, and a Thai country and the default give the same answer.
_Avoid_: Locale detection, device locale, geo guess

**Rejected Language**:
A Language whose tag carries `q=0`. The country never selects it, and the Default Language falls to the first supported Language that is not rejected.
_Avoid_: Disabled language, opt-out

**Country map**:
The countries that choose a Language: Thailand (`TH`) is Thai, and no other country chooses one. A known country that chooses no Language answers English when the browser names none, so a crawler keeps reading English.
_Avoid_: Geo map, region table
