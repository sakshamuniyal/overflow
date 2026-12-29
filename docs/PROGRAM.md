# The on-chain program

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

## Which raises it accepts
Pro rata, permissionless, no deposit fee, SPL Token on both sides, same quote token for all, and each ending later than the one before. Anything else is refused when the route opens.

## Tested
All against Meteora's real program binary (`fixtures/presale.so`):
- Refund rolls and fills a raise that would have failed. Failed raise rolls everything. Three raises in a row. No refund. Nobody rolled in time.
- Owner stops before, during and after a raise.
- Strangers cannot stop a route, or redirect money or tokens. Creating the route's escrow first does not block it.
- Wrong raise, early roll, double entry, and nine kinds of bad route are rejected.
- Setup script and bot run end to end on a local validator.

Measured: a roll plus the next entry uses about 158,000 compute units and 730 of 1,232 bytes.

Deployed on devnet at `FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa` (SBPF v3), the same bytes the tests run.

One full demo route ran on devnet on 29 Dec: raise A's refund rolled into raise B, and the leftovers came home (links in `docs/BUILD.md`).

**Not tested:** vesting presales, or two bots racing each other. Not audited.

## Known limits
- **Beta dependency.** Presale Vault is in beta. If Meteora changes its account layout, the layout test should be the first to fail, but only after `fixtures/` is refreshed.
- **Fixture vs devnet.** The binary comes from Meteora's SDK repo (commit `de60813`). The version live on devnet could differ, so do one real roll there before building on it.
- **Per-buyer limits.** Anything above a raise's per-buyer maximum stays in the vault and joins the next roll.
- **Bot costs.** Whoever calls `enter_leg` pays a small rent deposit for the escrow and is not repaid.
- **Route accounts are never closed**, so their rent stays locked.
- **Upgrade key.** See "Can you take the money?" in `IDEA.md`.

## After the hackathon
Close accounts and refund rent, repay the bot, founder opt-in, founder-paid fee, presales with fees, Token-2022, locked upgrade key, audit.
