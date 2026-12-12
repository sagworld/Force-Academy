import { z } from "zod";
import { ApiError } from "../errors.js";

const codePrefix = "ACD1.";
const codePayloadSchema = z.object({
  version: z.literal(1),
  baseUrl: z.string().trim().min(1).max(500),
  invitationToken: z.string().regex(/^[A-Fa-f0-9]{64}$/),
}).strict();

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new ApiError("VALIDATION_ERROR", "Academy code is invalid");
  }
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export function createAcademyEnrollmentCode(baseUrl: string, invitationToken: string): string {
  const payload = JSON.stringify({ version: 1, baseUrl, invitationToken });
  return `${codePrefix}${bytesToBase64Url(new TextEncoder().encode(payload))}`;
}

export function parseAcademyEnrollmentCode(code: string): z.infer<typeof codePayloadSchema> {
  if (/^[A-Fa-f0-9]{12,64}$/.test(code)) {
    throw new ApiError(
      "VALIDATION_ERROR",
      "The permanent Academy Code is only an identifier. Use the one-time Prime connection code from Academy Profile to connect.",
    );
  }
  if (!code.startsWith(codePrefix) || code.length > 2048) {
    throw new ApiError("VALIDATION_ERROR", "Academy code is invalid");
  }
  try {
    const bytes = base64UrlToBytes(code.slice(codePrefix.length));
    const payload = codePayloadSchema.safeParse(JSON.parse(new TextDecoder().decode(bytes)));
    if (!payload.success) throw new ApiError("VALIDATION_ERROR", "Academy code is invalid");
    return payload.data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError("VALIDATION_ERROR", "Academy code is invalid");
  }
}

export async function hashAcademyInvitationToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
