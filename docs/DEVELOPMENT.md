# Overflow

Refunds from oversubscribed raises roll into the next raise automatically. A backer deposits once and ranks up to three Meteora pro rata presales. When one closes oversubscribed or fails, the refund goes into the next.

Built for **Shipmas on Meteora Eco** (https://meteco.xyz/shipmas/), by a solo builder. The builder profile and pitch come first, then the build.

## Read these before planning work
- `docs/ROADMAP.md`: what is due when, and what to cut if time runs short. **Start here.**
- `docs/IDEA.md`: the problem, evidence with links, rivals, likely questions.
- `docs/PROGRAM.md`: how the on-chain program works, its limits and what is tested.
- `docs/WEB.md`: the website. Part 1 is live; part 2 (the live devnet page) is still to build.
- `docs/PITCH.md`: posts, video script, and which claims are safe to make.

## Deadlines (IST)
| What | Opens | Closes |
|---|---|---|
| Challenge 4, Ideathon (pitch post) | open | **Wed 30 Dec 2026, 5:29 AM** |
| Challenge 5, Ship It (working build) | Wed 30 Dec, 4:30 AM | **Fri 1 Jan 2027, 5:29 AM** |

## Current state
Done and tested on a local chain against Meteora's real presale program:
- `programs/overflow`: the automatic refund program (Anchor 0.31)
- `client/index.ts`: instruction builders plus `nextAction()`, the decision logic
- `scripts/demo-setup.ts`: stages a hot raise, a quiet raise and one route
- `scripts/crank.ts`: the bot that rolls refunds

Website and brand:
- `web/`: the website with its simulator (WEB.md part 1), live at https://overflow-brown.vercel.app. A plain HTML page (`web/index.html`) built with Vite, no React. Pushes to `main` deploy it on Vercel
- `web/src/math.ts`: the exact refund maths for Wednesday's live page. `tests/sim-math.test.ts` checks it against the real program's numbers and against `settle()` in `web/index.html`
- `marketing/`: logos, banner, link preview, post images and screenshots

Not done:
- [ ] Deploy to devnet (nothing has run on devnet yet)
- [ ] `web/`: live demo page (WEB.md part 2)
- [ ] Videos, posts, submission

## Commands
```bash
npm install
npm test              # 26 tests, about 2 seconds, no Solana tools needed
npm run typecheck
npm run build:program # needs Rust, Solana CLI and Anchor 0.31.1
npm --prefix web install && npm run web:dev   # website at http://localhost:5173

# Full rehearsal on your own machine (two terminals)
npm run local:validator
RPC_URL=http://127.0.0.1:8899 npm run demo:setup && RPC_URL=http://127.0.0.1:8899 npm run demo:crank
```
`RPC_URL` defaults to devnet. `WALLET` defaults to `~/.config/solana/id.json`. `A_SECONDS` and `B_SECONDS` set how long the raises run (Meteora's minimum is 60).

## Rules
- **Devnet and test tokens only.** The program is unaudited and holds other people's money. Do not add a mainnet config.
- Never print, commit or ask for a private key or seed phrase.
- Run `npm test` after any change to `programs/`, `client/` or `scripts/`. Rebuild first if Rust changed: tests load `target/deploy/overflow.so`.
- Do not edit `fixtures/`. `presale.so` and `presale.idl.json` are Meteora's (MIT).
- Funds may only ever reach a ranked raise or the route owner. Any new instruction needs a test that tries to send them elsewhere.
- Reuse `nextAction()` in the web page. Do not write a second copy of that logic.
- Keep to the roadmap's cut list. Suggest extras, do not build them.
- **Website design rule:** amber `#D8860B` only ever means the backer's own money. Everything else is ink, grey or porcelain. Part 2 must match `web/index.html`.

## Gotchas already hit
- **Program ID:** no program keypair is included. Before the first deploy run `anchor keys sync`, then `anchor build`, then `npm test`.
- **Dependencies are pinned** in `Cargo.lock` (notably `blake3` 1.8.2) because Solana's compiler rejects crates that need newer Rust. Do not run a bare `cargo update`.
- **`resolution = false`** in `Anchor.toml` is deliberate. Building the interface file fails with it on, so the client passes every address itself.
- **Per-buyer limit:** Meteora rejects a presale whose per-buyer maximum is above its cap. Oversubscribing 10x takes at least 10 buyers.
- **Chain time is not your clock.** Use `chainNow()`.
- **`cssMinify: false`** in `web/vite.config.ts` is deliberate. The CSS minifier reorders a font rule in `web/index.html` and the numbers turn into old-style figures.
- **Vercel builds from `web/`** (project root directory, Vite preset). Deploy by pushing to `main`. The site answers at https://overflow-brown.vercel.app and https://overflow-raise.vercel.app.
- On Intel machines LiteSVM leaves bad floating-point state after a transaction. `settleFpu()` in `tests/harness.ts` handles it. Leave it in.
