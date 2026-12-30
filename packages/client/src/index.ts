/**
 * Overflow's client on @solana/kit.
 *
 * - The generated Overflow client (accounts, instructions, errors, events),
 *   from `target/idl/overflow.json`, is exported as it is.
 * - Meteora's generated presale client is under `presale`, so its names do
 *   not clash with Overflow's.
 * - The builders here fill in every address; `nextAction` decides what a
 *   route needs next.
 */
export * from "./generated/overflow";
export * as presale from "./generated/presale";
export * from "./addresses";
export * from "./instructions";
export * from "./next-action";
export { presaleTimes } from "./presale";
export * from "./devnet";
export { overflowErrorMessage, overflowErrorName } from "./errors";
