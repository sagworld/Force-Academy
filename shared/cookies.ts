export interface HostOnlyCookieOptions {
  domain?: never;
  Domain?: never;
  httpOnly?: boolean;
  sameSite?: "Strict" | "Lax" | "None";
  maxAge?: number;
  expires?: Date;
}

export function hostOnlyCookie(
  name: string,
  value: string,
  options: HostOnlyCookieOptions = {},
): string {
  if (
    Object.getOwnPropertyNames(options).some((attribute) => attribute.toLowerCase() === "domain")
  ) {
    throw new Error("Host-only cookies must not include a Domain attribute");
  }
  if (!name.startsWith("__Host-") || !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)) {
    throw new Error("Cookie names must be valid and use the __Host- prefix");
  }
  if (
    options.maxAge !== undefined &&
    (!Number.isSafeInteger(options.maxAge) || options.maxAge < 0)
  ) {
    throw new Error("Cookie maxAge must be a non-negative safe integer");
  }
  if (options.expires && Number.isNaN(options.expires.getTime())) {
    throw new Error("Cookie expires must be a valid date");
  }

  const result = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "Secure",
    ...(options.httpOnly === false ? [] : ["HttpOnly"]),
    `SameSite=${options.sameSite ?? "Lax"}`,
  ];
  if (options.maxAge !== undefined) result.push(`Max-Age=${options.maxAge}`);
  if (options.expires) result.push(`Expires=${options.expires.toUTCString()}`);
  return result.join("; ");
}
