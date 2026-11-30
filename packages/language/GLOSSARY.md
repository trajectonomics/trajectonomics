# Language

The one Language rule the static sites share: which Language answers a request, and which Language a build writes at the assets root. The Site is its first consumer; the rule itself is pure data in, data out.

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

**Language tag**:
One `Accept-Language` entry, parsed to its primary subtag and its quality. The highest positive quality among supported Languages wins; the first listed tag wins a tie.
_Avoid_: Locale, header entry

**Rejected Language**:
A Language whose tag carries `q=0`. The country never selects it, and the Default Language falls to the first supported Language that is not rejected.
_Avoid_: Disabled language, opt-out

**Country map**:
The countries that choose a Language: Thailand (`TH`) is Thai, and no other country chooses one. A known country that chooses no Language answers English when the browser names none, so a crawler keeps reading English.
_Avoid_: Geo map, region table
