# Website spec

`web/` is the website: plain HTML pages built with Vite and TypeScript, no React, no backend, usable on a phone. It was the live site until Wed 30 Dec 2026, when https://overflow-raise.vercel.app moved to the new site in `apps/web`. It stays up as a backup at https://overflow-brown.vercel.app, and every push to `main` redeploys it on Vercel (project `overflow`, root directory `web`).

**Design rule:** amber `#D8860B` only ever means the backer's own money. Everything else is ink, grey or porcelain. The typeface is Ysabeau (open licence), served from `web/public/fonts`. Brand files for posts (logos, banner, link preview, screenshots) are in `marketing/`.

## Part 1: simulator (done)
`web/index.html` is the finished page: the pitch, the simulator, the evidence, how it works, progress and questions. The simulator pours money between two bowls, with a Today / With Overflow switch, three examples (popular raise, the $7.9M raise, first pick fails) and sliders for your deposit and what others put in. It is labelled as a simulation, and the evidence section links its sources and says those raises ran on MetaDAO.

The page's script is inline. Its refund rule is `settle()`:
```js
// total includes this backer's deposit
if (total < minimum) refund = deposit;               // raise failed
else if (total > cap) refund = deposit * (total - cap) / total;
else refund = 0;
```
`web/src/math.ts` has the same rule in exact 6-decimal maths, rounded down like the program. `tests/sim-math.test.ts` checks `math.ts` against these values taken from the real program, to the last digit, and checks that `settle()` in the page agrees with it to the cent:

| Deposit | Offered by others | Cap | Refund |
|---|---|---|---|
| 20,000 | 1,000,000 | 100,000 | 18,039.215686 |
| 18,039.215686 | 40,000 | 50,000 | 2,498.675145 |

Editing notes:
- **Footer links** are the `LINKS` list at the top of the page's script.
- **Asset paths are absolute** (`/fonts/…`, `/img/…`, files in `web/public/`), so any page in `web/` can use them. The link preview (`og:image`) uses the full address.
- **Keep `cssMinify: false`** in `web/vite.config.ts`. The CSS minifier reorders a font rule and the numbers turn into old-style figures.

## Part 2: live devnet page (Wednesday)
A second page in `web/` (for example `web/live/index.html`, listed as a second build input in `web/vite.config.ts`) that matches Part 1's design and follows the design rule above. Use `@overflow/math` (`packages/math`) for any refund amounts it works out. Reads the state that `npm run demo:setup` writes to `demo.json`.

1. Two raise cards: cap, raised so far, countdown, status. Refresh every 5 seconds.
2. **"My route":** each step with its amount and explorer link, using `nextAction()` for the "what happens next" line.
3. Connect wallet, get test dollars, choose the order, deposit. Uses `openRoute` and `enterLeg` from `@overflow/client`, with one signature.
4. **Stop** button: "Get my money back".

Test dollars: only the demo wallet can mint them. Keep its key off the page. Pre-fund a few demo wallets, or run a small script for each tester.

If time is short, build 1 and 2 first. Watching a real route roll on its own is enough to ship.

## Copy
Plain words: "raise", "refund", "your next choice". Avoid "leg", "crank", "PDA" and "pro rata" on screen. On the live page, show a permanent "Devnet, test money only" badge.
