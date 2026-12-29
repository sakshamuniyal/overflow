# Overflow

**Your refund funds the next founder.**

Popular token raises turn away most of the money offered, while quieter ones struggle to fill. Overflow connects them. Deposit once, rank the raises you like, and if you are cut from the first, your refund rolls into the next automatically.

Built on [Meteora's Presale Vault](https://docs.meteora.ag/helper-products/presale-vault/what-is-presale-vault) for Shipmas 2026.

> Unaudited hackathon project. Devnet and test tokens only.

## Try it
**Website and simulator:** https://overflow-brown.vercel.app

```bash
npm install
npm test
```
The tests run Overflow next to Meteora's real presale program on a local chain. See [docs/PROGRAM.md](docs/PROGRAM.md) for the design and limits, and [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for the full rehearsal.

## Layout
| Path | What |
|---|---|
| `programs/overflow` | Automatic refund program (Anchor) |
| `client` | TypeScript client and route logic |
| `scripts` | Demo setup and the rolling bot |
| `tests` | Tests against Meteora's program, plus the website's refund maths |
| `web` | The website: a plain HTML page with the simulator, built with Vite |
| `marketing` | Logos, banner, link preview, post images and screenshots |
| `docs` | Idea, roadmap, website spec, posts |

`fixtures/presale.so` and `fixtures/presale.idl.json` come from [MeteoraAg/presale-sdk](https://github.com/MeteoraAg/presale-sdk), MIT licensed. The website's typeface, Ysabeau, is under the SIL Open Font License (`web/public/fonts/OFL.txt`).
