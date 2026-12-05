export function parsePaise(amount: string | number): number {
  const value = typeof amount === "number" ? amount.toString() : amount.trim();
  const match = /^(-?)(0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) {
    throw new Error("Amount must be a decimal value with at most two fractional digits");
  }

  const rupees = Number(match[2]);
  const paise = Number((match[3] ?? "").padEnd(2, "0"));
  const total = rupees * 100 + paise;
  if (!Number.isSafeInteger(total)) {
    throw new Error("Amount is outside the safe integer range");
  }

  return match[1] === "-" ? -total : total;
}

export function formatPaise(paise: number, locale = "en-IN"): string {
  if (!Number.isSafeInteger(paise)) {
    throw new Error("Paise amount must be a safe integer");
  }

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "INR",
  }).format(paise / 100);
}
