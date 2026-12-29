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
- `programs/overflow`: the automatic refund program, written with Pinocchio 0.12. The Anchor 0.31 version is tag `v0-anchor`; its binary is kept at `tests/reference/overflow-anchor.so` to compare against
- `client/index.ts`: instruction builders plus `nextAction()`, the decision logic
- `scripts/demo-setup.ts`: stages a hot raise, a quiet raise and one route
- `scripts/crank.ts`: the bot that rolls refunds

Website and brand:
- `web/`: the website with its simulator (WEB.md part 1), live at https://overflow-brown.vercel.app. A plain HTML page (`web/index.html`) built with Vite, no React. Pushes to `main` deploy it on Vercel
- `web/src/math.ts`: the exact refund maths for Wednesday's live page. `tests/sim-math.test.ts` checks it against the real program's numbers and against `settle()` in `web/index.html`
- `marketing/`: logos, banner, link preview, post images and screenshots

Not done:
- [x] Deploy to devnet: program `FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa`, deployed Tue 29 Dec, byte-identical to the tested build. One full demo route has run on it
- [x] Run the demo on devnet: raise A's refund rolled into raise B (Tue 29 Dec; links in `docs/BUILD.md`)
- [ ] `web/`: live demo page (WEB.md part 2)
- [ ] Videos, posts, submission

## Commands
```bash
npm install
npm test              # 38 tests, about 12 seconds, no Solana tools needed
npm run test:fuzz     # 2,000 random sequences on the old and new binaries, about 45 minutes
npm run typecheck
npm run build:program # needs Rust and Solana CLI 3.1.10; builds SBPF v3 into target/deploy with platform tools v1.54
npm --prefix web install && npm run web:dev   # website at http://localhost:5173

# Full rehearsal on your own machine (two terminals)
npm run local:validator
RPC_URL=http://127.0.0.1:8899 npm run demo:setup && RPC_URL=http://127.0.0.1:8899 npm run demo:crank
```
Deploy or upgrade on devnet with the Agave 4.5 CLI (installed apart from 3.1.10 by `agave-install init 4.5.2 --data-dir ~/.local/share/solana/agave-4.5.2 --config ~/.local/share/solana/agave-4.5.2/config.yml --no-modify-path`):
```bash
S=~/.local/share/solana/agave-4.5.2/active_release/bin/solana
solana-keygen new --silent --no-bip39-passphrase -o /tmp/buffer.json   # throwaway; lets a failed upload resume
$S program write-buffer target/deploy/overflow.so --buffer /tmp/buffer.json --url devnet
$S program deploy --buffer <buffer address> --program-id target/deploy/overflow-keypair.json --url devnet
$S program dump FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa /tmp/onchain.so --url devnet && cmp /tmp/onchain.so target/deploy/overflow.so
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
- **Program ID:** `FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa`. Its keypair is not in the repo: `target/deploy/overflow-keypair.json` is git-ignored and backed up at `~/.config/solana/overflow-program-FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa.json`. Upgrades need it and the deploy wallet (the upgrade authority). Do not delete it: if it is missing, `cargo build-sbf` writes a new random one, which is a different address.
- **Devnet only accepts SBPF v3 programs** (SIMD-0500, Agave 4.5). A build without `--arch v3` makes v0 and devnet rejects it with "Detected sbpf_version ... not enabled". Use `npm run build:program`. The 3.1.10 CLI cannot read a v3 file ("invalid file header"), so deploy with the 4.5 CLI above. Keep 3.1.10 as the default: it builds the program.
- **Tests need LiteSVM 1.x** because 0.x cannot load a v3 program. 1.x takes `@solana/kit` addresses and transactions; `tests/harness.ts` converts the web3.js ones at the boundary.
- **Public devnet RPC drops uploads** ("Max retries exceeded"). Write to a buffer with your own buffer keypair, as above, so a retry resumes. If an upload is abandoned, `solana program close <buffer>` returns its SOL. Deploying this program costs about 0.63 SOL.
- **Dependencies are pinned** in `Cargo.lock`. Solana's compiler (platform tools v1.54) is Rust 1.89, and it rejects crates that need newer Rust. Do not run a bare `cargo update`.
- **The interface files are kept by hand.** `target/idl/overflow.json` and `target/types/overflow.ts` describe the program; the client builds instructions from them with Anchor's TypeScript library, and passes every address itself. The program itself no longer uses Anchor, so nothing regenerates them: change them with the program.
- **Errors are numbers only.** The program keeps the Anchor version's error numbers (6000 and up, plus Anchor's account-check codes) but does not log names. `errorName()` in `tests/harness.ts` maps them.
- **Per-buyer limit:** Meteora rejects a presale whose per-buyer maximum is above its cap. Oversubscribing 10x takes at least 10 buyers.
- **Chain time is not your clock.** Use `chainNow()`.
- **`cssMinify: false`** in `web/vite.config.ts` is deliberate. The CSS minifier reorders a font rule in `web/index.html` and the numbers turn into old-style figures.
- **Vercel builds from `web/`** (project root directory, Vite preset). Deploy by pushing to `main`. The site answers at https://overflow-brown.vercel.app and https://overflow-raise.vercel.app.
- On Intel machines LiteSVM leaves bad floating-point state after a transaction. `settleFpu()` in `tests/harness.ts` handles it. Leave it in.
