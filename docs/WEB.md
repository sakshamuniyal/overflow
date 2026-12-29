# Web page spec

Use Vite, React and TypeScript in `web/`. One page, no backend, usable on a phone. Part 1 has to work alone, because it is tonight's video and the fallback entry.

## Part 1: simulator (tonight, about 90 minutes)
Shows the idea in ten seconds with no wallet.

**Inputs:** deposit (default $20,000), and for each raise its cap, minimum and what others offered. Two presets:
- **Demo:** A = $100K cap, $1M offered. B = $50K cap and minimum, $40K offered
- **$7.9M raise:** A = $100K cap, $7.9M offered. B as above

**Display:** a before/after switch. "Today" sends the refund home and raise B fails. "With Overflow" moves it into B, whose bar passes its minimum. Animate the money. That moment is the video.

**Maths** (`web/src/math.ts`):
```ts
// total includes this backer's deposit
if (total < minimum) refund = deposit;               // raise failed
else if (total > cap) refund = deposit * (total - cap) / total;
else refund = 0;
```
**Must match these values taken from the real program:**
| Deposit | Offered by others | Cap | Refund |
|---|---|---|---|
| 20,000 | 1,000,000 | 100,000 | 18,039.215686 |
| 18,039.215686 | 40,000 | 50,000 | 2,498.675145 |

Label it "Simulation". When citing the $7.9M raise, link the source and say it ran on MetaDAO.

## Part 2: live devnet page (Wednesday)
Reads the state that `npm run demo:setup` writes to `demo.json`.

1. Two raise cards: cap, raised so far, countdown, status. Refresh every 5 seconds.
2. **"My route":** each step with its amount and explorer link, using `nextAction()` for the "what happens next" line.
3. Connect wallet, get test dollars, choose the order, deposit. Uses `openRoute` and `enterLeg` from `client/`, with one signature.
4. **Stop** button: "Get my money back".

Test dollars: only the demo wallet can mint them. Keep its key off the page. Pre-fund a few demo wallets, or run a small script for each tester.

If time is short, build 1 and 2 first. Watching a real route roll on its own is enough to ship.

## Copy
Plain words: "raise", "refund", "your next choice". Avoid "leg", "crank", "PDA" and "pro rata" on screen. Show a permanent "Devnet, test money only" badge.
