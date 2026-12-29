# The idea

**One line:** your refund funds the next founder.

## Problem
Popular raises turn away most of the money offered. Quieter ones struggle to fill. Nothing connects the two, so refunded money goes home and backers start again by hand.

## How it works
1. **Rank.** A backer picks up to three raises in order.
2. **Deposit once.** The money goes into raise 1.
3. **Cut.** Raise 1 closes oversubscribed. Everyone gets a small share and a large refund.
4. **Roll.** The program collects the refund and puts it into raise 2, with no second signature. Leftovers roll to raise 3, then go home.

If a raise misses its minimum, the whole deposit rolls on. The backer can stop at any time.

## Worked example (these are the demo's real numbers)
| | Raise A | Raise B |
|---|---|---|
| Cap | $100,000 | $50,000 (minimum also $50,000) |
| Offered by others | $1,000,000 | $40,000 |
| Backer puts in | $20,000 | $18,039.22 (rolled) |
| Backer gets back | $18,039.22 | $2,498.68 |
| Result | Oversubscribed 10x | Failing at $40,000, **funded at $58,039** |

Headline version: with $7.9M offered for a $100K cap, $1,000 buys $12.66 and $987.34 comes back. If 0.2% of that raise's refunds rolled into a raise stuck at $40K of $50K, it would fill.

## Evidence (read on X, 29 Dec 2026)
| Claim | Source |
|---|---|
| 23 MetaDAO sales since Apr 2025: $624.7M tried to get in, $45.4M did, about 14x | https://x.com/raisoor/status/2128454709614952800 (one person's tally) |
| $7.9M committed for a $100K cap | https://x.com/MetaDAOProject/status/2119867936429191262 |
| $7.7M committed for a $250K cap | https://x.com/MetaDAOProject/status/2121317375991595342 |
| $396,375 committed for a $30K cap | https://x.com/MetaDAOProject/status/2135814091013067047 |
| $52,198 committed for a $50K cap | https://x.com/MetaDAOProject/status/2131469564172964226 |
| One backer had 1.1% of an order filled and got 98.9% back 4 days later | https://x.com/Aurelius_Defi/status/2120139607975006337 |
| Solana wants better discovery for startup raises | https://solana.com/request-for-startups |

**These raises ran on MetaDAO's own system, not Meteora.** They prove demand. They are not an integration.

## Why it fits this hackathon
- The brief asks for ways to help "founders & businesses raise capital through token issuance".
- Meteora's own guide promotes the Presale Vault: https://x.com/MeteoraEco/status/2136576536874512544
- More raises reach their minimum, so more of them go on to trade on Meteora, which says 85% of partner-launch fees come after graduation.
- Meteora's previous track was judged on: depth of integration, technical execution, originality and taste, impact, and traction. Shipmas publishes no criteria of its own.

## Rivals seen in #Shipmas
None found doing this. Nearest:
- **CrowdStock** (@OfficialFadd): milestone-based payouts to founders.
- **Ballast** (@Mr_Hy4): raising in tokenized stock, unlocked only if the target is hit.
- **tech.fun**: early access rounds for its own token holders.

Check again before posting: https://x.com/search?q=%23Shipmas%20%40MeteoraEco&f=live

## Likely questions
**Don't people over-commit because they expect cuts?** Yes. Today the extra costs them nothing. Here it gets invested in their next choice, so people have a reason to commit only what they mean.

**Doesn't rolling money into raise B dilute B's other backers?** It can. More money in a pro rata raise means a smaller share each. It clearly helps when B would otherwise fail. Founders may want a say, so an opt-in setting is a sensible next step.

**Who triggers the roll?** Anyone. We run a bot, but a stranger can do it and gains nothing by it. If nobody does before raise B closes, the money goes back to the backer.

**Can you take the money?** Not through any instruction: funds can only go to the ranked raises or the owner. Whoever holds the upgrade key could change the program, so a real launch needs that key locked or shared, plus an audit.

**How does it make money?** Not built. The plan is a small fee paid by the founder who receives rolled money.

**Why must raises be staggered?** A refund only exists once a raise ends, so the next one must still be open.
