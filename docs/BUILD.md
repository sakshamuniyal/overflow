# Rebuild plan

The brief for rebuilding Overflow as a production-quality app, saved as given on Tue 29 Dec 2026, 7:43 PM IST. **A new session starts here:** read the brief, then the checklist and log at the bottom, and carry on from the first open item. Keep the checklist and log up to date as you go.

Work happens on the `rebuild` branch. `v0-anchor` tags the code as it was before the rebuild. `main` and the live site stay as they are until the owner approves the new one.

## The brief

Rebuild Overflow as a production-quality app. First save this whole message as docs/BUILD.md with a checklist, and keep it updated so any new session can continue from it.

RULES
- Devnet only. Never print or commit a private key. Never claim something works unless you ran it.
- Tag the current code v0-anchor. Work on a branch called rebuild. The live site stays as it is until I approve the new one.
- Look up current versions and docs before using a library. Don't rely on memory.
- Commit in small steps. Stop and ask me at every point marked ASK.

STEP 1. Get the address (tonight, by 9 PM IST)
- Deploy the existing Anchor program to devnet using the version this repo pins: anchor keys sync, anchor build, npm test, anchor deploy --provider.cluster devnet.
- It needs about 2.1 devnet SOL. If my wallet is short, give me its address and the amount for https://faucet.solana.com.
- Back up the program keypair outside the repo. We will upgrade this same address later.
- Give me the program ID and explorer link straight away.

STEP 2. Rewrite the program in Rust without Anchor
- Use Pinocchio (0.12 or newer) with its token, system and associated-token crates. Remove every Anchor dependency from the program.
- One file per instruction, plus state, errors, events, checks and the Meteora bridge. Keep unsafe code minimal and explained.
- Keep the behaviour identical: same 7 instructions, account order, instruction and account bytes (including the 8-byte discriminators), PDA seeds, error numbers from 6000, and event bytes.
- Replace by hand every check Anchor did for us:
  - signer, writable, account owner, discriminator and length
  - exact IDs for System, Token, Associated Token, Memo, Meteora's presale program and its authority
  - re-derive the route PDA from its stored owner, id and bump
  - the route vault is the route's own token account for the right mint
  - owner token accounts have the right mint and still belong to the route owner
  - reject duplicate writable accounts and unknown status bytes, and use checked maths
- Handle a route address that someone has already sent SOL to. Create the vault idempotently. Release account borrows before each CPI and re-read balances afterwards.
- Prove it:
  - All 20 existing program tests pass against the new binary. Only the test harness may change, and only to map error numbers to names.
  - Run thousands of random action sequences on the old and new binaries. State, balances and failures must match.
  - Add an attack test for every account of every instruction: wrong owner, missing signer, wrong address, duplicate.
- Upgrade the devnet program, then run one full demo where Raise A's refund rolls into Raise B. Give me the explorer links.
- If this isn't passing by Wed 30 Dec, 6 PM IST, run the demo on the deployed Anchor version so our entry is safe. Then carry on.

STEP 3. Clients and bot
- pnpm workspace: apps/web, apps/bot, packages/client, packages/math, programs/overflow, tests.
- Generate the TypeScript client from the program with Codama, on @solana/kit. Generate Meteora's client from fixtures/presale.idl.json. New code uses no Anchor packages and no web3.js v1.
- Move the exact bigint refund maths into packages/math and use it everywhere. Keep nextAction() as the only copy of that logic.
- Bot: retries, clear logs, a health check, safe to run twice at once.

STEP 4. Design
- Use the frontend-design skill. Start with a short design plan and one finished hero screen on desktop and phone. ASK me to approve it before building the rest.
- Feel: clean, minimal, classy. Generous space, excellent type, precise details.
- Keep the name, the logo in marketing/, and one rule: amber only ever means the backer's own money. These are already public. Everything else is open.
- Motion is part of the design:
  - One signature movement: money pouring from raise to raise like real liquid, driven by the real numbers.
  - A scroll story showing a refund going home today, then rolling on with Overflow.
  - Smooth page changes, rolling numbers, and small responses to what people do.
  - Nothing moves just for decoration. No scroll hijacking. 60 fps on a mid-range phone. A calm version for reduced motion.
- Avoid glows, gradients, neon, coin graphics, rows of identical cards and fade-up on every section.

STEP 5. Web app (Next.js, React 19, TypeScript, Tailwind 4, @solana/kit, @solana/react, Wallet Standard)
- Landing page with the simulator, story, how it works, honest progress and questions.
- Raises: live devnet raises with cap, amount in and time left.
- New route: pick and rank up to 3 raises by drag or keyboard, then deposit with one signature.
- My route: where the money is, what happens next, explorer links, Stop and Claim.
- Test money: a rate-limited server endpoint. Its key lives only in Vercel's environment settings.
- Design every state: no wallet, wrong network, no funds, pending, rejected, failed, network down, empty.
- Show "Devnet, test money only" on every app page. Follow the "Safe to say" list in docs/PITCH.md.

STEP 6. Finish
- GitHub Actions: Rust format and lint, program tests, typecheck, web build, a browser test of the full route, and a secret scan.
- Check keyboard use, contrast, phone layout and loading speed. Fix what fails.
- Deploy a Vercel preview and send me the link. ASK before merging to main or changing the live site. Keep both current addresses working.
- Update README, docs/DEVELOPMENT.md and docs, including known limits and "unaudited".

DEADLINES (IST)
- Wed 30 Dec, 6 PM: a refund has rolled on devnet
- Thu 31 Dec, 2 PM: no new features, only fixes
- Thu 31 Dec, 5 PM: live and ready to submit
If time runs short, cut in this order: bot hosting, page transitions, the scroll story. Never cut security checks or tests.

Start with Step 1 now.

## Checklist

Tick an item only after running it and seeing it pass. **ASK** marks a point where work stops until the owner approves.

### Setup
- [x] Tag the pre-rebuild code `v0-anchor` (commit `eced553`) and work on branch `rebuild`
- [x] Save this brief as `docs/BUILD.md`

