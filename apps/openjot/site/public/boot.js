// Runs before first paint so the page never flashes the wrong language.
// Order: ?lang= in the URL, then the shared traj_lang cookie (the last valid
// value, as packages/language reads it), then the old moojot_site_lang
// localStorage choice, then the browser's preferred languages, then Thai.
// This file cannot import TypeScript: tooling/guards/openjot-language.test.ts
// runs it against the package, so the rule, the cookie and the default cannot
// drift apart.
(function () {
  var root = document.documentElement;
  var SUPPORTED = ["en", "th"];
  var DEFAULT = "th";
  var COOKIE = "traj_lang";

  function languageOf(value) {
    var language = String(value === null || value === undefined ? "" : value).trim().toLowerCase();
    for (var i = 0; i < SUPPORTED.length; i++) {
      if (SUPPORTED[i] === language) return language;
    }
    return null;
  }

  function primaryOf(preference) {
    return String(preference).trim().toLowerCase().split(/[-_]/)[0] || "";
  }

  function fromPreferences(preferences) {
    for (var i = 0; i < preferences.length; i++) {
      var primary = primaryOf(preferences[i]);
      for (var j = 0; j < SUPPORTED.length; j++) {
        if (SUPPORTED[j] === primary) return primary;
      }
    }
    return null;
  }

  function fromCookie() {
    try {
      var parts = String(document.cookie || "").split(";");
      var found = null;
      for (var i = 0; i < parts.length; i++) {
        var part = parts[i];
        var equals = part.indexOf("=");
        var name = (equals === -1 ? part : part.slice(0, equals)).trim();
        if (name !== COOKIE) continue;
        var value = languageOf(equals === -1 ? "" : part.slice(equals + 1));
        if (value !== null) found = value;
      }
      return found;
    } catch (e) {
      return null;
    }
  }

  var lang = null;
  try {
    var query = new URLSearchParams(location.search).get("lang");
    if (query !== null) lang = languageOf(query);
  } catch (e) {}
  if (lang === null) lang = fromCookie();
  if (lang === null) {
    try {
      lang = languageOf(localStorage.getItem("moojot_site_lang"));
    } catch (e) {}
  }
  if (lang === null) {
    var preferences =
      navigator.languages && navigator.languages.length
        ? navigator.languages
        : [navigator.language || ""];
    lang = fromPreferences(preferences);
  }
  if (lang === null) lang = DEFAULT;

  root.lang = lang;
  root.setAttribute("data-lang", lang);

  // Instagram, Facebook, LINE and TikTok open links in a webview where APK
  // downloads often fail. Flag it so the page can say how to leave.
  if (/Instagram|FBAN|FBAV|FB_IAB|Line\/|musical_ly|BytedanceWebview/i.test(navigator.userAgent)) {
    root.setAttribute("data-inapp", "");
  }
  if (!/Android/i.test(navigator.userAgent) && /iPhone|iPad|iPod/i.test(navigator.userAgent)) {
    root.setAttribute("data-ios", "");
  }
})();
