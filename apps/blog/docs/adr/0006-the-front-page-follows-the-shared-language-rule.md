# ADR 0006: The front page follows the shared Language rule

## Status

Accepted, 2026-11-30. Amends [ADR 0003](0003-interface-language-and-post-language-are-separate.md),
whose "No Language detection" bullet no longer holds, and
[ADR 0005](0005-the-blog-follows-the-shared-language-choice-and-ships-the-dark-theme.md), whose
front page read only the cookie and named only `Vary: Cookie`.

## Context

ADR 0005 made the blog's Language menu store `traj_lang` and made `/blog/` follow it. It read the
cookie alone, so a reader who never picked a Language always got English, even when their browser
asked for Thai or they arrived from Thailand. On 2026-11-30 the owner made Thai the Language a
visitor gets when no signal chooses, and moved the one rule into `@trajectonomics/language`
([Site ADR 0042](https://github.com/trajectonomics/trajectonomics/blob/main/apps/site/docs/adr/0042-thai-is-the-default-language.md)).
The Site answers Thai to a visitor with no signal; the blog still answered English, so the two
surfaces disagreed on the same host.

The cookie itself also needed one writer. The Site wrote a host-only cookie on the apex, which
`auth.trajectonomics.com` never receives, so a Language picked on the blog did not reach the auth
pages, and a pick on the auth pages did not reach the blog.

## Decision

- **The front page asks the shared rule.** `/blog/` and `/blog` pass the stored choice,
  `Accept-Language` and `CF-IPCountry` to `chooseLanguage` from `@trajectonomics/language`. When it
  answers the root Language, English, the page serves as before. When it answers another Language,
  the Worker replies 302 to that Language Tree's front page (`/blog/th/`), keeping the query string,
  with `Cache-Control: no-store` and `Vary: Cookie, Accept-Language, CF-IPCountry`. The English 200
  carries the same `Vary`, so no cache hands an English page to a Thai reader.
- **Only the front page decides.** A deep English page is a shared link and never moves:
  `/blog/guides/...` stays the English page, and `/blog/th/` stays reachable whatever the rule says.
  The front page's 200 is the one asset answer the Worker rewrites, and only to add the `Vary`.
- **`?lang=` keeps its shape and writes the shared cookie.** A GET or HEAD under `/blog` carrying
  `lang` answers 302 to the same path without that parameter, keeps every other parameter byte for
  byte, and adds `Cache-Control: no-store`. A code the blog speaks is written through
  `languageChoiceCookies` from the package: on `trajectonomics.com` that is the expiry of the old
  host-only cookie first, then `traj_lang=<code>; Domain=trajectonomics.com; ...` for one year, so
  the Site, the blog and the auth pages read one choice. Any other host gets one host-only cookie.
  An unknown code stores nothing and still answers the clean path.
- **The reader takes the last value it speaks.** A browser sends the older host-only cookie before
  the newer Domain cookie, so `languageFromCookie` scans the header from the end. Auth cannot expire
  the apex host-only cookie; only the apex can, and it writes the expiry first.
- **`DEFAULT_LANGUAGE` becomes `ROOT_LANGUAGE`.** English is the Language built at the blog's base,
  not the Language a request gets when nothing chooses: that answer is the package's
  `DEFAULT_LANGUAGE`, Thai. The blog's `Language` is the package's type.
- **The rule is pure.** `src/lib/language-choice.ts` takes a `Request` and returns a `Response` or
  `undefined`; the Worker hands every other request to the assets unchanged.

## Considered Options

- **Read `Accept-Language` in the blog's build.** Rejected: the build is static and shared by every
  reader, and ADR 0003 already ruled out a router.
- **Redirect every English page a Thai reader opens.** Rejected: a shared deep link must keep its
  address; the front page is the one page whose address names no article.
- **Keep the host-only cookie and have auth read it.** Rejected: a host-only cookie on the apex is
  never sent to `auth.trajectonomics.com`.
- **Expire the host-only cookie from auth.** Rejected: auth cannot clear a cookie it never receives;
  the apex must write the expiry.

## Consequences

- A reader who never picks a Language now lands in the tree their browser or country chooses, and
  Thai is the answer when neither chooses.
- A Language picked on the Site, the blog or the auth pages is one cookie for all three.
- The front page is the only blog page whose answer depends on request headers; its `Vary` says so,
  and its redirect is never stored.
- The English 200 is no longer cacheable as one answer for everyone: a shared cache must keep the
  variants apart, which `Vary` makes it do.
