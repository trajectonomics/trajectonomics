// Regression test for the silent sign-out: the browser handed the sign-in back, the token
// exchange succeeded, the Keystore failed to keep the refresh token, and the page showed plain
// signed-out with no error line. finishSignIn erased the "server" error storeSession had set.
// Kotlin has no JVM test setup in CI, so this test reads the source and fails if the guard or
// the seal round trip goes away.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL(
    "../../src-tauri/gen/android/app/src/main/java/app/moojot/android/PlatformAuth.kt",
    import.meta.url,
  ),
  "utf8",
);

/** The text of `fun name(...)` up to its closing brace, found by brace counting. */
function functionBody(name) {
  const start = source.indexOf(`fun ${name}(`);
  assert.ok(start >= 0, `fun ${name} not found`);
  let depth = 0;
  for (let i = source.indexOf("{", source.indexOf(")", start)); i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}" && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`fun ${name} has no closing brace`);
}

test("a session that could not be stored keeps its error, never a silent signed-out", () => {
  const finish = functionBody("finishSignIn");
  assert.match(finish, /if \(stored\) lastError = null/, "the error is cleared even when the store failed");
  assert.doesNotMatch(finish, /^\s*lastError = null\s*$/m, "an unguarded lastError = null came back");
});

test("the stored token is sealed, read back, and retried once with a fresh key", () => {
  const write = functionBody("writeRefreshToken");
  assert.match(write, /sealRefreshToken\(refresh\)/, "writeRefreshToken no longer seals the token");
  assert.match(
    write,
    /sealRefreshToken\(refresh\)[\s\S]*resetKey\(\)[\s\S]*sealRefreshToken\(refresh\)/,
    "the retry is no longer after a key reset",
  );

  const seal = functionBody("sealRefreshToken");
  assert.match(seal, /encrypt\(refresh\)/, "the seal does not encrypt");
  assert.match(seal, /decrypt\(sealed\.second, sealed\.first\)/, "the seal does not decrypt its own ciphertext");
  assert.match(seal, /!= refresh/, "the round trip is never compared to the original token");
});

test("a ciphertext that cannot be read is logged before it is dropped", () => {
  const stored = functionBody("storedRefreshToken");
  assert.match(
    stored,
    /Log\.w\(TAG,[\s\S]*?clearSession\(context, expired = false\)/,
    "dropping an unreadable ciphertext is silent again",
  );
});

test("the key is read with getKey, so a passing Keystore fault is not a missing key", () => {
  // From Android 12, getEntry answers null for any KeyStore failure (SyncKeystore.kt, #1511):
  // secretKey then made a fresh key over the stored token, and the read dropped the session.
  assert.doesNotMatch(source, /getEntry\(/, "the key is read with getEntry again");
  const existing = functionBody("existingKey");
  assert.match(existing, /getKey\(KEY_ALIAS, null\)/, "existingKey no longer reads with getKey");
  assert.doesNotMatch(existing, /generateKey|secretKey\(\)/, "existingKey makes a key again");
});

test("reading a stored token never makes a key, and a Keystore fault keeps the session", () => {
  const decrypt = functionBody("decrypt");
  assert.match(decrypt, /existingKey\(\)/, "decrypt no longer opens with the existing key");
  assert.doesNotMatch(decrypt, /secretKey\(\)/, "decrypt makes a key again");
  assert.match(
    decrypt,
    /AEADBadTagException/,
    "a ciphertext sealed with another key is no longer a permanent unreadable",
  );
  assert.match(decrypt, /KeyPermanentlyInvalidatedException/, "an invalidated key is no longer kept forever");
  assert.match(decrypt, /IllegalArgumentException/, "malformed base64 is no longer kept as a fault");
  assert.match(decrypt, /GCM_IV_BYTES/, "an IV of the wrong length is no longer kept as a fault");
  assert.ok(
    decrypt.indexOf("existingKey()") < decrypt.indexOf("Cipher.getInstance"),
    "existingKey is no longer read outside the cipher try, so its fault cannot be dropped as unreadable",
  );
  assert.match(functionBody("secretKey"), /existingKey\(\)\?\.let/, "secretKey no longer reuses the existing key");

  const stored = functionBody("storedRefreshToken");
  assert.match(
    stored,
    /catch \(t: Throwable\)[\s\S]*?return null[\s\S]*?clearSession\(context, expired = false\)/,
    "a Keystore fault no longer answers without the session kept",
  );
  assert.equal(
    stored.match(/clearSession\(/g)?.length,
    1,
    "dropping the session is no longer only the unreadable-ciphertext path",
  );

  const seal = functionBody("sealRefreshToken");
  assert.match(seal, /catch \(_: Throwable\)/, "a faulted round trip is no longer a failed seal to retry");
});

test("the ciphertext and the IV are stored under their own keys, not swapped", () => {
  // encrypt returns (iv, ciphertext). The swap shipped in the first Account commit made every
  // stored token undecryptable, so each sign-in finished and then looked signed out.
  const write = functionBody("writeRefreshToken");
  assert.match(write, /KEY_REFRESH_CIPHER, sealed\.second/, "the ciphertext is not stored as the cipher");
  assert.match(write, /KEY_REFRESH_IV, sealed\.first/, "the iv is not stored as the iv");
});