### Step 1: devnet address (by Tue 29 Dec, 9 PM IST)
- [x] Install Anchor CLI 0.31.1, the version `Anchor.toml` pins
- [x] `anchor keys sync`: new program ID in `lib.rs`, `Anchor.toml` and the IDL
- [x] Build: `npm run build:program` (SBPF v3; a plain `anchor build` makes v0, which devnet refuses)
- [x] `npm test` passes: 26 of 26, on the v3 binary, with LiteSVM 1.6.6
- [x] Devnet SOL: the deploy cost about 0.63 SOL; 4.36 SOL left
- [x] Deployed to devnet with the Agave 4.5.2 CLI (`anchor deploy` cannot send a v3 file); on-chain bytes match the tested file
- [x] Program keypair backed up outside the repo (later upgrades reuse this address)
- [x] Program ID and explorer link sent to the owner

### Step 2: program in Rust without Anchor (devnet roll by Wed 30 Dec, 6 PM IST)
- [x] Look up current Pinocchio (0.12+), pinocchio-token, -system and -associated-token-account versions and docs
- [x] New program crate with no Anchor dependency: one file per instruction, plus state, errors, events, checks and the Meteora bridge; minimal, explained `unsafe`
- [x] Byte-identical interface: 7 instructions, account order, 8-byte discriminators, account data, PDA seeds, error numbers from 6000, event bytes
- [x] Hand-written checks: signer, writable, owner, discriminator, length
- [x] Exact IDs: System, Token, Associated Token, Memo, Meteora presale program and its authority
- [x] Route PDA re-derived from stored owner, id and bump
- [x] Route vault is the route's own token account for the right mint
- [x] Owner token accounts have the right mint and belong to the route owner
- [x] Duplicate writable accounts and unknown status bytes rejected; checked maths throughout
- [x] Route address pre-funded with SOL still works; vault created idempotently; borrows released before each CPI; balances re-read after
- [x] All 20 existing program tests pass against the new binary (harness change only to map error numbers to names)
- [x] Differential test: thousands of random action sequences, old vs new binary; state, balances and failures match (2,000 sequences, 59,954 transactions on each)
- [x] Attack test for every account of every instruction: wrong owner, missing signer, wrong address, duplicate
- [x] Escrow hole the attack tests found (also in the deployed Anchor version) fixed and tested
- [x] Upgrade the devnet program at the same address (Tue 29 Dec, 10:07 PM; bytes on chain match the tested build)
- [x] Full devnet demo: Raise A's refund rolls into Raise B; explorer links sent (Tue 29 Dec, 10:10–10:15 PM, two bots at once)
- [x] Fallback if not passing by Wed 30 Dec, 6 PM: run the demo on the deployed Anchor program first, then carry on. Done early, Tue 29 Dec 8:32 PM (see log)

### Step 3: clients and bot
- [x] pnpm workspace: `apps/bot`, `packages/client`, `packages/math`, `tests`; `programs/overflow` stays a Cargo crate. `apps/web` joined in Step 4; the old `web/` keeps npm until the new site replaces it
- [x] Codama client on `@solana/kit` from the program; Meteora client from `fixtures/presale.idl.json`
- [x] No Anchor packages and no web3.js v1 in new code (none in the dependency tree of `packages/*` or `apps/bot` either). The tests and `scripts/demo-setup.ts` still use them; every test instruction is built with the new client
- [x] Exact bigint refund maths in `packages/math`, used everywhere; `nextAction()` stays the only copy of that logic
- [x] Bot: retries, clear logs, health check, safe to run twice at once

### Step 4: design
- [x] Short design plan (frontend-design skill): `docs/DESIGN.md`
- [x] One finished hero screen on desktop and phone: `apps/web`, screenshots in `docs/design/`
- [x] **ASK:** owner approves the plan and hero before anything else is built (approved Wed 30 Dec with changes: figures beside each vessel on a phone, a dish for home, settled path lines, streams outside the rim, the 900 px fold, "Rank your raises" and "My picks"; all made)
- [x] Signature movement: money pouring raise to raise, driven by the real numbers
- [ ] Scroll story: refund going home today, then rolling on with Overflow
- [ ] Page changes, rolling numbers, small responses to input; calm reduced-motion version; 60 fps on a mid-range phone

