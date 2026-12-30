/**
 * The addresses the tests use, derived here with web3.js and on their own.
 * The client in packages/client derives them again with @solana/kit; the
 * tests pass only if both agree, because the program checks every one.
 */
import { BN } from "@coral-xyz/anchor";
import { PublicKey } from "@solana/web3.js";
import overflowIdl from "../target/idl/overflow.json";

export const OVERFLOW_PROGRAM_ID = new PublicKey(overflowIdl.address);
export const PRESALE_PROGRAM_ID = new PublicKey("presSVxnf9UU8jMxhgSMqaRwNiT36qeBdNeTRKjTdbj");
export const PRESALE_AUTHORITY = new PublicKey("4Xgt6XKZiowAGNdPWngVAwpYbSwAmbBnRBPtCFXhrypc");
export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

const seed = (s: string) => Buffer.from(s);
const u64 = (n: BN | number) => new BN(n).toArrayLike(Buffer, "le", 8);
const presalePda = (...seeds: Buffer[]) => PublicKey.findProgramAddressSync(seeds, PRESALE_PROGRAM_ID)[0];

export const deriveRoute = (owner: PublicKey, id: BN | number) =>
  PublicKey.findProgramAddressSync([seed("route"), owner.toBuffer(), u64(id)], OVERFLOW_PROGRAM_ID)[0];
export const deriveQuoteVault = (presale: PublicKey) => presalePda(seed("quote_vault"), presale.toBuffer());
export const deriveBaseVault = (presale: PublicKey) => presalePda(seed("base_vault"), presale.toBuffer());
export const deriveEscrow = (presale: PublicKey, owner: PublicKey) =>
  presalePda(seed("escrow"), presale.toBuffer(), owner.toBuffer(), Buffer.from([0]));
export const PRESALE_EVENT_AUTHORITY = presalePda(seed("__event_authority"));
