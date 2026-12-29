# The on-chain program

Rust with Pinocchio 0.12, no Anchor (`programs/overflow`). It keeps the Anchor version's interface byte for byte: the same instructions, accounts, data, addresses, error numbers and events, so the client and the interface files in `target/idl/` did not change. The Anchor version is tag `v0-anchor`; its binary is `tests/reference/overflow-anchor.so`.

## Design
Each route is a program-owned account (PDA) that **owns the presale escrows itself**. That is what makes refunds automatic: Meteora only pays a refund when the escrow's owner signs, and the program can sign for the route at any time.

```
backer --open_route--> Route vault --enter_leg--> Raise A
                            ^                        |
                            +------- roll -----------+
                            |
                            +--enter_leg--> Raise B --> ... --sweep--> backer
```
`roll` and `enter_leg` go in one transaction, so money is never left waiting between raises.

## Instructions
| Instruction | Who can call | What it does |
|---|---|---|
| `open_route(route_id, amount)` | Backer | Creates and funds the route. Ranked presales are passed as remaining accounts. |
| `enter_leg` | Anyone | Deposits the balance into the current raise. |
| `roll` | Anyone, after the raise ends | Collects the refund, or everything if the raise failed. |
| `skip_leg` | Anyone, only if the raise cannot be entered | Moves on. |
| `claim(leg)` | Anyone | Sends bought tokens to the backer's wallet. |
| `sweep` | Anyone, once finished | Sends leftovers to the backer's wallet. |
| `stop` | Backer only | Withdraws from a live raise and returns everything. |

`programs/overflow/src/presale.rs` talks to Meteora's program directly: fixed byte offsets for reading, hand-built instructions for calling. One test compares those offsets with Meteora's own decoder.

Every account check Anchor made is written out in `checks.rs` and the instruction files, in Anchor's order, so a bad call fails with the same error number as before. Three checks are new:
- **The escrow must be the route's own** (`NotAnEscrow`, 6001), in `enter_leg`, `roll`, `stop` and `claim`. Meteora's deposit credits any escrow it is given, so the Anchor version let a caller of `enter_leg` pass an escrow of their own and buy with the route's money. The tests show the old binary allowing this and the new one refusing it.
- **No account twice where one is written** (`DuplicateAccount`, 6020).
- **`open_route` checks the vault address before creating the vault.** Same error as a wrong vault that already exists (3014); the Anchor version failed this call inside the runtime instead.

## Which raises it accepts
Pro rata, permissionless, no deposit fee, SPL Token on both sides, same quote token for all, and each ending later than the one before. Anything else is refused when the route opens.

## Tested
All against Meteora's real program binary (`fixtures/presale.so`):
- Refund rolls and fills a raise that would have failed. Failed raise rolls everything. Three raises in a row. No refund. Nobody rolled in time.
- Owner stops before, during and after a raise.
- Strangers cannot stop a route, or redirect money or tokens. Creating the route's escrow first does not block it.
- Wrong raise, early roll, double entry, and nine kinds of bad route are rejected.
- SOL or tokens sent to a route's addresses before it opens do not block it.
- Setup script and bot run end to end on a local validator.

Added with the rewrite:
- **Every account of every instruction attacked** (`tests/attacks.test.ts`): wrong owner, missing signer, wrong address, and another account of the same call. 719 attacks; each fails and changes nothing, and the honest call still works afterwards. Nine combinations that cannot move money (for example a different cranker, who only pays the escrow's rent) are listed with the reason and allowed.
- **Random action sequences on both binaries** (`tests/differential.test.ts`): the same seeded opens, entries, rolls, skips, claims, stops, sweeps, outside deposits, gifts, clock jumps and corrupted calls on two chains. Outcome, events and every account's bytes must match after each step, except where one of the three new checks refuses a call. `npm test` runs 3 sequences; `npm run test:fuzz` runs 2,000.

Measured: a roll plus the next entry uses 121,073 compute units (the Anchor version: 137,726) and 730 of 1,232 bytes.

Deployed on devnet at `FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa` (SBPF v3). Upgraded to this Pinocchio build on Tue 29 Dec at 10:07 PM IST; the bytes on chain are the ones the tests run (sha256 `015fe71c…`, 68,008 bytes). The Anchor build ran there before it, and had the escrow hole described above.

Two full demo routes ran on devnet on 29 Dec, one on each build, with the same result: raise A's refund rolled into raise B, and the leftovers came home (links in `docs/BUILD.md`). The second was cranked by two bots at once; the program refused the repeated roll, and the repeated sweep moved nothing.

**Not tested:** vesting presales. Not audited.

## Known limits
- **Beta dependency.** Presale Vault is in beta. If Meteora changes its account layout, the layout test should be the first to fail, but only after `fixtures/` is refreshed.
- **Fixture vs the live program.** `fixtures/presale.so` comes from Meteora's SDK repo (commit `de60813`) and is not the build that is live. Devnet and mainnet run the same code (identical ELF bytes, sha256 `d12c94d2…`; only the zero padding after it differs), which adds `CloseMerkleRootConfig` to the fixture's instructions. The devnet dump is `tests/reference/presale-devnet.so`; `PRESALE_SO` picks the binary the tests load, and `pnpm test:live` runs all 38 tests on it (they pass, as on the fixture). The 2,000 random sequences (`pnpm test:fuzz:live`) give the same counts on it as on the fixture in every category, down to the 17 calls only the new checks refuse. Both devnet demos gave, to the millionth of a dollar, the amounts the tests give. Dump it again if Meteora upgrades the program: `solana program dump -u devnet presSVxnf9UU8jMxhgSMqaRwNiT36qeBdNeTRKjTdbj tests/reference/presale-devnet.so`.
- **Per-buyer limits.** Anything above a raise's per-buyer maximum stays in the vault and joins the next roll.
- **Bot costs.** Whoever calls `enter_leg` pays a small rent deposit for the escrow and is not repaid.
- **Route accounts are never closed**, so their rent stays locked.
- **Upgrade key.** See "Can you take the money?" in `IDEA.md`.

## After the hackathon
Close accounts and refund rent, repay the bot, founder opt-in, founder-paid fee, presales with fees, Token-2022, locked upgrade key, audit. Format the program with rustfmt and add a format check to CI: a reformat moves line numbers, which changes the deployed bytes, so it waits for the next upgrade (the program on devnet stays unchanged until the hackathon ends).
