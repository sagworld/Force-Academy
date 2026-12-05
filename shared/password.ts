const ITERATIONS = 100_000;
const SALT_LENGTH = 16;
const HASH_LENGTH = 32;
const encoder = new TextEncoder();
const temporaryPasswordAlphabet = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array | null {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    return null;
  }

  try {
    const binary = atob(value);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return toBase64(bytes) === value ? bytes : null;
  } catch {
    return null;
  }
}

async function derivePasswordHash(
  password: string,
  pepper: string,
  salt: Uint8Array,
): Promise<Uint8Array> {
  if (!pepper) throw new Error("Password pepper must not be empty");

  const pepperKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(pepper),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const pepperedPassword = await crypto.subtle.sign("HMAC", pepperKey, encoder.encode(password));
  const passwordKey = await crypto.subtle.importKey("raw", pepperedPassword, "PBKDF2", false, [
    "deriveBits",
  ]);
  const saltBuffer = new ArrayBuffer(salt.length);
  new Uint8Array(saltBuffer).set(salt);
  const derived = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: saltBuffer, iterations: ITERATIONS },
    passwordKey,
    HASH_LENGTH * 8,
  );

  return new Uint8Array(derived);
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;

  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
}

export async function hashPassword(password: string, pepper: string): Promise<string> {
  if (!pepper) throw new Error("Password pepper must not be empty");

  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const hash = await derivePasswordHash(password, pepper, salt);
  return `pbkdf2$${ITERATIONS}$${toBase64(salt)}$${toBase64(hash)}`;
}

export async function verifyPassword(
  password: string,
  stored: string,
  pepper: string,
): Promise<boolean> {
  if (!pepper) throw new Error("Password pepper must not be empty");
  if (typeof stored !== "string") return false;

  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2" || parts[1] !== String(ITERATIONS)) {
    return false;
  }

  const salt = fromBase64(parts[2]);
  const expectedHash = fromBase64(parts[3]);
  if (!salt || salt.length !== SALT_LENGTH || !expectedHash || expectedHash.length !== HASH_LENGTH) {
    return false;
  }

  const actualHash = await derivePasswordHash(password, pepper, salt);
  return constantTimeEqual(actualHash, expectedHash);
}

export function generateTemporaryPassword(length = 12): string {
  if (!Number.isSafeInteger(length) || length < 1 || length > 128) {
    throw new Error("Temporary password length must be between 1 and 128");
  }

  const result: string[] = [];
  const limit = Math.floor(256 / temporaryPasswordAlphabet.length) * temporaryPasswordAlphabet.length;
  while (result.length < length) {
    const bytes = crypto.getRandomValues(new Uint8Array(Math.max(16, length - result.length)));
    for (const byte of bytes) {
      if (byte >= limit) continue;
      result.push(temporaryPasswordAlphabet[byte % temporaryPasswordAlphabet.length]);
      if (result.length === length) break;
    }
  }
  return result.join("");
}
