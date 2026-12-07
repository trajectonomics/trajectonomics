/**
 * A UUIDv7 (RFC 9562): 48 bits of Unix milliseconds, the version nibble 7, the RFC 4122 variant,
 * and the rest random. Ids made later sort after earlier ones, so a row the app makes on this
 * phone is ordered by when it was made (ADR 0023, decision 3).
 */
const MAX_MS = 0xffff_ffff_ffff;

export function uuidV7(
  now: number = Date.now(),
  random: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> = (bytes) =>
    crypto.getRandomValues(bytes),
): string {
  if (!Number.isSafeInteger(now) || now < 0 || now > MAX_MS) {
    throw new RangeError(`a UUIDv7 timestamp must be 0 to ${MAX_MS} milliseconds, got ${now}`);
  }
  const bytes = random(new Uint8Array(16));
  let ms = now;
  for (let i = 5; i >= 0; i--) {
    bytes[i] = ms % 256;
    ms = Math.floor(ms / 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join(
    "-",
  );
}
