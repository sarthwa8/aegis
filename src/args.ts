// Argument parsers. A budget typo must fail loudly: parseFloat("abc") is NaN,
// and NaN budgets used to read as "no budget" — an unbudgeted run.

import { InvalidArgumentError } from "commander";

/** Parse a positive dollar amount: "5", "0.50", "$5", "$1.25". */
export function parseUsd(raw: string): number {
  const cleaned = raw.trim().replace(/^\$/, "");
  const n = /^\d+(\.\d+)?$|^\.\d+$/.test(cleaned) ? Number(cleaned) : NaN;
  if (!(n > 0) || !Number.isFinite(n)) {
    throw new InvalidArgumentError(`"${raw}" is not a positive dollar amount (e.g. 0.50 or 5).`);
  }
  return n;
}

export function parsePositiveInt(raw: string): number {
  const n = /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : NaN;
  if (!(n > 0)) throw new InvalidArgumentError(`"${raw}" is not a positive whole number.`);
  return n;
}
