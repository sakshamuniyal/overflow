# Roadmap (all times IST)

The program was the riskiest part and it already works locally. What is left is devnet, a page people can use, and the posts.

## Tonight, Tue 29 Dec: the pitch
Hard deadline Wed 5:29 AM. **Treat 10 PM as the deadline.**

- [ ] **By 6 PM** Submit the builder profile: https://meteora.fyi/builder/kyb (entries need it)
- [ ] **6:00** Open this folder in VS Code. `npm install && npm test`
- [ ] **6:15** Start collecting devnet SOL at https://faucet.solana.com. You need about **2.5 SOL** (2.0 to deploy, 0.1 per demo run, some spare), and the faucet is rate-limited
- [ ] **6:30-8:00** Build the simulator (`docs/WEB.md`, part 1)
- [ ] **8:00-9:15** Record a 60-second video (`docs/PITCH.md`). Worth +20 points
- [ ] **9:15** Check #Shipmas for a rival with the same idea, then post the pitch and its reply
- [ ] **By 10 PM** Submit the link at https://meteco.xyz/shipmas/ and check it shows as pending

Running late? Post without the video. The pitch alone earns 30 points.

## Wed 30 Dec: devnet and the live page
Ship It opens at 4:30 AM.

- [x] **10:00** Install Solana CLI and Anchor 0.31.1 if missing (`solana --version`, `anchor --version`). Done Tue 29 Dec
- [x] **10:45** `anchor keys sync && anchor build && npm test`. Done Tue 29 Dec; the build is now `npm run build:program` (SBPF v3)
- [x] **11:15** Deploy to devnet. Done Tue 29 Dec with the Agave 4.5 CLI, not `anchor deploy` (see docs/DEVELOPMENT.md)
- [x] **11:45** `npm run demo:setup`, then `npm run demo:crank`. Watch raise A roll into raise B. Done Tue 29 Dec (links in `docs/BUILD.md`)
- [ ] **1:00 PM: GO / NO-GO.** Did one roll succeed on devnet?
  - **Yes:** save the explorer links and carry on
  - **No:** give it until 4 PM, then use the fallback below
- [ ] **1:30-8:00** Build the live page (`docs/WEB.md`, part 2)
- [ ] **8:00-9:00** Put the page on a public link and open it on your phone

## Thu 31 Dec: ship
Hard deadline Fri 1 Jan 5:29 AM. **Treat 5 PM as the deadline.**

- [ ] **10:00-12:00** Ask someone who hasn't seen it to use the page. Fix what confuses them
- [ ] **12:00 PM: LAST CHECK.** Anything not working gets cut
- [ ] **12:00-1:00** Final `npm test`. Push to a public GitHub repo with no keys in it
- [ ] **1:00-3:00** Record the demo with 90-second raises (`A_SECONDS=90 B_SECONDS=240`)
- [ ] **3:00-4:00** Post with the video, page, repo and explorer link
- [ ] **By 5 PM** Submit, and check it shows as pending

## Points
| | Points |
|---|---|
| Ideathon pitch, plus video | 30 + 20 |
| Ship It: devnet launch | 60 |
| Ship It: interactive site only (fallback) | 40 |
| Best post | +30 pitch, +20 Ship It |

The +20 streak bonus needs all five challenges, and 1 to 3 are closed.

## Fallback if devnet fails
Ship the simulator as an interactive site (40 points), with a recording of the local run labelled as local. Do not call it a devnet launch.

## Cut list: not this week
Mainnet, fees, founder dashboard, accounts or logins, more than three raises, vesting screens, mobile app, token launch.