### Step 5: web app (Next.js, React 19, TypeScript, Tailwind 4, @solana/kit, @solana/react, Wallet Standard)
- [x] Landing: simulator, story, how it works, honest progress, questions (the simulator runs on `simulate()`; the new answer on the earlier test version's bug is under "Can Overflow take my money?")
- [x] Raises: live devnet raises with cap, amount in, time left (test raises from `pnpm --filter @overflow/bot showcase`)
- [x] New route ("Rank your raises"): pick up to 3 raises by keyboard or pointer, deposit with one signature. No dragging: the program requires each pick to close after the one before, so the closing order is the only order a refund can roll in, and the page sets it
- [x] My route ("My picks"): where the money is, what happens next (from `nextAction()`), explorer links, a button for the next step, Stop and Claim. Stop and Claim both sent from a browser (3:20 AM and 4:44 AM)
- [x] Test money endpoint, rate-limited: `FAUCET_KEY` on the `overflow-app` Vercel project (Production, sensitive; owner's yes), faucet topped up to 2 devnet SOL, tested on the deployed site with a brand-new wallet
- [x] Every state designed: no wallet, wrong network, no funds, pending, rejected, failed, network down, empty (`apps/web/e2e/states.mjs` checks five of them in a browser)
- [x] "Devnet, test money only" on every app page; copy follows "Safe to say" in `docs/PITCH.md`

### Step 6: finish (features frozen Thu 31 Dec, 2 PM; live by 5 PM)
- [x] GitHub Actions: Rust format and lint, program tests, typecheck, web build, browser test of the full route, secret scan. All in `.github/workflows/ci.yml` and green, with two left out by the owner's decision: the format check waits until after the hackathon (a reformat changes the deployed bytes), and the browser test job stays skipped without an `E2E_WALLET_KEY` secret
- [x] Keyboard, contrast, phone layout and loading speed checked; failures fixed (the phone header wrapped below 390 px with a wallet connected)
- [x] Vercel preview deployed, link sent: https://overflow-app-nine.vercel.app (its own Vercel project, `overflow-app`, root `apps/web`; the live project is untouched)
- [x] **ASK:** owner approves before merging to `main` or changing the live site; both current addresses keep working (approved Wed 30 Dec for one address: https://overflow-raise.vercel.app moved to the new site, https://overflow-brown.vercel.app kept on the first, nothing merged to `main`)
- [x] README, docs/DEVELOPMENT.md and docs updated, with known limits and "unaudited" (README rewritten for this branch, with the `v0-anchor` warning kept)

If time runs short, cut in this order: bot hosting, page transitions, the scroll story. Never cut security checks or tests.

## Log
Newest last. Facts only: what ran and what it showed.

- **Tue 29 Dec, 7:43 PM IST.** Started Step 1. Solana CLI 3.1.10 and avm 1.1.2 present; Anchor 0.31.1 was not installed. Deploy wallet (`~/.config/solana/id.json`) holds 5 devnet SOL. No program keypair existed yet in `target/deploy/`.
- **7:45 PM.** `avm install 0.31.1` done (it also made 0.31.1 the global default; switched back with `avm use 1.1.2`, and the repo still resolves 0.31.1 from `Anchor.toml`). **Side effect:** the first `anchor` command in the repo downloaded Solana 2.1.0 and made it the active Solana CLI (was 3.1.10). Anchor 0.31.1 does this on every run here. Restore with `agave-install init 3.1.10` when not building the Anchor program.
- **7:47 PM.** `anchor keys sync`: new program ID **`FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa`** (updated `lib.rs` and `Anchor.toml`). Program keypair backed up to `~/.config/solana/overflow-program-FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa.json` (mode 600, identical to `target/deploy/overflow-keypair.json`, which git ignores). Upgrades must use this keypair's address.
- **7:49 PM.** First `anchor build` failed: Solana 2.1.0's compiler is Rust 1.79, but the `overflow` crate needs Rust 1.84 (and `indexmap`, `proc-macro-crate` need 1.82). Fixed by pinning `solana_version = "3.1.10"` in `Anchor.toml` (its tools, platform-tools v1.52, are Rust 1.89). This also stops Anchor switching the Solana CLI to 2.1.0: it now selects 3.1.10, the version that was installed.
- **For Step 2:** crates.io on 29 Dec: `pinocchio` 0.12.0, `pinocchio-token` 0.9.0, `pinocchio-system` 0.7.1, `pinocchio-associated-token-account` 0.6.0, `pinocchio-memo` 0.5.0. They need Rust 1.89+, newer than Solana 2.1.0's compiler, so the new program builds with the Solana 3.1.10 tools.
- **About 7:55 PM.** `anchor deploy` wrote the buffer, then devnet refused the program: "Detected sbpf_version required by the executable which are not enabled". Devnet runs Agave 4.5.2 and enforces SIMD-0500: new deploys and upgrades must be SBPF v3. The build was v0 (ELF machine 0x107, flags 0). Closed the leftover buffer and got its SOL back.
- **About 8:00 PM.** v3 build: `anchor build --no-idl -- --tools-version v1.54 --arch v3` (default tools v1.52 fail with "can't find crate for `core`" under `--arch v3`; `--no-idl` because the IDL step rejects these flags). Result: 245,704 bytes, ELF machine "Linux BPF", flags 0x3. LiteSVM 0.3.3 and 0.8.0 cannot load it with any feature set ("invalid account data for instruction"); LiteSVM 1.6.6 can.
- **8:02 PM.** Moved the tests to LiteSVM 1.6.6 and `@solana/kit` 8.7.0. Only `tests/harness.ts` changed: addresses become kit strings and each signed web3.js transaction is decoded into a kit transaction. `npm test`: 26 of 26 pass on the v3 binary; `npm run typecheck` clean. Commit `77f2575`.
- **8:04 PM.** The 3.1.10 CLI cannot read a v3 file ("Failed to parse ELF file: invalid file header"), even with `--skip-feature-verify`. Installed the Agave 4.5.2 CLI in its own folder (`~/.local/share/solana/agave-4.5.2`); the default CLI stays 3.1.10.
- **8:06 PM.** First 4.5.2 upload failed on the public RPC ("Max retries exceeded"); closed that buffer. Wrote a new buffer with a throwaway buffer keypair (`write-buffer`, first try), then `program deploy --buffer`.
- **8:07 PM. Deployed.** Program **`FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa`**, slot 538420336, signature `2VYk91raFDotAu7FC1VAJKqaysJS1JW9oShyQFEkKEAcfhUvtXmJnL2TBsFeg7P99Lsmrirnbp7hdxKHmffE2jy`. Upgrade authority: the deploy wallet `5hB4WPL4v5nrdFPLKkALpLjZ2DjzghRQo4qdxexMjyB7`. `solana program dump` of the deployed program is byte-identical to `target/deploy/overflow.so` (sha256 `d40458c2…`). Explorer: https://explorer.solana.com/address/FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa?cluster=devnet
- **8:09 PM.** `npm run build:program` (now the v3 command) rebuilds a byte-identical file. **For Step 2:** the Pinocchio program must also build as SBPF v3, and the upgrade must be sent with the 4.5 CLI. Nothing has run against the devnet program yet.
- **8:20 PM. History rewritten** (owner's request). Backup of every ref first: `~/overflow-backup.bundle`. `git filter-repo` over `main`, `rebuild` and `v0-anchor`: assistant credit lines removed from commit messages, the notes file renamed to `docs/DEVELOPMENT.md` in every commit (mentions updated), one meta tag removed from `web/index.html`. Scan afterwards: no match in any message, tag, ref, filename, file or author. `programs/`, `client/`, `tests/`, `fixtures/` identical to the backup on both branches. `npm test` 26 of 26; a fresh `npm run build:program` is byte-identical to the devnet program. Force-pushed `main` (lease on old `91c9ef5`; new `eced553`), pushed `rebuild` and `v0-anchor`. Both site addresses return 200 with the new build. All commit IDs before this entry changed; the ones above are updated.
- **8:21 PM.** Devnet demo, first try: `npm run demo:setup` stopped on the public RPC's rate limit (HTTP 429 "Too many requests for a specific RPC call") while creating the raises, before any Overflow instruction ran. Retried unchanged at 8:23 PM: passed.
- **8:24–8:32 PM. Devnet demo on the deployed Anchor program: Raise A's refund reached Raise B.** Read back from the chain afterwards:
  - Deposit (open route with $20,000 and enter Raise A): https://explorer.solana.com/tx/2234dQvQ3KrNKjyzUg3hx5R8r8UtkTdb33bpTyPA7DQWWmakaQ3JtvVx9idMmipR1MUpWt5u5ZMeXZWmFkZ72sb3?cluster=devnet
  - Roll (Raise A's refund of $18,039.215686 collected and deposited into Raise B in one transaction): https://explorer.solana.com/tx/3v7qa8SN1roK2rssg3Dr4Ecb5aRjTfGhdBBMSnB4S9zpkfCnyLS2CSMjnApBUEAc7aJ1hptwew5rkzHJbq16zBwn?cluster=devnet
  - Raise B closed 16% over its cap; roll: https://explorer.solana.com/tx/G73s21KqL7ruA4Awnrnaub2BEDVGb48HZci78tBTYHqGvNHzXdmejCADRRBZcKZ6axPJv8Q1LzAHcF8b1ExWbd1?cluster=devnet
  - Final return (sweep of $2,498.675145 to the owner's wallet): https://explorer.solana.com/tx/2m9ZvsrMxcoePip6fMi3w6jL9RR2nkbUKUAjKGZmXnsZwVvR37FxhVsQzdUvrpkYKLh5mRGmnsymGaRLSBvXHipV?cluster=devnet
  - Token claims: https://explorer.solana.com/tx/5xghqSsZcHvMQixEV6hx3r8SCFfmCpBRAxc51dX9y9QQVg5u4b6XgfZiWVxhLNNePC2aqPpp8tF2WNVU3SqmurY6?cluster=devnet and https://explorer.solana.com/tx/tSM4GzaEqdF2jZxYrgRb4ZzfGnFYuYwLpxFWALvkZV2exGWqJ7nN7HkeFbi8rXSB9Q8AqZvro77hW7jV5wxJDoS?cluster=devnet
  - Route `CQrA9pqB4wQDiTTnEr22UXofJfZJXm6QGRz5aN6Em2bq`: leg A settled (in $20,000, back $18,039.215686), leg B settled (in $18,039.215686, back $2,498.675145), vault $0. Raise B's total was $58,039.22 against a $50,000 minimum; without the refund it had $40,000 and would have failed. Test tokens on devnet; the raises were staged by `demo:setup`, not real.
- **8:54 PM. Step 2: Pinocchio rewrite** (commit `195ba96`). Pinocchio 0.12.0, pinocchio-token 0.9.0, pinocchio-system 0.7.1, pinocchio-associated-token-account 0.6.0; no Anchor crate left in `Cargo.lock`. Built SBPF v3 with `npm run build:program` (now `cargo build-sbf ... --tools-version v1.54 --arch v3`): 66,928 bytes against Anchor's 245,704, and the build leaves `target/deploy/overflow-keypair.json` unchanged. All 20 program tests (26 in all) pass on the new binary; only `tests/harness.ts` changed, to map error numbers to names. The deployed Anchor binary is kept as `tests/reference/overflow-anchor.so` to compare against.
- **About 9:00–9:15 PM.** Comparison test (`tests/differential.test.ts`), 60 sequences, 1,827 transactions on each binary: same outcome, events and account bytes everywhere, apart from DuplicateAccount refusals. It found one other difference: `open_route` with a wrong, empty vault failed inside the runtime on Anchor (MissingAccount) and inside the token program on the new build. The new build now checks the address first and returns 3014, the error a wrong vault that exists already gets (commit `e055902`).
- **About 9:15 PM. Security hole found, in the deployed Anchor version too.** The attack test (`tests/attacks.test.ts`) showed `enter_leg` accepts any escrow. Meteora's deposit credits whichever escrow it is given, so anyone cranking a route could pass an escrow of their own and buy with the route's money. Reproduced on both binaries in LiteSVM: the stranger's escrow went from $1,000 to $21,000 and the route vault to $0. Not tried on devnet. Fixed in the new build (commit `efd9073`): `enter_leg`, `roll`, `stop` and `claim` require the route's own escrow address (seeds `escrow`, presale, route, 0) and fail with NotAnEscrow (6001). A test runs the theft on both binaries: the old one allows it, the new one refuses it and the honest call then works.
- **9:22 PM.** Attack test passes on all 7 instructions: 719 attacks refused (244 of them as DuplicateAccount), each leaving every tracked account unchanged; 10 calls from the 9 harmless combinations listed with reasons were allowed. New tests for a route whose address already holds SOL (900,000 lamports is topped up to the 965,625 rent minimum; 1,000,000 is kept) and whose vault already exists with tokens. `npm test`: 38 of 38 in about 12 s. Roll plus enter: 121,073 compute units (Anchor: 137,726). Binary sha256 `015fe71c…`, 68,008 bytes.
- **9:46 PM. Step 3: workspace, client, maths, bot** (commits `d4171d6` to `fb74df1`). pnpm 12.31.0 workspace; lockfile imported from the npm one, so the versions did not move. `packages/client` is generated by Codama 1.11.1 (`@codama/nodes-from-anchor` 1.5.7, `@codama/renderers-js` 2.9.1) on `@solana/kit` 8.7.0, from `target/idl/overflow.json` and Meteora's IDL; running `pnpm generate` again gives the same files. `nextAction()` moved there in bigint, with no change to its logic; the refund maths moved to `packages/math`. Every test instruction is now built with the new client: 38 of 38 pass, with the same attack counts as before. `apps/bot` replaces `scripts/crank.ts`: simulates every call before sending, retries rate limits and network errors with backoff, rebuilds a transaction whose blockhash expired, logs plain lines or JSON, answers `GET /health`, refuses mainnet.
- **9:47–9:49 PM. Two bots at once on a local chain** (Agave 4.5.2 test validator with Meteora's program and the new build). Both watched the same route. Bot 1 rolled Raise A into Raise B; bot 2's identical call was refused in simulation (WRONG_PRESALE, the leg had moved on) and sent nothing. Bot 2 rolled Raise B's refund; bot 1 swept $2,498.675145 home. Both claimed: the two `claim leg 1` calls were the same transaction and landed once; of the two `claim leg 0` calls the first moved the tokens and the second moved nothing. Both exited with every route finished.
- **9:55 PM.** Old crank deleted; the old Anchor client moved to `scripts/anchor-client.ts`, for `demo-setup` only, without `nextAction()` (commit `1842ca9`). `demo:setup` still runs on the local chain. With `A_SECONDS=60` Meteora refused a raise ("Invalid presale info"); 75 passed. Likely cause: the script reads the time before making the mints, so less than Meteora's 60-second minimum was left. The docs now say 75.
- **10:07 PM. Devnet program upgraded to the Pinocchio build**, at the same address. Buffer `FUXRoX…` checked byte for byte against `target/deploy/overflow.so` before going live, then `solana program upgrade` with the 4.5.2 CLI: https://explorer.solana.com/tx/3FmXxFdnZwE7RHw9pBT75hnSsZSwPnazqToZhxadsohdVk2jDxbafXCFAo2z5Djioc7czrkByysM6VSXeRGJyxf5?cluster=devnet. Read back from devnet: 68,008 bytes, identical to the tested file (sha256 `015fe71c…`). The upgrade shrank the program's data account from 245,704 bytes and closed the buffer; the wallet went from 4.14 to 4.77 SOL. The escrow hole is now closed on devnet too.
- **10:10–10:15 PM. Devnet demo on the Pinocchio build: Raise A's refund reached Raise B.** `demo:setup` hit the public RPC's rate limit twice (HTTP 429, before any Overflow instruction) and passed on the third try. Then two copies of the new bot ran at once (`ONCE=1`). Read back from the chain:
  - Deposit ($20,000 into Raise A): https://explorer.solana.com/tx/VpmdvxFmoZwhVSbRqn6PY4EDore9X9Ygt3kjSbtHi6fuLQ9sLXkJ1LReJ6vrRqVLypJgSHfLVA6qZrcbaKCm4sx?cluster=devnet
  - Roll (Raise A's refund of $18,039.215686 taken out and deposited into Raise B, one transaction; Raise B's vault went from $40,000 to $58,039.215686): https://explorer.solana.com/tx/5i71DBg7etBmT6Rs49Xy8EZEUDVH4Qrw7xURaEaVd9nHnbWcV21wPsM3BcjhQLrMBhJbUcndj5jgQcDwFGTYZhLf?cluster=devnet
  - Raise B closed 16% over its cap; roll of its refund, $2,498.675145, into the route's vault: https://explorer.solana.com/tx/5msd6Ng1zEHtJKiV9K599FQPkYdsQea9aV5J4x1PVxStiH5mMrEsfjLo8mC3LuJf4iyGyx8T7ytTiFiftGXLVNeZ?cluster=devnet
  - Final return ($2,498.675145 to the owner's wallet): https://explorer.solana.com/tx/5jF3oiVp3CS4eaMojR8BaGFR4MfqaxNxhVqFLsNMNsBK73PJXAF5UBwwUDhUReYYhCMa7cy4VpZ3fhJZqDjxyxbe?cluster=devnet
  - Route `5UXUwFctkK5RT5MjHJ1swehMjpHQsLtct5RS5Gy3sqK5`: leg A settled (in $20,000, back $18,039.215686), leg B settled (in $18,039.215686, back $2,498.675145), vault $0. The same amounts as the Anchor demo and as the tests. Raise B's total was $58,039.22 against a $50,000 minimum; without the refund it had $40,000 and would have failed. Test tokens; the raises were staged by `demo:setup`.
  - The two bots: for the first roll, one sent it and the other's simulation was refused (WRONG_PRESALE), costing nothing. For the second roll both simulated in the same moment; the second landed and the program refused it (WRONG_LEG_STATUS, https://explorer.solana.com/tx/3k5CARbrgtUE6AvvADuxeSuhZMmzYRM1Hia3RtNJJahzi3nkEDT3eCEvMBwp8QCGJjibqL6sPfkWQ5XvdG62ZvCc?cluster=devnet): a fee, no money moved. Both swept in the same slot; one moved the $2,498.675145, the other found the vault empty and moved nothing. Both claimed each leg; the repeats moved nothing.
- **10:19 PM. Bot made cheaper to run twice** (commit `e5fd71a`): every read is at "confirmed", the level its simulation uses; a claim is sent only if the simulation shows the backer's token balance going up; the random pause before sending is up to 2 s. Checked on the local chain (claims of a claimed route skipped; an uncranked route rolled, skipped its closed second raise, swept $18,039.22 home and claimed) and on devnet (all four claims of the two finished routes skipped, no fees). Two bots acting in the same second can still both pay a fee; the program refuses the second.
- **10:35 PM. Step 4: design plan and hero.** Plan in `docs/DESIGN.md`. Hero built in `apps/web` with Next.js 16.5.3, React 19.3.1 and Tailwind 4.3.5; the pour is driven by `simulate()` on the devnet run's numbers. Production build served and screenshotted on desktop, tablet and phone, with and without reduced motion. Waiting for the owner's approval before building anything else.
- **10:40 PM. Comparison test, 2,000 sequences** (seeds 1 to 2,000, 40 steps each, on the pinned `015fe71c…` binary; two runs of 1,000, about 20 minutes each). 59,954 transactions on each build: 17,599 succeeded on both and 41,816 failed on both with the same error, with identical state, balances and events; 67 failed on both with the known `open_route` difference; 455 failed on both, the new build refusing earlier with its own check (445 DuplicateAccount, 10 NotAnEscrow). 17 were accepted by the old build and refused by the new one, all as DuplicateAccount: account lists where one slot held another account of the same call, in a slot that path never reads (for example `stop` with the escrow replaced by the route or the quote vault). No honest call sends those. The test ends a sequence there and passes.
- **Wed 30 Dec, 1:45 AM. Hero approved, changes made** (commits `c8c0a2c`, `f6025cd`, `94a29c5`). The owner's `docs/DESIGN.md` is committed as given. Visible names are now "Rank your raises" and "My picks"; "route" stays in code and URLs. The figures sit beside each vessel on a phone too: two drawings of the same pour, chosen by the figure's width. Each overflow arches over its wall's top and falls outside the rim; money that comes home fills a shallow dish; a deep amber line stays along each stream's path. Checked in headless Chromium: at 1440 × 900 and 1440 × 780 the headline, button, drawing, caption and control are all on screen; no figures overlap from 360 to 1440 px wide; sampled every millisecond, the figures only rise and end on the devnet amounts. Screenshots in `docs/design/`.
- **1:50 AM. README on `main`** (approved exception, `5d53850`, README only): the devnet program ID, the roll on the explorer, a pointer to `rebuild`, and a warning that the Anchor version on `main` and at `v0-anchor` has the escrow bug and must not be deployed.
- **2:10 AM. Step 5: test raises and the web app** (commits `33dc1cc` to `8ad1be7`).
  - Test money on devnet: a test-dollar token `FQwaGM3ZqrZcAfRm8bMReijZ8GAKZo2PRfVaWUq5kZRA` (6 decimals) whose mint authority is a new faucet key, `C1oyqFSAfJyhxz5ahyBgn5JF8n5RQ6ox1f1LAgUb7e79` (key file `~/.config/solana/overflow-faucet.json`, outside the repo). The deploy wallet sent the faucet 0.5 devnet SOL to hand out. Addresses in `packages/client/src/devnet.ts`.
  - `pnpm --filter @overflow/bot showcase raises` opens a batch of pro rata raises on Meteora's program, made by the deploy wallet and priced in test dollars, taking turns between hot (cap $25,000, four made-up backers at $25,000 each) and quiet ($40,000 of a $50,000 minimum). First batch: Raise 1 `uLVBjzw7jxtYR4QgzR4ymGPRKsPvQVfJUKC53DmHh2b` closes Wed 30 Dec 4:42 AM IST, Raise 2 `6DAhee8QXPFbbXTe6TC4NfJ35hg1AKvYjURWwCxAhJ9F` closes 2:42 PM. Cost 0.0158 SOL for both: devnet rent is lower than estimated (3.6 million lamports for a 1,272-byte presale).
  - The step from `nextAction()` to instructions moved into the client (`stepInstructions`), so the bot and the web pages send the same thing; the bot ran once on devnet afterwards and found both demo routes finished.
  - Web app: Raises, Rank your raises, My picks and `/api/test-money`, on @solana/kit 8.7.0, @solana/react 8.7.0 and Wallet Standard (@wallet-standard/react 1.0.3). Every transaction is simulated before the wallet is asked, signed in the wallet, then sent through our own RPC and watched. The home page has its sections back: the story, how it works, a simulator on `simulate()`, progress and questions.
  - Browser tests in headless Chromium with a Wallet Standard test wallet and a throwaway key: `apps/web/e2e/full-route.mjs` got $20,000 and 0.05 SOL from the test-money endpoint, picked Raises 1 and 2, deposited $1,000 with one signature, and found the picks on My picks after a reload. `apps/web/e2e/states.mjs` passes: no wallet, wrong network, too little test money, a refused signature, devnet blocked.
- **2:30 AM. Step 6: checks, CI and docs.**
  - Program lint: `cargo clippy -D warnings` is clean. Off Solana, address derivation needs `solana-address`'s curve maths, added for non-Solana targets only; `should_implement_trait` is allowed in `Cargo.toml`, not in the source. The binary is still `015fe71c…`, the bytes on devnet, and `pnpm test` passes (38).
  - Format: `cargo fmt --check` fails; the source was never rustfmt-formatted. Formatting moves lines, the binary records line numbers for error locations, and the rebuilt binary became `c2ed0a01…`. Held back, so the tested build stays the deployed one.
  - CI (`.github/workflows/ci.yml`): program lint and the devnet hash, tests, typecheck, web build, secret scan, and the browser tests on devnet when `E2E_WALLET_KEY` is set. First runs green; the full-history secret scan found one false finding (the faucet's public address after the word "key"), now in `.gitleaksignore`, then 43 commits clean.
  - Keyboard: a skip link, a visible focus ring on every stop and a logical order on all four pages; every control has a name; one `h1` each. Contrast on porcelain: ink 14.6:1, slate 5.6:1, deep amber 5.6:1; plain amber and pewter only fill shapes inside ink outlines. Phones: no sideways scroll at 390 or 320 px, no text under 14 px. The header wrapped with a wallet connected; it now stays on one line from 360 px. Loading: 210 to 245 KB per page, fonts included.
- **2:50 AM. Stop sent from a browser; paused for a live-site fix.**
  - Stop works on chain: $500 taken out of Raise 2 and back in the test wallet ([3oDAN1Lb…](https://explorer.solana.com/tx/3oDAN1Lbn1eyZVSb6P89xhRHzyUi1NrBShVgYUj1LsjDL6HFn1SXbxCk8hnSD46jTcRTjW7h73Qabdd1Eb6STSjz?cluster=devnet)). The open My picks page did not show it until reloaded. Two causes, both fixed in the commit below but not yet rechecked: `refresh()` skipped its read while the tab was hidden (now forced), and headless Chromium marks a page hidden after about 4 s (the browser helper now turns on focus emulation). Every devnet request now gives up after 20 s, so a stalled one cannot hold a page on "Reading…".
  - **Resume here.** (1) Recheck the open-page refresh: with one page on My picks, deposit from another; the new card must appear within 10 s without a reload. (2) Stop the two open $100 picks in Raise 2 (test wallet `GsHh…Lbyz`) from My picks and see each card turn to "Finished" without a reload. (3) After Raise 1 closes at 4:42 AM and the bot rolls the $1,000 picks, send Claim from a browser (two routes now: the test wallet `GsHh…Lbyz` and the new wallet `EYFu…aaA`). (4) Then the rest of Step 6: the hero line in `apps/web/src/app/page.tsx` and `layout.tsx` and the sketch in `docs/DESIGN.md` ("When one is oversubscribed, your refund rolls into your next pick…"); dump Meteora's live presale program from devnet, keep it beside `fixtures/presale.so`, run the 38 tests and the fuzz test against it, and update "Known limits"; then the Vercel preview (ASK first about the project and the test-money key). Still open: the format check (needs a devnet upgrade, ASK) and the `E2E_WALLET_KEY` secret.
- **2:55 AM. Live-site text fixed on `main`; the hero line changed here; Meteora's live build tested; preview deployed.**
  - `main` (`754a8e4`, approved, `web/index.html` and `docs/DEVELOPMENT.md` only, from a separate worktree): "When one is oversubscribed, your refund rolls into your next pick by itself." in the description, the link preview and under the headline; the test network row Done, with the roll's transaction; "38 tests pass"; "Run on Solana’s test network with test money". Checked on both live addresses at 1440 and 390 px.
  - Here (`7319e41`): the same line in the hero, the page description and the sketch in `docs/DESIGN.md`; the hero still fits above 780 px at 1440 wide.
  - Meteora's program on devnet is not `fixtures/presale.so`: same size, 413,731 bytes differ, and it has an instruction the fixture lacks (`CloseMerkleRootConfig`). Mainnet runs the same code as devnet (identical ELF, sha256 `d12c94d2…`). The devnet dump is `tests/reference/presale-devnet.so`; `PRESALE_SO` chooses the binary, `pnpm test:live` runs the 38 tests on it: all pass. CI now runs them on both builds. The 2,000-sequence fuzz run on the live build: see 3:15 AM.
  - Preview: a new Vercel project, `overflow-app` (root `apps/web`, Node 26), deployed from a clean checkout so no git-ignored key could upload. Vercel made its first deploy production: https://overflow-app-nine.vercel.app. Every page answers; the state checks and My picks pass in a browser against it; `/api/test-money` answers 503 until the key is set (ASK).
- **3:08 AM. The test-money key in place (owner's yes).** The key file's address is `C1oyqFSAfJyhxz5ahyBgn5JF8n5RQ6ox1f1LAgUb7e79`, not the deploy wallet. The deploy wallet sent the faucet 1.550759475 devnet SOL, to 2 SOL ([5aYmZLrs…](https://explorer.solana.com/tx/5aYmZLrs9TPPdN33LDko4eDWPhV8JpFNqomhPTA8KmhfD5rRh4jsyUjWXimpWRhgrw8GTAzBFqkqRcSQwzhtmWWG?cluster=devnet)); the deploy wallet keeps 2.64. `FAUCET_KEY` added to `overflow-app` only, Production, sensitive, piped from the key file, never printed. Redeployed (`da92b25`). The full route on https://overflow-app-nine.vercel.app with a brand-new wallet (`EYFuEDZv…`, 0 SOL): "Get test money" sent $20,000 and 0.05 SOL, then $1,000 went into Raise 1 with one signature and My picks showed it. Owner's decisions: no format check and no program change before the hackathon ends; no `E2E_WALLET_KEY` for now.
- **3:15 AM. Fuzz run on Meteora's live build** (`PRESALE_SO=tests/reference/presale-devnet.so`, seeds 1 to 2,000, 40 steps each, two runs of 1,000, about 21 minutes each; both pass). Every count equals the run on the fixture: 59,954 transactions on each build (30,050 + 29,904); 17,599 succeeded on both and 41,816 failed on both with the same error, with identical state, balances and events; 67 failed on both with the known `open_route` difference; 445 DuplicateAccount and 10 NotAnEscrow refusals by the new build's own checks; 17 accepted by the old build and refused by the new one, all DuplicateAccount. No sequence differs beyond those designed refusals.
- **3:20 AM. My picks refresh rechecked** on https://overflow-app-nine.vercel.app, with no reloads: two pages on the test wallet, page A stopping each of the two open $100 picks. A showed "Finished. $100.00 came back to you." 12 s after signing each time; B, open on My picks throughout, followed within 12 and 17 s. The wallet went from $18,800 to $19,000. Stop from a browser now passes end to end.
- **4:44 AM. Roll and Claim from a browser** on https://overflow-app-nine.vercel.app, with no bot running. Raise 1 (hot) closed at 4:42 AM. On My picks, the test wallet's $1,000 picks of 1:59 AM showed "Move it into Raise 2 now"; one signature collected the refund and put $754.90 into Raise 2 ([55QUrqGR…](https://explorer.solana.com/tx/55QUrqGRameFyt7X4TnZvDfEcTFWrVBnCZPk2fEicacQQFDViA2i9avCQyBXL6ttmSjFoKy8sMyVxNP8XQur2DSu?cluster=devnet)). With no reload, "Claim the tokens Raise 1 sold you" appeared; one signature claimed them ([2kwYkkTX…](https://explorer.solana.com/tx/2kwYkkTXcxQh7HkTd2tT5A4iYXoYqcNZC99TT9QXCvEtjSWQYHNHF9L6DCYipmD1yHaDLf23mT9nB5CzNEYmfY4p?cluster=devnet), Overflow calling Meteora's `Claim`). The wallet holds 9,803.92 of Raise 1's tokens; a fresh load shows "Kept $245.10 and sent $754.90 on. Its tokens are in your wallet." The test script itself stumbled on an empty RPC reply after the claim; the result was checked on chain and on a fresh page.
- **4:48 AM. The demo runs without the laptop.**
  - The bot runs on this machine as a user service with the demo wallet (see DEVELOPMENT.md). Started at 4:45 AM; within 4 s it rolled the other $1,000 picks of Raise 1 into Raise 2 ([4ggLAnx4…](https://explorer.solana.com/tx/4ggLAnx4PbFiQkcUZTLi3mjp9sq4k7Q2Ybn5oWCvHQUFcZo65osLUXzfzv48eY9u3P43VqtobUT1fp5o4RJVRFLb?cluster=devnet)).
  - Tonight's batch from the deploy wallet: 8 raises closing hourly from 9:00 AM to 4:00 PM IST, hot first; 0.0085 SOL a hot raise, 0.0060 a quiet one, 0.0585 in all. The deploy wallet keeps 1.08 SOL.
  - The demo wallet `2sJyAsXE…` got 1.5 SOL from the deploy wallet. `DEMO_WALLET_KEY` and `FAUCET_KEY` are Actions secrets, piped from the key files, never printed.
  - `demo.yml` is on `main` (`88bc5d3`, that file only). The first run, by hand: https://github.com/sakshamuniyal/overflow/actions/runs/52635353304, passed. It ran `rebuild` at `15f4d6f`, sent nothing (nothing was due), and opened one quiet raise closing at 5:48 AM. No key text in the log.
  - `plan.ts`: no new raise closes within 30 minutes of another open one, because GitHub often starts scheduled runs late; tested, including 2,000 random cases.
- **5:43 AM. GitHub's schedule.** In the 54 minutes after `demo.yml` reached `main` (4:47 AM), GitHub started no scheduled run, though the workflow is active; runs started by hand begin within seconds. A second run by hand (https://github.com/sakshamuniyal/overflow/actions/runs/52643520457, passed) opened Raise 12 (hot, closing 6:42 AM) so the hour after Raise 11 is not empty. The bot on this machine keeps sending due steps meanwhile.
- **12:35 PM. My picks fixes after the owner's own roll test** (public devnet answered 429 to 15 of 105 requests in one tab).
  - Raise numbers are remembered once read (and kept across visits), so a failed read never turns "Raise 13" into an address. A raise with no number starts a sentence with a capital: "The raise at 6DAh…hJ9F holds…".
  - The raises list is read only when a name is missing: My picks now sends 10 requests a poll for the test wallet, not 12, and the two it dropped were the heaviest. A request answered 429 waits about 1.5, 4 and 10 s before each retry; a timed read waits while the last is still going; "Devnet stopped answering" shows only after three failed reads in a row (all three pages that poll).
  - `apps/web/e2e/busy-devnet.mjs` answers the page's devnet requests with 429 on purpose: with one in three refused for 70 s, every name stayed and no notice showed; with all refused, the notice came after 55 s and went 4 s after devnet answered; with only the raises list refused, "The raise at…" read with a capital and the names came back 6 s after it answered. Passed.
  - For the first 60 s after a step falls due (a close, an open, the last close before money goes home), the card says what is happening ("Moving your refund into Raise 18. This usually takes a few seconds.") instead of offering a button. Checked on a real close with this machine's bot paused: the text from the close to +61 s, the button from +62 s; the bot then rolled it within 6 s of starting again and the page followed without a reload.
  - A settled raise's bowl holds only what it kept: full to the rim with no dome when it was oversubscribed, and the backer's amber is what it kept of theirs.
  - This machine's bot checks every 15 s.
- **1:25 PM. Rank your raises, two fixes from the owner's filming.**
  - "Get test money" now shows right under "You have $X in test dollars. Enter less, or get more test money." whenever the amount is more than the wallet holds, not only at $0. A wallet already at $20,000 (the most test money tops up to) is told so, with no button.
  - Ticking a raise never moves the rows below it: every row keeps a line for "Your first pick", and a row that closes at the same moment as another open raise also keeps room for that note.
  - `apps/web/e2e/rank-raises.mjs` gives every raise a twin closing at the same moment, then ticks and unticks: all 16 rows kept their place and height at 1280, 390 and 320 px; the same test fails on the old build. With the test wallet at $18,975.43 the button sat under the message and topped it up by $1,024.57; at $25,000 the page said test money stops at $20,000, with no button. Passed.
- **2:19 PM. The new site live at https://overflow-raise.vercel.app (owner's yes).**
  - Link previews first: every page sends og:title, og:description, og:type, og:url, og:image and an X card (`summary_large_image`, `@overflow_raise`), all naming https://overflow-raise.vercel.app. The picture is the first site's, now `apps/web/public/link-preview.png` (1200 x 630). Checked in the HTML the server sends.
  - The address moved from the Vercel project `overflow` to `overflow-app` with Vercel's project-domain move, so there was no gap. https://overflow-brown.vercel.app stays on the first site as a backup. Moving it back and then forward again was tried once (2:21 PM); each way took a few seconds. Nothing was merged to `main`.
  - Checked on https://overflow-raise.vercel.app in fresh browsers with two brand-new wallets, one at 1280 px and one at 390 px, tapping with the mouse where each control sits on screen. Every page answered 200 with all seven tags and no sideways scroll; the picture loaded (200, image/png, 1200 x 630); Get test money sent $20,000.00 and 0.05 devnet SOL; one $1,000 deposit, picks Raise 2 then Raise 9, took one signature; My picks showed it with its Explorer link. No page errors. Passed.
  - Found, not fixed: the "Sent $20,000.00 in test dollars and 0.05 devnet SOL for fees. See it on Solana Explorer" line goes as soon as the new balance shows, because it sits inside the button that the new balance hides.
- **6:15 PM. The refreshed look, from the owner's prototype (`docs/design/refresh/overflow-ui-refresh.html`), on `rebuild`; a preview only, the live site unchanged.**
  - One drawing module for every bowl and stream (`apps/web/src/lib/glass.ts`, ported from the prototype: the bowl's geometry, a damped spring, gravity). Each drawing is written into its SVG in requestAnimationFrame, without re-rendering React, and stops when settled or off screen. The server sends the settled picture, so it shows without JavaScript and under reduced motion.
  - Home: the hero pour, the stream that follows the scroll and lands in "Back to you", the dark band with 79 lines, the four steps and the simulator, still on `simulate()`. Kept and restyled: the test run of 29 Dec with its transaction, Play again and Show each step, backers and founders, and Progress and Questions, which now sit between the simulator and the closing bowl.
  - Raises: the four closest to closing as bowls, the rest as a list; every raise can be picked and links to Solana Explorer. Rank your raises: rows that lift when picked, a dark panel that redraws the route; rows still never move when ticked. The "Sent $… See it on Solana Explorer" line now stays after the balance updates.
  - My picks: the headline says where the money is now; the bowls; a timeline that reads the route's transactions (each once, kept in the browser) and links every step. The roll plays when the page sees a real roll between two reads, and can be played again.
  - Checks, headless Chromium, on the dev server and again on a production build: no sideways scroll at 320, 390, 768, 1024 and 1440 px on every page, with and without a wallet; no text under 14 px, drawing labels included (14.5 px floor); contrast at least 4.5:1; a visible outline at every tab stop; the falling stream crossed no text or control at any width. Speed at 390 px with the CPU slowed 4 times: hero 56 fps, scrolling 60 fps, about 3 ms of script per frame (95th percentile 6.5 ms). Not on a real phone.
  - Tests: `pnpm test` 38 pass, bot 9, typecheck and the web build clean. Browser tests states, rank-raises (with a new check that the Sent line stays), busy-devnet and full-route pass; two state checks were fitted to the page, not weakened (either too-much sentence; 45 s for devnet out of reach).
  - A real roll, watched on My picks: $1,000 at 4:50 PM into Raise 15, then Raise 30. At 5:01 the bot rolled $752.48 into Raise 30; at 5:30 the page showed "Collecting your refund from Raise 30." in the first minute, then "ready to collect"; the bot collected at 5:30:54 and sent $565.76 home (this machine's network dropped for two minutes then, so the page missed the roll itself). Again with a second wallet, $1,000 at 6:31 PM into Raise 19, then Raise 32: at 7:00:04 the page said "Moving your refund into Raise 32."; the bot rolled at 7:00:05; at 7:00:11 the page said "$752.48 is in Raise 32." and played the roll by itself, the labels counting up to $752.48 (frames saved). At 7:30 it showed "Collecting your refund…", "Sending your money back to you.", then "$565.76 came back to you." and played the pour home; after the bot's claims at 7:31, "Their tokens are in your wallet."
  - In headless Chromium both plays took 30 to 44 s to finish: the browser ran about one frame a second. A trace showed 301 frame ticks but 71 frames in 5 s, each doing at most 6 ms of work; with `--disable-frame-rate-limit` the same play ran in 4.3 s at up to about 380 frames a second. So the browser, not the page, held the frames back. Not watched in a desktop or phone browser.
