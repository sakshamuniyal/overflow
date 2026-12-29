# Overflow

**Your refund funds the next founder.**

Popular token raises turn away most of the money offered, while quieter ones struggle to fill. Overflow connects them. Deposit once, rank the raises you like, and if you are cut from the first, your refund rolls into the next automatically.

Built on [Meteora's Presale Vault](https://docs.meteora.ag/helper-products/presale-vault/what-is-presale-vault) for Shipmas 2026.

> Unaudited hackathon project. Devnet and test tokens only.

> [!WARNING]
> **Do not deploy the earlier Anchor version**, kept at tag `v0-anchor` (and on `main` until this branch is merged). It has an escrow bug: `enter_leg` accepts any escrow, so anyone calling it for someone else's route could pass an escrow of their own and buy with that route's money. Our own attack tests found it. The program in `programs/overflow` here is the fixed version, and it is the one now on devnet.

## On devnet
- **Program:** `FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa`, running the fixed build since Tue 29 Dec 2026. The bytes on chain match `target/deploy/overflow.so`, the file the tests load. CI checks its hash.
- **A refund rolling into the next raise:** [the roll on Solana Explorer](https://explorer.solana.com/tx/5i71DBg7etBmT6Rs49Xy8EZEUDVH4Qrw7xURaEaVd9nHnbWcV21wPsM3BcjhQLrMBhJbUcndj5jgQcDwFGTYZhLf?cluster=devnet), from a test run with test money.
- **Test raises and test dollars:** made by `pnpm --filter @overflow/bot showcase`. The raises are not real and their tokens are worth nothing. Until 15 January 2027 a scheduled job ([demo.yml](.github/workflows/demo.yml)) keeps raises open, usually one closing within the hour, and sends any roll that is due.

## How it works
1. You pick up to three raises. They roll in the order they close.
2. One signature deposits your test dollars into the first.
3. When a raise closes oversubscribed or fails, anyone can trigger the roll: the program takes the refund from Meteora and puts it into your next pick. Our bot does it while it runs, and the My picks page has a button for it.
4. The tokens you bought and anything left over can only go back to your wallet. You can stop whenever you like: money not yet spent comes back to you.

## Try it
**Website:** https://overflow-brown.vercel.app

```bash
pnpm install
pnpm test                          # 38 tests against Meteora's real presale program, about 11 s
pnpm --filter @overflow/web dev    # the app at http://localhost:3000
```
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) has the rest: building the program, the bot, test raises, the browser tests and deploying.

## Layout
| Path | What |
|---|---|
| `programs/overflow` | The program, in Rust with Pinocchio |
| `packages/client` | TypeScript client on `@solana/kit`, and `nextAction()`, the one copy of the "what happens next" logic |
| `packages/math` | Exact refund maths in bigint |
| `apps/web` | The website and app: Next.js, React and Wallet Standard |
| `apps/bot` | The bot that rolls refunds, and the script that makes test raises |
| `tests` | Program tests on LiteSVM, next to Meteora's real program |
| `web` | The first website, a plain HTML page with the simulator |
| `marketing` | Logos, banner, link preview, post images and screenshots |
| `docs` | Idea, program, design, roadmap, build log, posts |

## Checks
Every push runs [CI](.github/workflows/ci.yml): the program lint, the tests, typecheck, the web build, a secret scan, and (with a throwaway devnet wallet in the repo's secrets) a browser test of the full route on devnet.

## Known limits
- **Unaudited.** The program holds other people's money and nobody outside this project has reviewed it. Test money only.
- **Upgrade key.** The deploy wallet can still change the program. A real launch needs that key locked or shared, and an audit.
- **Meteora's Presale Vault is in beta, and the live build is not the SDK's.** `fixtures/presale.so`, from Meteora's SDK repo, is an older build than the program live on devnet and mainnet (the same code on both), which adds an instruction, `CloseMerkleRootConfig`. The live build, dumped from devnet, is kept at `tests/reference/presale-devnet.so`. All 38 tests pass on both builds, and CI runs them on both (`pnpm test:live`). The 2,000-sequence fuzz run gives the same counts on the live build as on the fixture: 59,954 transactions, 17,599 succeeded and 41,816 failed alike, and the same 17 calls refused only by the new checks. Both devnet runs matched the tests to the millionth of a dollar. If Meteora upgrades the program, dump it again.
- **Which raises work:** Meteora pro rata presales, open to anyone, using the standard SPL Token program, with no deposit fee.
- **Up to three picks**, each closing after the one before. A refund only exists once a raise closes, so the next must still be open.
- **The roll needs a trigger.** Anyone can send it, but no bot runs around the clock yet. If nobody triggers it before the next pick closes, that pick is skipped and the money goes on or back to you.
- **Per-buyer limits.** Anything above a raise's per-buyer maximum waits in Overflow and joins the next roll.
- **Small costs nobody repays yet:** whoever enters a raise pays a small deposit for Meteora's escrow account, and the account that holds your picks is never closed, so its rent stays locked.
- **Test-money limit.** The site's test-money endpoint counts requests in memory, so its limit resets when the server restarts.

More in [docs/PROGRAM.md](docs/PROGRAM.md).

`fixtures/presale.so` and `fixtures/presale.idl.json` come from [MeteoraAg/presale-sdk](https://github.com/MeteoraAg/presale-sdk), MIT licensed. The typeface, Ysabeau, is under the SIL Open Font License (`apps/web/src/fonts/OFL.txt`).
