import { ApiError } from "../errors.js";

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.length);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

async function digest(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}

export async function verifyBearerToken(
  request: Request,
  expectedToken: string | undefined,
): Promise<boolean> {
  if (!expectedToken || expectedToken.length < 32) {
    throw new ApiError("INTERNAL", "Academy connector token is not configured");
  }
  const authorization = request.headers.get("Authorization");
  const match = authorization && /^Bearer ([-A-Za-z0-9._~+/=]{32,512})$/.exec(authorization);
  if (!match) return false;
  return equalBytes(await digest(match[1]!), await digest(expectedToken));
}

async function encryptionKey(value: string | undefined): Promise<CryptoKey> {
  if (!value || value.length < 32) {
    throw new ApiError("INTERNAL", "Connector encryption key is not configured");
  }
  const raw = await digest(value);
  return crypto.subtle.importKey("raw", asArrayBuffer(raw), "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptConnectorToken(
  token: string,
  keyValue: string | undefined,
): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await encryptionKey(keyValue);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: asArrayBuffer(iv) },
    key,
    new TextEncoder().encode(token),
  );
  return `v1.${bytesToBase64(iv)}.${bytesToBase64(new Uint8Array(ciphertext))}`;
}

export async function decryptConnectorToken(
  value: string,
  keyValue: string | undefined,
): Promise<string> {
  const [version, encodedIv, encodedCiphertext, extra] = value.split(".");
  if (version !== "v1" || !encodedIv || !encodedCiphertext || extra !== undefined) {
    throw new ApiError("INTERNAL", "Stored academy connector credentials are invalid");
  }
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: asArrayBuffer(base64ToBytes(encodedIv)) },
      await encryptionKey(keyValue),
      asArrayBuffer(base64ToBytes(encodedCiphertext)),
    );
    return new TextDecoder().decode(plaintext);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("INTERNAL", "Stored academy connector credentials could not be decrypted");
  }
}

export function normalizeConnectorUrl(value: string, allowLocal = false): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ApiError("VALIDATION_ERROR", "Academy connector URL is invalid");
  }
  const hostname = url.hostname.toLowerCase();
  if (
    allowLocal
    && url.protocol === "http:"
    && (hostname === "localhost" || hostname === "127.0.0.1")
    && url.port === "5173"
    && !url.username
    && !url.password
    && url.pathname === "/"
    && !url.search
    && !url.hash
  ) {
    return url.origin;
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port !== "" && url.port !== "443") ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    !hostname.includes(".") ||
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.includes(":") ||
    (hostname !== "primesolutions.app" && !hostname.endsWith(".primesolutions.app")) ||
    /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)
  ) {
    throw new ApiError("VALIDATION_ERROR", "Academy connector URL must be a public HTTPS origin");
  }
  return url.origin;
}
