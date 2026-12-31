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
- `packages/client` (`@overflow/client`): the TypeScript client on `@solana/kit`. `src/generated/` is made by Codama from `target/idl/overflow.json` and Meteora's `fixtures/presale.idl.json`; around it sit the addresses, the instruction builders, error names and `nextAction()`, the decision logic
- `packages/math` (`@overflow/math`): the exact refund maths in bigint, for the web pages. `tests/sim-math.test.ts` checks it against the real program's numbers and against `settle()` in `web/index.html`
- `apps/bot` (`@overflow/bot`): the bot that rolls refunds. Retries, plain or JSON logs, `GET /health`, safe to run twice at once. `src/showcase.ts` makes the test dollars and the test raises the site lists
- `tests` (`@overflow/tests`): the program tests, on LiteSVM
- `scripts/demo-setup.ts`: stages a hot raise, a quiet raise and one route. Still on web3.js and the old Anchor client (`scripts/anchor-client.ts`), which nothing else uses

Website and brand:
- `apps/web` (`@overflow/web`): the new site and app, Next.js 16, React 19, Tailwind 4, `@solana/kit` and Wallet Standard. Home (hero, story, simulator, questions), Raises, Rank your raises, My picks, and `/api/test-money`. Live at https://overflow-raise.vercel.app since Wed 30 Dec, deployed by hand from a clean checkout of `main` (see the gotchas); design in `docs/DESIGN.md`. Browser tests in `apps/web/e2e`
- `web/`: the first website, with its simulator (WEB.md part 1), kept as a backup at https://overflow-brown.vercel.app. A plain HTML page (`web/index.html`) built with Vite, no React. Pushes to `main` deploy it on Vercel
- `marketing/`: logos, banner, link preview, post images and screenshots

