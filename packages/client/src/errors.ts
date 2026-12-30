/** Readable names for Overflow's error numbers, for logs and the page. */
import * as generated from "./generated/overflow/errors";
import { getOverflowErrorMessage, type OverflowError } from "./generated/overflow/errors";

const PREFIX = "OVERFLOW_ERROR__";
const names = new Map<number, string>(
  Object.entries(generated)
    .filter(([key, value]) => key.startsWith(PREFIX) && typeof value === "number")
    .map(([key, value]) => [value as number, key.slice(PREFIX.length)])
);

/** "WRONG_LEG_STATUS" for 6014; undefined if the number is not one of Overflow's. */
export const overflowErrorName = (code: number) => names.get(code);

/** The error's message, or undefined if the number is not one of Overflow's. */
export const overflowErrorMessage = (code: number) =>
  names.has(code) ? getOverflowErrorMessage(code as OverflowError) : undefined;
