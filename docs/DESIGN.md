# Design

The look of the site in `apps/web`. The reference is the approved prototype, `docs/design/refresh/overflow-ui-refresh.html` (approved by the owner on Wed 30 Dec 2026; it replaces the flat design of the first plan). Open it in a browser to see the layout, type, spacing, bowls and motion. Its figures are samples: the site draws real devnet data and `simulate()` from `@overflow/math`.

**What it is.** Overflow lets a backer of Meteora pro rata raises deposit once, rank up to three raises, and have each refund roll into the next pick instead of coming home.
**Who it is for.** People who have backed a hot raise and got most of their money back days later, too late for the next one.
**What the first screen must do.** Show, in one movement, money overflowing one raise and pouring into the next.

## Rules
- **Amber `#D8860B` is only ever the visitor's own money**, as liquid. Written as text it is deep amber `#8A5300` (5.6:1 on porcelain), or `#F0A83A` on the dark panel. Everything else is ink, grey or porcelain.
- **Allowed:** depth; soft, ink-tinted shadows under things that lift (the main button, a picked row, the dark panel, a bowl); light and shading on glass and liquid (the gradients in the shared `<defs>`); slight parallax on the background light (it moves at a twentieth of the scroll); motion tied to scroll (the 79 lines, the stream that falls the length of the home page).
- **Not allowed:** neon, glows, stock icons, rows of identical cards, all-caps labels, labels above headings, monospace.
- **Nothing on a phone under 14 px**, labels inside drawings included. Drawings set a floor on their own text: a label is never smaller than 14.5 CSS pixels at the size the drawing is shown.
- Contrast of at least 4.5:1 for all text, and a visible focus ring on everything that takes the keyboard.

## Tokens
| Name | Hex | Used for |
|---|---|---|
| Porcelain | `#F1F2F0` | The page, and text on the dark panel |
| White | `#FBFBFA` | A picked row, the slider thumb's ring |
| Ink | `#1A211E` | Type, the main button, the dark band and panel |
| Slate | `#59625D` | Secondary text (5.6:1 on porcelain) |
| Mist | `#A9B3AD` | Secondary text on ink (8.1:1) |
| Line | `#D3D8D4` | Hairlines and empty slider track |
| Pewter | gradient from `#CBD3CE` to `#9DA9A2` | Everyone else's money, as liquid |
| Amber | `#D8860B`, as a gradient from `#E39A20` to `#BE7004` | The visitor's money, as liquid |
| Deep amber | `#8A5300` | The visitor's money, as text |

Type is Ysabeau, one family, variable weight, lining figures everywhere and tabular figures for amounts. The scale steps by the golden ratio: 16, 19, 30, 48, 78 px; headings are weight 300 with tight leading. Space steps the same way: 8, 13, 21, 34, 55, 89, 144 px. Content sits in a 1240 px column with 55 px margins (21 px on a phone); the main splits are 38.2 to 61.8.

## The drawing
One module draws every bowl and stream: `apps/web/src/lib/glass.ts`, ported from the prototype.
- A bowl is a half sphere seen slightly from above; its rim is an ellipse 0.165 as tall as it is wide. Fill is by area, so a bowl half full of money looks it. Grey liquid is everyone else's money; amber, above it, is the visitor's.
- A stream leaves a bowl over its right lip, falls under gravity (`fallen(t) = 900 t²` drawing units), and lights like a glass rod. Ripples spread where it lands.
- Liquid levels, tilts and positions move on damped springs: a little overshoot, then rest. Figures never overshoot their final amount.
- The settled picture is drawn on the server, so it shows without JavaScript. In the browser an animation writes each frame into its own SVG element, outside React, and stops when everything has settled or the drawing is off screen. With reduced motion on, every drawing shows its settled state at once.

## Pages
- **Home.** The hero pour (the devnet test run of 29 Dec 2026, from `simulate()`: Raise A keeps $1,960.78, $18,039.22 rolls into Raise B, which keeps $15,540.54, and $2,498.68 comes home), its caption and transaction link, Play again (or Show each step with reduced motion). The trickle from Raise B keeps falling down the right edge as the page scrolls and lands in the "Back to you" bowl at the end. Then the dark band with 79 lines, the four step drawings with the backers and founders text, the simulator with the large drawing, Progress, Questions, and the closing bowl.
- **Raises.** The four closest to closing as bowls, nearest and biggest first, then the rest as a list. Every raise can be picked and links to Solana Explorer.
- **Rank your raises.** Rows that lift when picked, with their order in a round badge, and a dark panel that redraws the route as picks or the amount change.
- **My picks.** The headline says where the money is now; the bowls show it; a timeline lists every step with its transaction. The roll plays when the page sees a real roll happen, and can be played again.

On phones the falling stream runs in the right margin and never crosses text or controls.

## Checked, 30 Dec 2026
In headless Chromium against the dev server, every page at 320, 390, 768, 1024 and 1440 px, with and without a wallet:
- No sideways scroll. No text under 14 px; drawing labels have a floor of 14.5 CSS px, and on a phone the second bowl's label moves right of its bowl, with the bowls smaller, when it would not fit at that size on the left.
- Every text colour against what is behind it is at least 4.5:1.
- Tabbing reaches every control with a visible outline, the amount field included.
- On the home page the falling stream crossed no text and no control at any width, sampled every 150 px of scroll.
- Reduced motion: every drawing shows its settled state and nothing changes at rest. Without JavaScript, the home page keeps its text and figures; Raises, Rank your raises and My picks say they need JavaScript to read devnet.
- Speed, at 390 px with the CPU slowed 4 times: the hero pour ran at 56 fps; scrolling the home page at 60 fps; script per animation frame, hero and My picks roll alike, about 3 ms (95th percentile 6.5 ms, most 16.5 ms). Not measured on a real phone.
