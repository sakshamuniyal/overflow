# Design plan

Step 4 of `docs/BUILD.md`. Covers the new site in `apps/web`. The live site (`web/`) stays as it is until the owner approves the new one.

**What it is.** Overflow lets a backer of Meteora pro rata raises deposit once, rank up to three raises, and have each refund roll into the next pick instead of coming home.
**Who it is for.** People who have backed a hot raise and got most of their money back days later, too late for the next one.
**What the first screen must do.** Show, in one movement, money overflowing one raise and pouring into the next.

## Kept, because it is already public
- The name, and the logo in `marketing/`: two half-bowls and a pour. The new site is built out of that drawing.
- Amber means the backer's own money, and nothing else.
- Ysabeau, the typeface on the cover, link preview and pitch images.

## Colour
A strict six-token palette. Each colour has one meaning, and the contrast ratios below are measured.

| Name | Hex | Only ever used for |
|---|---|---|
| Porcelain | `#F1F2F0` | The page (ground) |
| Ink | `#1A211E` | Type, vessel outlines, the main button (the logo's dark) |
| Slate | `#59625D` | Secondary text (5.6:1 on porcelain, passes WCAG AA) |
| Pewter | `#C3CAC5` | Everyone else's money, as liquid |
| Amber | `#D8860B` | The backer's own money, as liquid and marks |
| Deep amber | `#8A5300` | The backer's own money, as text and as the thin settled path line (amber is only 2.6:1 on porcelain; this is 5.6:1) |

**Hue and brightness.** A porcelain hairline separates amber from pewter wherever they touch, because the two are close in brightness (1.7:1) and must not rely on hue alone. Pewter is faint on porcelain (1.5:1), so it always sits inside an ink outline. No other colours, no gradients, no elevation or drop shadows.

## Type
Ysabeau, one family, variable weight. Hierarchy comes from the scale, weight and space.
- Display 300, tight leading (0.98), slight negative tracking. Body 450 at 19 px, leading 1.5.
- Numbers always in lining, tabular figures, so amounts line up and can roll digit by digit without shifting.
- Scale, the classic typographic one set for screens: 16 (captions and figures), 19 (body), 22 (lead), 26, 34 to 45 (section heads), 48 to 92 (the hero headline).
- Sentence case everywhere. No capitals for labels, no labels above headings, no monospace.
- Lines stay under 60 characters, for a comfortable reading rhythm.

## Layout
Left-aligned throughout, on a 12-column CSS Grid with wide outer margins and padding. Sections are separated by whitespace, never by rules, boxes or drop shadows.
- **Above the fold.** On a 900 px tall desktop viewport, the headline, the main button, the cascade, its caption and its control ("Play again", or "Show each step" with reduced motion) are all visible, with nothing clipped.
- **Streams and rims.** A stream falls just outside a vessel's rim and never covers its ink outline, so structure and flow stay distinct without artificial depth.

Hero on a desktop: words on the left half, and the cascade of raises on the right stepping down and to the right, as the logo does, so the eye follows the money. Each raise's figures sit beside its vessel, not in a card.
```
 [logo] Overflow                    Raises   How it works   My picks    Devnet, test money only

 Your refund                               ╭──────────────╮  Raise A
 funds the next                            │▒▒▒▒▒▒▒▒▒▒▒▒▒▒│  $1,020,000 offered, $100,000 cap
 founder.                                   ╲▒▒▒▒▒▒▒▒▒▒▒▒╱│  You keep $1,960.78
                                              ╲▒▒▒▒▒▒▒▒╱  ┃
 Deposit once and rank up to three              ╭───────┸──────╮  Raise B
 raises. When one is oversubscribed,            │▓▓▓▓▓▓▓▓▓▓▓▓▓▓│  needed $50,000; reached it
 your refund rolls into your next                ╲▒▒▒▒▒▒▒▒▒▒▒▒╱│  You keep $15,540.54
 pick instead of coming home.                      ╲▒▒▒▒▒▒▒▒╱  ┃
                                                               ┃
 [ Rank your raises ]   See the raises                         ┃
                                                       ╭───────┸───╮  Back to you $2,498.68
 A test run on devnet, 29 Dec. See the transactions.    ╲─────────╱
```
Hero on a phone: headline, lead and main button first, then the cascade with each raise's figures beside its bowl or dish, then the caption. The figures sit beside their vessels at every width, so nobody has to match a list to a drawing.
```
 [logo] Overflow            Menu
 Devnet, test money only

 Your refund
 funds the next
 founder.

 Deposit once and rank up
 to three raises. ...

 [ Rank your raises ]
 See the raises

 ╭──────────╮
 │▒▒▒▒▒▒▒▒▒▒│   Raise A ...
  ╲▒▒▒▒▒▒▒╱ ┃
       ╭────┸─────╮
       │▓▓▓▓▓▓▓▓▓▓│  Raise B ...
        ╲▒▒▒▒▒▒▒╱ ┃
            ╭─────┸───╮  Back to you ...
             ╲───────╱
```

## Principles
1. **The liquid is the data.** Every level, layer and stream comes from `simulate()` in `@overflow/math`, on the numbers of a real devnet test run. Nothing is drawn for effect.
2. **Colour carries meaning.** Amber is yours, pewter is everyone else's, ink is structure.
3. **Lines only measure and trace.** The only lines in the drawing are vessel outlines, their cap and minimum marks, and the thin deep amber line showing where overflow moved. Elsewhere, only form fields and keyboard focus rings have outlines, because people need them to use the page.
4. **One moment per screen.** The hero pours once on arrival. Everything else is still until someone acts.
5. **Amounts in full, to the cent,** with what they mean in plain words beside them.
6. **Craft without ornament.** Grid, proportion, whitespace, type scale, contrast and flow guide the eye. Never parallax, false depth, gradients or drop shadows.

## Motion
- **The pour (hero, about 4 seconds, once, when the hero is in view).**
  1. Everyone else's money fills the two raises: Raise A past its brim (it ends up 10 times over its cap), Raise B to 80% of what it needs.
  2. The backer's $20,000 pours into Raise A. A full raise overflows: it keeps $1,960.78 and the other $18,039.22 runs over its lip.
  3. That stream falls just outside Raise A's rim into Raise B, which rises to its minimum and goes ahead.
  4. Raise B is now 16% over its cap. It keeps $15,540.54, and $2,498.68 trickles home into a shallow "Back to you" dish.
  5. When the pour ends, a thin deep amber line stays along each stream's path, so the viewer can still see that money moved.
- **Like real liquid.** Each surface is a small wave simulation: a stream landing makes ripples that travel to the walls and die away. Levels settle on a damped spring (follow-through), but figures never overshoot, and a level always comes to rest on its exact amount. A stream starts as a head falling under gravity, thins as it speeds up, and ends with its tail detaching and falling. Stream width is proportional to the amount flowing, so the trickle home looks as small as it is.
- **Rolling numbers.** Each raise's figures roll digit by digit at the moment its money moves.
- **Micro-interactions.** A raise's vessel and figures highlight together on hover or focus. "Play again" replays the pour.
- **Scrolling and reduced motion.** No parallax, and nothing takes over the scroll. With reduced motion on, the settled state, path lines included, is shown at once, with no pour and no rolling. "Play again" becomes "Show each step", which steps through four still pictures, streams included, each with a line saying what it shows.
- **Performance.** One SVG and one `requestAnimationFrame` loop, with no layout changes. The loop stops when everything has settled and when the hero is off screen. Target: 60 fps (16.6 ms a frame) on a mid-range phone.
- **Without JavaScript.** The page shows the settled state and every figure.

## Checked against the brief
Each part of the first draft was checked for whether it would look the same on any other product's page. Three parts did, so they changed:
- **Rules between rows and sections**, as on the current site: a newspaper default. Now only measurements and settled paths are drawn as lines.
- **A big "$7.9M refunded" figure with a small label in the hero**: the stock hero. Now the hero's figures sit next to the liquid they describe, in sentences.
- **A new serif for a classier feel**: the usual "classy" default, and a break from the public images. Kept Ysabeau instead, and made it work harder: a very light display weight, tight leading and rolling tabular figures.

Left out, as the brief asks: glows, gradients (the cover's bowls had a soft gradient; the new liquid is flat), drop shadows, parallax, neon, coin graphics, rows of identical cards, and fade-up on every section.

**Owner's approval:** approved on 30 Dec with the hero changes above (labels beside bowls, the dish, the settled path line, streams outside the rim, the 900 px fold, and the names "Rank your raises" and "My picks"). The new site still needs approval before it replaces the live one.

## Where it stands (Wed 30 Dec, 1:40 AM IST, with the approved changes)
The hero is built in `apps/web` (Next.js 16.5.3, React 19.3.1, Tailwind 4.3.5 through `@tailwindcss/turbopack`, as the Next.js 16.5 docs set it up). Run it with `pnpm --filter @overflow/web dev`.
- `src/lib/vessel.ts`: vessel geometry, a half bowl or a shallow dish. Both fill by area, not height.
- `src/lib/pour.ts`: the pour as a function of time, from `simulate()`, in two layouts: one for a phone and one from 32rem (512 px) of drawing width. The settled figures are the devnet run's: $1,960.78 kept by Raise A, $18,039.22 rolled, $15,540.54 kept by Raise B, $2,498.68 home. The dish holds the whole $20,000 deposit, so what comes home fills it by its share of that (12.5%).
- `src/components/Pour.tsx`: both drawings, the wave simulation and the figures. The page holds both drawings and CSS shows one, chosen by the figure's own width; only the one on screen pours.
- Screenshots in `docs/design/`: `hero-desktop.png` (1440 × 900, after the pour), `hero-desktop-pouring.png`, `hero-desktop-780.png` (1440 × 780), `hero-phone.png` and `hero-phone-settled.png` (390 × 844), `hero-phone-pouring.png`, and `hero-lip.png` (Raise A's lip at 5 times, mid-pour).

Checked on the production build, in headless Chromium:
- **The fold.** At 1440 × 900 and at 1440 × 780, the headline, the main button, the whole drawing, its caption and "Play again" are all on screen; the control ends at 759 px at 780.
- **Figures beside the vessels.** Measured at 360, 390, 430, 560, 820, 1024 and 1440 px wide: no two sets of figures overlap, and the smallest gap between them is 18 px (at 360). Lines break only between phrases. A mid-sentence amount holds the width of its final value while it rolls, so no line rewraps; Raise B's two status wordings share one place, and the first is never the longer.
- **Streams and rims.** Each overflow clears the top of its wall by 3 units (2.5 on a phone) and lands inside the next vessel; the porcelain hairline between amber and pewter stays.
- **Motion.** Sampled every millisecond in both layouts, every figure only rises and never passes its settled amount; Raise B's status changes once. With throttling off, the pour ends on the exact settled amounts, and the browser drew over 600 frames a second while it ran, so a frame's work is far inside 16.6 ms. Headless Chromium otherwise slows animation frames to about 2 a second after 2 seconds, so its mid-pour pictures are of a slowed pour.
- **Reduced motion.** The settled state, path lines included, shows at once; "Show each step" steps through four still pictures.

Not yet checked: the frame rate on a real phone, keyboard focus order, contrast on the finished pages. Those belong to Step 6.

The links in the header and the buttons point at pages that Step 5 builds; for now they give Next.js's 404 page.