Not done:
- [x] Deploy to devnet: program `FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa`, deployed Tue 29 Dec, upgraded the same evening to the Pinocchio build; the bytes on chain match the tested build
- [x] Run the demo on devnet: raise A's refund rolled into raise B, on both builds (Tue 29 Dec; links in `docs/BUILD.md`)
- [x] Live devnet pages (WEB.md part 2): built in `apps/web`
- [x] The new site live at https://overflow-raise.vercel.app (Wed 30 Dec, owner's yes); the first site stays at https://overflow-brown.vercel.app
- [x] `rebuild` merged into `main` (Wed 30 Dec, owner's yes), with a normal merge commit
- [ ] Videos, posts, submission

## Commands
A pnpm workspace (`pnpm-workspace.yaml`): `apps/*`, `packages/*` and `tests`. `web/` is outside it and keeps npm until the new site replaces it.
```bash
pnpm install
pnpm test              # 38 tests, about 11 seconds, no Solana tools needed
pnpm test:fuzz         # 2,000 random sequences on the old and new binaries, about 45 minutes
pnpm test:live         # the 38 tests against Meteora's live build (tests/reference/presale-devnet.so); test:fuzz:live for the fuzz run
pnpm typecheck         # root scripts plus every package
pnpm generate          # rebuild packages/client/src/generated after changing target/idl/overflow.json
pnpm build:program     # needs Rust and Solana CLI 3.1.10; builds SBPF v3 into target/deploy with platform tools v1.54
pnpm --filter @overflow/web dev   # the new site at http://localhost:3000
npm --prefix web install && pnpm web:dev   # the first site at http://localhost:5173
cargo clippy -p overflow --all-targets -- -D warnings   # program lint, as CI runs it

# Test money and test raises on devnet (deploy wallet = DEPLOY_WALLET in packages/client/src/devnet.ts; the scheduled job uses DEMO_WALLET)
pnpm --filter @overflow/bot showcase setup    # once: the test-dollar mint and the faucet's SOL
COUNT=8 FIRST_MINUTES=20 EVERY_MINUTES=20 pnpm --filter @overflow/bot showcase raises   # hot and quiet raises in turn
COUNT=2 FIRST_MINUTES=15 EVERY_MINUTES=25 pnpm --filter @overflow/bot showcase raises   # "test now": hot closing in 15 min, quiet in 40
DRY_RUN=1 WALLET=~/.config/solana/overflow-demo.json pnpm --filter @overflow/bot showcase keep   # what the scheduled job would open now
pnpm --filter @overflow/bot test   # the keeper's plan

# Browser tests against a running site (a throwaway devnet key; the test wallet signs without asking)
E2E_WALLET=/path/to/throwaway.json node apps/web/e2e/states.mjs
E2E_WALLET=/path/to/throwaway.json node apps/web/e2e/full-route.mjs   # deposits test money: needs an open raise
E2E_WALLET=/path/to/throwaway.json node apps/web/e2e/busy-devnet.mjs  # My picks while devnet answers 429 (on purpose); reads only, needs picks
node apps/web/e2e/rank-raises.mjs   # ticking a raise never moves the rows (1280, 390, 320 px); with E2E_WALLET under $20,000, also the test-money button
node apps/web/e2e/starter.mjs       # "New here? Try Raise X, then Raise Y": the pair, "Pick these two", and no pair at $1,000; the rows never move
node apps/web/e2e/menu.mjs          # the phone header and menu at 320 and 390 px: open, close four ways, connect inside it, go to My picks
node apps/web/e2e/raises.mjs        # every bowl has a caption at 390 and 320 px; smaller actions line up at 1280 and 1864 px
node apps/web/e2e/hero-handoff.mjs  # the stream handoff connects and matches widths at desktop and phone sizes

# Full rehearsal on your own machine (two terminals; the validator is the 4.5 one, like devnet)
pnpm local:validator
RPC_URL=http://127.0.0.1:8899 pnpm demo:setup && RPC_URL=http://127.0.0.1:8899 ONCE=1 pnpm bot
```
Deploy or upgrade on devnet with the Agave 4.5 CLI (installed apart from 3.1.10 by `agave-install init 4.5.2 --data-dir ~/.local/share/solana/agave-4.5.2 --config ~/.local/share/solana/agave-4.5.2/config.yml --no-modify-path`):
```bash
S=~/.local/share/solana/agave-4.5.2/active_release/bin/solana
solana-keygen new --silent --no-bip39-passphrase -o /tmp/buffer.json   # throwaway; lets a failed upload resume
$S program write-buffer target/deploy/overflow.so --buffer /tmp/buffer.json --url devnet
$S program dump <buffer address> /tmp/buffer.so --url devnet && cmp /tmp/buffer.so target/deploy/overflow.so   # check before going live
$S program upgrade <buffer address> FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa --upgrade-authority ~/.config/solana/id.json --url devnet
$S program dump FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa /tmp/onchain.so --url devnet && cmp /tmp/onchain.so target/deploy/overflow.so
```

`RPC_URL` defaults to devnet. `WALLET` defaults to `~/.config/solana/id.json`. `A_SECONDS` and `B_SECONDS` set how long the raises run. Meteora's minimum is 60 seconds; 60 has been refused once (the script reads the time before it makes the mints), so use 75 or more.

The bot also reads `POLL_MS` (default 5000), `HEALTH_PORT` (default 8787; 0 turns it off; a second bot on the same machine needs another port), `ONCE=1` (stop when every route is finished), `STOP_AT` (unix seconds: stop once the next round would start after it) and `LOG_FORMAT=json`. It keeps its requests at least 150 ms apart, inside public devnet's limits (100 requests per 10 seconds from one address, 40 of one method); without that, the first round of a new bot drew 429s. `GET /health` answers 200 while rounds keep finishing and 503 once one is late. The bot refuses to start on mainnet.

**The demo without a laptop.** `.github/workflows/demo.yml` runs every 10 minutes on `main`: cron-job.org starts it through `workflow_dispatch`, because GitHub's own schedule often starts late or skips runs, and the `schedule` trigger stays as a backup. Each run first does `showcase keep`, then runs the bot, which looks every 5 seconds until 15 seconds past the next 10-minute mark (`STOP_AT`, worked out in the job's first step), so a roll, entry, claim or sweep goes out seconds after it is due. Runs appear about 45 seconds after their mark and raises close 2 seconds after one, so a run is over before the next appears, and the short gap between two runs' looks never holds a close. A run that begins less than 40 seconds after a mark (it was held up behind another) and a run started by the schedule stop 30 seconds before the next mark instead, so runs never pile up. `showcase keep` keeps at least `KEEP_OPEN` (8) raises open, so a few missed runs never leave the site empty, closing about 30 minutes apart (`KEEP_EVERY_MINUTES`, 30 since Wed 30 Dec; it was 60), one closing 10 to 70 minutes from now but none within 30 minutes of another (GitHub often starts runs late, so the hour can go empty for up to 20 minutes), hot and quiet taking turns in closing order; after `KEEP_UNTIL` (15 Jan 2027, end of day IST) it opens no more, but the bot still sends due steps. It uses the demo wallet `2sJyAsXEdKAw4K1h83yUjUi9Qyr4Mvw2j11E2tcSa9ja` (key at `~/.config/solana/overflow-demo.json`, and the `DEMO_WALLET_KEY` Actions secret) and the faucet (`FAUCET_KEY` secret). It never sees the deploy wallet, which can upgrade the program: never put that key on GitHub, Vercel or any server. Pull requests and forks cannot start it. Costs on devnet: about 0.0085 SOL a hot raise and 0.006 a quiet one (rent for the raise, its two vaults and the made-up backers' escrows), so about 0.35 SOL a day at one raise every 30 minutes (0.17 at one an hour). Below 0.05 SOL it stops opening raises and the run fails, which GitHub reports.

