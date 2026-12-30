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
/** The deploy wallet. It is also the program's upgrade key, so its key never leaves the owner's machine. */
export const DEPLOY_WALLET = address("5hB4WPL4v5nrdFPLKkALpLjZ2DjzghRQo4qdxexMjyB7");
/** The demo wallet: the scheduled job uses it to open test raises and to send due steps. Its key is a
 * GitHub Actions secret. It has no power over the program. */
export const DEMO_WALLET = address("2sJyAsXEdKAw4K1h83yUjUi9Qyr4Mvw2j11E2tcSa9ja");
/** The wallets that make test raises. The site lists only raises they made in test dollars. */
export const RAISE_CREATORS = [DEPLOY_WALLET, DEMO_WALLET] as const;
