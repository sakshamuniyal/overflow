/**
 * The test money and test raises on devnet. Nothing here is real: the
 * dollars are a token anyone can get for free from the site, and the raises
 * are made by `pnpm --filter @overflow/bot showcase`.
 */
import { address } from "@solana/kit";

/** The test-dollar token (6 decimals). Its mint authority is the faucet. */
export const TEST_DOLLARS = address("FQwaGM3ZqrZcAfRm8bMReijZ8GAKZo2PRfVaWUq5kZRA");
export const TEST_DOLLAR_DECIMALS = 6;
/** The site's test-money key: mints test dollars and sends a little devnet SOL. */
export const FAUCET = address("C1oyqFSAfJyhxz5ahyBgn5JF8n5RQ6ox1f1LAgUb7e79");
/** The wallet that makes the test raises. The site lists only raises it made in test dollars. */
export const RAISE_CREATOR = address("5hB4WPL4v5nrdFPLKkALpLjZ2DjzghRQo4qdxexMjyB7");