**The bot on the owner's machine.** A systemd user service, `~/.config/systemd/user/overflow-bot.service` (not in the repo), runs `pnpm --filter @overflow/bot start` from this folder as the demo wallet, with `POLL_MS=15000` and `/health` on port 8787. It starts at login and comes back 15 seconds after a crash, so steps go out within about 15 seconds whenever the machine is awake; the scheduled job is the backup. `systemctl --user status overflow-bot`, `journalctl --user -u overflow-bot -f`. To send a step from a browser in a test, stop both first (`systemctl --user stop overflow-bot` and `gh workflow disable demo.yml`), or the bots get there first; start both again after.

## Rules
- **Work on `main`.** `rebuild` was merged into it on Wed 30 Dec and stays at the merged commit, `8fcff7a`. Never delete, rename or move it, and never delete or move `docs/PROGRAM.md`: the owner's KYB form links to `docs/PROGRAM.md` on `rebuild`.
- **Commits are under the owner's name only.** No co-author lines and no AI tool names in commits, branches or pull requests. A local `commit-msg` hook in `.git/hooks` (not in the repo) refuses both. Never rewrite history or force-push.
- **Devnet and test tokens only.** The program is unaudited and holds other people's money. Do not add a mainnet config.
- Never print, commit or ask for a private key or seed phrase.
- Run `pnpm test` after any change to `programs/`, `packages/`, `apps/bot/` or `scripts/`. Rebuild first if Rust changed: tests load `target/deploy/overflow.so`.
- Do not edit `fixtures/`. `presale.so` and `presale.idl.json` are Meteora's (MIT).
- Funds may only ever reach a ranked raise or the route owner. Any new instruction needs a test that tries to send them elsewhere.
- Reuse `nextAction()` from `@overflow/client` in the bot and the web pages. Do not write a second copy of that logic.
- Keep to the roadmap's cut list. Suggest extras, do not build them.
- **Website design rule:** amber `#D8860B` only ever means the backer's own money. Everything else is ink, grey or porcelain. `docs/DESIGN.md` and the prototype it names win over anything else: depth, soft tinted shadows, light on glass and liquid, slight parallax and scroll-tied motion are allowed; neon, glows, stock icons, rows of identical cards and all-caps labels are not.

