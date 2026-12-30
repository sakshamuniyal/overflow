/**
 * Fixed addresses and the addresses derived from them. Everything an
 * instruction needs is worked out here, so callers only name the route, the
 * mint and the raise.
 */
import {
  address,
  getAddressEncoder,
  getProgramDerivedAddress,
  getU64Encoder,
  type Address,
  type ReadonlyUint8Array,
} from "@solana/kit";
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import { OVERFLOW_PROGRAM_ADDRESS } from "./generated/overflow";
import { PRESALE_PROGRAM_ADDRESS } from "./generated/presale";

export { OVERFLOW_PROGRAM_ADDRESS, PRESALE_PROGRAM_ADDRESS, TOKEN_PROGRAM_ADDRESS };
export const PRESALE_AUTHORITY = address("4Xgt6XKZiowAGNdPWngVAwpYbSwAmbBnRBPtCFXhrypc");
export const MEMO_PROGRAM_ADDRESS = address("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

const addressBytes = getAddressEncoder();

/** String seeds are UTF-8 bytes. */
async function presalePda(...seeds: (string | ReadonlyUint8Array)[]): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({ programAddress: PRESALE_PROGRAM_ADDRESS, seeds });
  return pda;
}

/** A backer's route number `id`: seeds "route", owner, id as u64. */
export async function findRoute(owner: Address, id: bigint | number): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: OVERFLOW_PROGRAM_ADDRESS,
    seeds: ["route", addressBytes.encode(owner), getU64Encoder().encode(BigInt(id))],
  });
  return pda;
}

/** The SPL Token account `owner` holds for `mint`. Also a route's vault. */
export async function findTokenAccount(mint: Address, owner: Address): Promise<Address> {
  const [ata] = await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
  return ata;
}

export const findQuoteVault = (presale: Address) => presalePda("quote_vault", addressBytes.encode(presale));
export const findBaseVault = (presale: Address) => presalePda("base_vault", addressBytes.encode(presale));
/** `owner`'s escrow in `presale`: the only one a permissionless presale makes (registry 0). */
export const findEscrow = (presale: Address, owner: Address) =>
  presalePda("escrow", addressBytes.encode(presale), addressBytes.encode(owner), new Uint8Array([0]));
export const findPresaleEventAuthority = () => presalePda("__event_authority");
