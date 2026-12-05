const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function encodeBase32(value: bigint, length: number): string {
  let encoded = "";
  for (let index = 0; index < length; index += 1) {
    encoded = alphabet[Number(value & 31n)] + encoded;
    value >>= 5n;
  }
  return encoded;
}

export function prefixedUlid(
  prefix: string,
  timestamp = Date.now(),
  randomness = crypto.getRandomValues(new Uint8Array(10)),
): string {
  if (!/^[a-z][a-z0-9-]*$/i.test(prefix)) {
    throw new Error("ULID prefix must start with a letter and contain only letters, digits, or hyphens");
  }
  if (!Number.isSafeInteger(timestamp) || timestamp < 0 || timestamp >= 2 ** 48) {
    throw new Error("ULID timestamp must fit in 48 bits");
  }
  if (randomness.length !== 10 || randomness.some((byte) => byte < 0 || byte > 255)) {
    throw new Error("ULID randomness must contain exactly 10 bytes");
  }

  let randomValue = 0n;
  for (const byte of randomness) {
    randomValue = (randomValue << 8n) | BigInt(byte);
  }

  const timePart = encodeBase32(BigInt(timestamp), 10);
  const randomPart = encodeBase32(randomValue, 16);
  return `${prefix}_${timePart}${randomPart}`;
}