## Gotchas already hit
- **Program ID:** `FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa`. Its keypair is not in the repo: `target/deploy/overflow-keypair.json` is git-ignored and backed up at `~/.config/solana/overflow-program-FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa.json`. Upgrades need it and the deploy wallet (the upgrade authority). Do not delete it: if it is missing, `cargo build-sbf` writes a new random one, which is a different address.
- **Devnet only accepts SBPF v3 programs** (SIMD-0500, Agave 4.5). A build without `--arch v3` makes v0 and devnet rejects it with "Detected sbpf_version ... not enabled". Use `pnpm build:program`. The 3.1.10 CLI cannot read a v3 file ("invalid file header"), so deploy with the 4.5 CLI above. Keep 3.1.10 as the default: it builds the program.
- **Tests need LiteSVM 1.x** because 0.x cannot load a v3 program. 1.x takes `@solana/kit` addresses and transactions; `tests/harness.ts` converts the web3.js ones at the boundary.
- **The 4.5 CLI does not read the 3.1.10 config.** Without a signer it fails with "No default signer found": add `-k ~/.config/solana/id.json` to every `$S` command above. An upgrade shrinks the program's data account to the new size and returns the spare rent.
- **Public devnet RPC drops uploads** ("Max retries exceeded"). Write to a buffer with your own buffer keypair, as above, so a retry resumes. If an upload is abandoned, `solana program close <buffer>` returns its SOL. Deploying this program costs about 0.63 SOL.
- **Dependencies are pinned** in `Cargo.lock`. Solana's compiler (platform tools v1.54) is Rust 1.89, and it rejects crates that need newer Rust. Do not run a bare `cargo update`.
- **The interface files are kept by hand.** `target/idl/overflow.json` describes the program; `target/types/overflow.ts` is its typed copy for the old client in `scripts/`. The program no longer uses Anchor, so nothing regenerates them: change both with the program, then run `pnpm generate`. The generated client passes every address itself.
- **Meteora's IDL clashes with Codama:** its types `PresaleArgs` and `PresaleRegistryArgs` collide with names Codama makes. `packages/client/scripts/generate.mjs` renames them to `PresaleParams` and `PresaleRegistryParams`.
- **`fetchSysvarClock` is not in `@solana/kit`.** It comes from `@solana/sysvars`, at the same version as kit.
- **pnpm build scripts:** `allowBuilds` in `pnpm-workspace.yaml` lets esbuild build and denies the optional native add-ons that web3.js and spl-token bring. The warning "bigint: Failed to load bindings, pure JS will be used" comes from that and is harmless.
- **pnpm holds back new releases.** LiteSVM 1.6.6 and its platform packages are listed under `minimumReleaseAgeExclude`; without that a frozen install fails. Pin any other brand-new package the same way.
- **Errors are numbers only.** The program keeps the Anchor version's error numbers (6000 and up, plus Anchor's account-check codes) but does not log names. `errorName()` in `tests/harness.ts` maps them.
- **Per-buyer limit:** Meteora rejects a presale whose per-buyer maximum is above its cap. Oversubscribing 10x takes at least 10 buyers.
- **Chain time is not your clock.** Use `chainNow()`.
- **`cssMinify: false`** in `web/vite.config.ts` is deliberate. The CSS minifier reorders a font rule in `web/index.html` and the numbers turn into old-style figures.
- **Two Vercel projects, one address each.** `overflow-app` (root `apps/web`) is the new site: https://overflow-raise.vercel.app and https://overflow-app-nine.vercel.app. `overflow` (root `web/`, Vite preset) is the first site, deployed by pushing to `main`, and answers only at https://overflow-brown.vercel.app, as a backup. To put overflow-raise back on the first site, move the address back to `overflow` (its project id is `prj_BMLVYVTi0Y7EOe45HRrS1OgVt41g`); within a few seconds it serves that project's current production deploy (tried both ways on Wed 30 Dec): `vercel api /v1/projects/overflow-app/domains/overflow-raise.vercel.app/move -X POST -f projectId=prj_BMLVYVTi0Y7EOe45HRrS1OgVt41g --scope saksham-projects-1221`. The same call with `overflow` and `overflow-app` swapped, and `overflow-app`'s id (`prj_XwugkSgGUlTiHk704nQfYt63R69p`), moves it forward again.
- On Intel machines LiteSVM leaves bad floating-point state after a transaction. `settleFpu()` in `tests/harness.ts` handles it. Leave it in.
- **Do not reformat or upgrade the program before the hackathon ends** (owner's decision). The program source is not rustfmt-formatted, and the binary records line numbers for its error locations, so a reformat changes the bytes and they no longer match devnet. CI pins the hash of `target/deploy/overflow.so` and has no format check. Afterwards: format, rebuild, test and upgrade devnet together, then update the hash in `.github/workflows/ci.yml` and add `cargo fmt --check`.
- **Clippy on the host needs the curve maths.** Address derivation is a syscall on Solana but needs `solana-address`'s `curve25519` feature elsewhere. `programs/overflow/Cargo.toml` adds it for non-Solana targets only; the deployed binary is unchanged.
- **The secret scan flags public addresses** that follow the word "key". Check each finding by hand; add a known false one to `.gitleaksignore` by its fingerprint (commit:file:rule:line).
- **A wallet is only restored if it already lists the account.** `@solana/react` keeps the choice in localStorage but cannot reconnect; `Reconnect` in `apps/web/src/components/wallet.tsx` asks the wallet with `standard:connect` and `silent: true`.
- **The test-money endpoint's key** comes from `FAUCET_KEY` (the key file's JSON) or `FAUCET_KEY_FILE` (a path, for local runs in `apps/web/.env.local`, which is git-ignored). Without either it answers 503. On Vercel it is set on `overflow-app` only, for Production, as a sensitive variable: `vercel env add FAUCET_KEY --environment production --sensitive --project overflow-app --scope saksham-projects-1221 < ~/.config/solana/overflow-faucet.json`. Each new wallet takes up to $20,000 and 0.05 SOL; check the faucet's SOL (`C1oy…e79`) before a demo.
- **Deploy the new site from a clean checkout.** The repo folder holds git-ignored keys (`target/deploy/overflow-keypair.json`, `apps/web/.env.local`) and `vercel deploy` uploads the folder it runs in. Make a checkout of tracked files only (`git worktree add --detach ../overflow-preview HEAD`) and deploy from there: `vercel deploy --prod --scope saksham-projects-1221 --project overflow-app --yes --build-env ENABLE_EXPERIMENTAL_COREPACK=1` puts it live at https://overflow-raise.vercel.app and https://overflow-app-nine.vercel.app; without `--prod` it is a preview at its own address. The Vercel project `overflow-app` has root `apps/web` and Node 26. Link previews (Open Graph and X cards) name https://overflow-raise.vercel.app: `SITE_URL` in `apps/web/src/lib/share.ts`.
- **Picks must close in order.** The program refuses picks that do not close later than the one before (`LEGS_NOT_STAGGERED`), so Rank your raises orders them by closing time and leaves out raises closing within a minute.
