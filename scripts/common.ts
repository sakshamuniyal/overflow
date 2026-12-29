import { Program } from "@coral-xyz/anchor";
import {
  Connection,
  Keypair,
  PublicKey,
  Signer,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PresaleTimes } from "../client";
import presaleIdl from "../fixtures/presale.idl.json";

export const RPC_URL = process.env.RPC_URL ?? "https://api.devnet.solana.com";
export const DEMO_FILE = path.join(__dirname, "..", "demo.json");
export const connection = new Connection(RPC_URL, "confirmed");
export const presaleProgram: Program<any> = new Program(presaleIdl as any, { connection } as any);

export function wallet(): Keypair {
  const file = process.env.WALLET ?? path.join(os.homedir(), ".config/solana/id.json");
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8"))));
}

export async function send(ixs: TransactionInstruction[], signers: Signer[]): Promise<string> {
  const tx = new Transaction().add(...ixs);
  tx.feePayer = signers[0].publicKey;
  const latest = await connection.getLatestBlockhash();
  tx.recentBlockhash = latest.blockhash;
  tx.sign(...signers);
  const signature = await connection.sendRawTransaction(tx.serialize());
  const { value } = await connection.confirmTransaction({ signature, ...latest });
  if (value.err) throw new Error(`${signature} failed: ${JSON.stringify(value.err)}`);
  return signature;
}

export const explorer = (signature: string) =>
  `https://explorer.solana.com/tx/${signature}` +
  (RPC_URL.includes("devnet") ? "?cluster=devnet" : `?cluster=custom&customUrl=${encodeURIComponent(RPC_URL)}`);

/** Chain time, which can drift from your computer's clock by several seconds. */
export async function chainNow(): Promise<number> {
  const slot = await connection.getSlot();
  return (await connection.getBlockTime(slot)) ?? Math.floor(Date.now() / 1000);
}

export async function presaleTimes(addresses: PublicKey[]): Promise<PresaleTimes[]> {
  const accounts: any[] = await (presaleProgram.account as any).presale.fetchMultiple(addresses);
  return accounts.map((p) => ({
    start: p.presaleStartTime.toNumber(),
    end: p.presaleEndTime.toNumber(),
    buyerMinimum: p.presaleRegistries[0].buyerMinimumDepositCap,
  }));
}
