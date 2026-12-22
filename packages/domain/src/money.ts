/** The source of a classic Stellar payment has a signed 64-bit trustline balance. */
export const MAX_PAYMENT = (1n << 63n) - 1n;
const SCALE = 10_000_000n;

export function parseAmount(amount: string): bigint {
  if (typeof amount !== "string" || !/^(0|[1-9][0-9]{0,11})(\.[0-9]{1,7})?$/.test(amount)) {
    throw new Error("INVALID_AMOUNT");
  }
  const [whole, fraction = ""] = amount.split(".");
  const units = BigInt(whole!) * SCALE + BigInt(fraction.padEnd(7, "0"));
  if (units === 0n || units > MAX_PAYMENT) throw new Error("INVALID_AMOUNT");
  return units;
}

export function totalPayment(lines: readonly bigint[]): bigint {
  let total = 0n;
  if (lines.length === 0) throw new Error("EMPTY_SELECTION");
  for (const units of lines) {
    if (units <= 0n || units > MAX_PAYMENT - total) throw new Error("INVALID_AMOUNT");
    total += units;
  }
  return total;
}

export function formatAmount(units: bigint): string {
  if (units < 0n) throw new Error("INVALID_AMOUNT");
  const fraction = (units % SCALE).toString().padStart(7, "0").replace(/0+$/, "");
  return (units / SCALE).toString() + "." + fraction.padEnd(2, "0");
}
