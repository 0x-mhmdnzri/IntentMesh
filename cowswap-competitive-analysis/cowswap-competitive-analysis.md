# CoW Swap: Competitive Analysis and Strategy Report

*Prepared for the DEX aggregator founder decision. Data is as reported by the sources linked in each section, as of about Dec 2026. Figures are not independently audited. Where I derived or estimated a number, I say so. Where definitions differ between sources, I flag it.*

---

## 1. Executive summary

- **CoW Swap is the user-facing app. CoW Protocol is the engine underneath.** The protocol is an intent-based trading layer. Users sign an order ("sell X, get at least Y"). Competing **solvers** fill it in **batch auctions**. Orders in a batch settle at uniform clearing prices, which gives built-in MEV protection and peer-to-peer "coincidence of wants" matching.
- **It is a real business, but a small one.** 2025 volume was **$87B**, double 2024's $40.2B ([CoW DAO 2025 review](https://cow.fi/learn/cow-dao-2025-in-review)). Fees in Q2 2026 were **$5.8M** on **$9.9B** of volume, a take rate of about 5.8 bps. Revenue was **$3.9M** and gross profit **$2.2M** ([Q2 2026 report, Token Terminal data](http://www.htx.com.jm/es-es/feed/community/21279695/?comment=1)). Annual revenue was around **$23M** at the start of 2026, based on DefiLlama as quoted by a forum delegate ([CIP-83 thread](https://forum.cow.fi/t/cip-83-replenishing-the-cow-team-grant-allocation/3310/18)).
- **It is shrinking in volume by choice and by market.** Q2 2026 volume was down 51% YoY, and Q3 2026 was $9.0B, down 74% YoY. The whole aggregator sector fell about 59.5% YoY, and CoW held **22.7%** of Q3 sector volume ([Token Terminal Q3 2026 snippet](https://tokenterminal.com/explorer/studio/dashboards/50809417-b618-4674-8a55-d5e21c753628)). Part of the drop came from a **2 bps volume fee introduced Dec 2025** (CIP-74). The fee pushed out low-margin flow such as stablecoin arbitrage.
- **The business is concentrated on Ethereum.** Ethereum settled 92.6% of volume in Q2 2026. The user base is broader: BNB Chain, Base and Arbitrum together hold most monthly active users.
- **The main opening for us is not "better price".** CoW's moat is trust, MEV protection and integrations (Aave, Lido, Euler, MetaMask). Its weak spots are:
  1. Ethereum dependence.
  2. Slow, auction-based execution and expiring orders.
  3. A thin and concentrated solver set.
  4. Retail UX that is not mobile-first.
  5. A token that trades far below its earlier valuation.
  6. Governance friction.
  7. A recent security incident (April 2026 domain hijack).

---

## 2. What CoW Swap is

| Layer | What it is |
|---|---|
| **CoW Swap** | The consumer web interface (swap.cow.fi). |
| **CoW Protocol** | Open settlement protocol. Users sign intents and solvers compete in batch auctions. |
| **CoW AMM** | A "MEV-capturing" AMM. |
| **MEV Blocker** | A private-RPC product. Its sale (about $3M+) went to CoW Foundation entities. |
| **CoW Widget / API** | The B2B distribution channel. Integrators embed it. |
| **COW token** | Governance token with 1B supply. The DAO is a spin-off from Gnosis (2022). |

**How a trade works**
1. The user signs an off-chain order with a limit price and an expiry. There is no gas and no on-chain transaction from the user.
2. Orders are collected into a batch.
3. Solvers compete to offer the best settlement. They can use any liquidity source, plus direct matching between orders in the batch.
4. The winning solver pays gas and takes the risk of failure. The user pays the gas cost inside the price, deducted from the sell token. **Failed transactions cost the user nothing.**
5. The batch settles at uniform clearing prices ([docs](https://docs.cow.fi/llms-full.txt)). Reordering inside a batch gains an attacker nothing, so sandwiching is not possible.

---

## 3. Why people use it

1. **MEV protection by design.** This is the main selling point. Sandwich attacks do not work on batch settlement.
2. **Gasless and no cost for failed trades.** Users do not need the native gas token.
3. **Price improvement from solver competition.** Surplus above the quote is shared. CoW keeps 50% of any quote improvement, capped at 0.98% of volume ([dexwatch](https://dexwatch.com/guides/best-dex-aggregator/)).
4. **Order types.** It supports limit orders, TWAP/DCA, partial fills and "good until cancelled" orders, plus cross-chain swaps and partial approvals (2025).
5. **Integrations as plumbing.** Examples are Aave (collateral swaps, debt swaps), Lido Fast Swaps, Euler Atomic Bundles, Summer.fi, MetaMask Swaps, Morpho, NEAR Intents, Ondo, xStocks and cbMEGA. The company says about 35% of revenue comes from partners ([Q2 2026 report](http://www.htx.com.jm/es-es/feed/community/21279695/?comment=1)).
6. **Whales and DAOs.** Large trades benefit most from batch matching and MEV protection. USDC-WETH and USDC-USDT lead its volume.
7. **Exchange distribution.** It is integrated with Kraken Pro, Upbit and Bithumb.

---

## 4. Key numbers

### 4.1 Volume

| Period | Volume | Source / note |
|---|---|---|
| 2024 | $40.2B | [CoW 2025 review](https://cow.fi/learn/cow-dao-2025-in-review) |
| 2025 | $87B | Same. Top-3 DEX aggregator by share. |
| Q2 2026 | $9.9B (-28.7% QoQ, -51.0% YoY) | Lowest since Q3 2024. Q2 volume split: Apr $4.0B, May $2.5B, Jun $3.4B. |
| Q3 2026 | $9.0B (-8.9% QoQ, -74.4% YoY) | Token Terminal: CoW held 22.7% of sector volume. |
| Cumulative | $202.8B at end of Q2 2026 | Crossed $200B in Q2. |

- **Chain mix, Q2 2026.** Ethereum 92.6%, Base 3.0%, Arbitrum 2.6%, BNB 1.0%.
- **Market share.** CoW itself claims 23.5% among intent-based DEXs (its own method, Jul 2026). Token Terminal's 22.7% of aggregator volume is a different measure.

### 4.2 Fees, revenue and profit (Token Terminal definitions)

| Metric | Q2 2026 | QoQ | YoY |
|---|---|---|---|
| Fees paid by users | $5.8M | -40.3% | +42.6% |
| Revenue kept by DAO | $3.9M | -42.2% | +15.7% |
| Gross profit (after solver incentives) | $2.2M | -37.1% | +68.0% |
| Treasury | $94.6M (75% in COW tokens) | -14.0% | -38.3% |
| Monthly active users, avg | 56.1K | -13.0% | +46.5% |
| FDV | $174.3M | -18.4% | -46.5% |

- **Take rate:** about 5.8 bps in Q2 2026, versus 7.0 bps in Q1 2026 and 2.0 bps in Q2 2025.
- **Retention:** revenue is about 68% of fees.
- **Monthly revenue.** Tokenomics.com's monthly table ([source](https://app.tokenomics.com/tokenomics/cow-protocol/revenue)) shows gross revenue of $1.5M to $4.1M per month in 2026. The peak was $4.1M in Feb and the low was $1.5M in May. Summing the table by hand gives roughly $28M gross and about $18-19M net revenue for 2026 (my arithmetic, December partial). The definitions differ from Token Terminal's, so treat it as an order-of-magnitude check.
- **Annualized.** Revenue is about **$15-25M a year**, with gross profit well below that. The team has said it wants fees to hold up better than volume.
- **Revenue-sharing signal.** A delegate quoted about $23M annual revenue on DefiLlama in Jan 2026 ([CIP-83 thread](https://forum.cow.fi/t/cip-83-replenishing-the-cow-team-grant-allocation/3310/18)).
- **Dec 2025 fee rate.** A core-team post says December 2025 closed at 5.6 bps total fee rate, with about 3.3 bps from surplus ([forum](https://forum.cow.fi/t/cip-83-replenishing-the-cow-team-grant-allocation/3310/20)).

### 4.3 Fee model

- 2 bps volume fee, with 0 on correlated pairs (stable to stable, ETH to stETH).
- 50% of quote improvement, capped at 0.98% of volume.
- Partner fees and integrator revenue share.
- Network (gas) fees, which are passed through.

---

## 5. Competitor comparison

| | **CoW Swap** | **1inch** | **UniswapX** | **Matcha / 0x** | **KyberSwap** | **Jupiter** |
|---|---|---|---|---|---|---|
| Execution | Batch auction, solvers | Fusion Dutch auction (default); Classic router | Dutch auction, fillers | Router; Matcha Auto submits for you | Classic router | Router plus RFQ |
| Own fee | 2 bps + 50% of improvement | 0-30 bps "infrastructure fee", surplus kept | Not stated here | 0.25% on most pairs | 0% (positive slippage kept) | 0-50 bps by pair |
| Gasless | Yes (taken from sell token) | Yes (intent mode) | Yes | Matcha Auto | No | Sponsored above ~$10 |
| MEV protection | By design (uniform price) | Intent mode | Yes (auction) | Weak or not stated | Slippage-based | Ultra mode |
| Chains | Ethereum plus about 10 others | About 18 | About 10 | About 18 | 18-21 | Solana |
| Edge | Trust, matching, integrations | Brand, breadth | Uniswap distribution | Simple UI, 0x liquidity | No fee | Solana dominance |

Source for fees and modes: [dexwatch guide, Nov-Dec 2026](https://dexwatch.com/guides/best-dex-aggregator/). Its 24h volume snapshot (Dec 11, 2026) had Jupiter at $217M, Matcha $167M, KyberSwap $164M, 1inch $151M, CoW $105M, Velora $83M and Bebop $35M. This is one day and noisy.

**Other facts**
- **1inch:** about $814B cumulative volume and $214B in 2025 (+39% YoY), and its co-founder says it is **not yet profitable** ([Blocktempo, citing Forbes](https://www.blocktempo.com/1inch-800-billion-dex-aggregator-no-profit-defi-kunz/)). This shows how hard aggregator monetization is.
- **UniswapX:** over 90% of volume was filled by the top two fillers as of early 2025 ([Zelcore](https://zelcore.io/zh/academy/defi/what-is-an-intent-outcome-vs-transaction-zh)). The ERC-7683 cross-chain intent standard is meant to widen competition.
- **Fusion+:** $697M of cross-chain volume across 148K transactions in 2025 ([Shattered.io](https://shattered.io/fr/cow-swap-vs-1inch-fusion-vs-uniswapx-2026/)). Its cross-chain intents come with time-locked escrow.
- **Private order flow.** About 35-45% of Ethereum transactions now go through private routes ([DL News](https://www.dlnews.com/research/internal/state-of-defi-2025/)). Intent systems benefit from this shift.

---

## 6. What CoW is proud of

1. **MEV protection and "fair" batch auctions.** The fair combinatorial auction is their headline design.
2. **Doubled volume in 2025** ($40.2B to $87B), top-3 aggregator share.
3. **Chain expansion.** Avalanche, Polygon, Lens, BNB, Linea, Plasma and Ink in 2025, then Solana in progress and Robinhood Chain.
4. **Embedded distribution.** Aave, Lido, Euler, MetaMask, Morpho, NEAR Intents and exchange listings.
5. **Product firsts.** Cross-chain gasless swaps, partial approvals, auto-slippage and Atomic Bundles (May 2026).
6. **DAO-captured revenue.** Their team stresses that no revenue goes to the core team and that all of it flows to the DAO. MEV Blocker's sale proceeds went to Foundation entities.
7. **Deflationary solver economics.** Buybacks exceeded solver emissions by about 40% in Q2 2026 (their claim).

---

## 7. Weaknesses and risks

| Weakness | Evidence |
|---|---|
| **Falling volume** | Q3 2026 volume down 74% YoY, even as the sector fell 59.5%. CoW lost ground versus its own 2025 peak. |
| **Ethereum concentration** | 92.6% of volume and 88% of revenue on Ethereum. |
| **Low margins** | Gross profit was $2.2M on $9.9B in Q2. Revenue is about 68% of fees. Solver incentives take a large cut. |
| **Fee policy backlash risk** | The 2 bps volume fee made stablecoin arbitrage and similar flow leave. The team said so explicitly. It is "intended", but it hands that flow to competitors. A research paper finds the CIP-74 reform changed which solvers win by order size ([arXiv](https://arxiv.org/html/2607.21955v1)). |
| **Governance friction** | CIP-76 (100M COW top-up) failed. The replacement CIP-83 was heavily debated over dilution and KPIs ([forum](https://forum.cow.fi/t/cip-83-replenishing-the-cow-team-grant-allocation/3310)). |
| **Token weakness** | FDV is $174M, down 46.5% YoY. Treasury is 75% COW tokens. |
| **Security and trust incident** | In April 2026 a social-engineering attack hijacked the cow.fi domain. Contracts were not compromised, but a meta-aggregator listing was lost afterwards and is still being re-enabled. |
| **Integrator revenue disputes** | The Aave DAO vs Aave Labs dispute concerned who gets the fees from the CoW integration (about $10M a year claimed) ([ChainCatcher](https://www.chaincatcher.com/en/article/2230070)). Integrators want fee share, and the right split is an open question. |
| **UX and speed** | Batch auctions take time and orders can expire. The team's own R&D focus is "faster quoting and shorter auctions". |
| **Solver set** | Small and concentrated. Proposals to lower barriers to entry are still open. |

---

## 8. How a new aggregator could win

**Principle.** Do not copy CoW's batch auction head-on. It has a five-year lead and a trust brand. Win on segments it is under-serving or deliberately abandoning, and on distribution.

### Strategy 1: Take the flow CoW deliberately drops
CoW now charges 2 bps on volume and 0 on correlated pairs. The result is that low-margin, price-sensitive flow leaves. Offer a near-zero fee on stables and majors, funded by other revenue. Be careful: 1inch has shown that high volume with thin fees can lose money. Use this as a customer-acquisition tool, not the business model.

### Strategy 2: Be a multi-chain winner where CoW is thin
CoW has 92.6% of its volume on Ethereum. Meanwhile 67% of its users are elsewhere, and BNB Chain delivers 4.7% of fees on 1% of volume. That means retail on non-Ethereum chains pays higher fee intensity and is under-served. Launch first on BNB, Base, Arbitrum and perhaps Solana-adjacent ecosystems, with a fast and cheap UX.

### Strategy 3: Speed and certainty over auction purity
Offer an instant-fill mode through RFQ and market-maker quotes (like Bebop), with an intent or auction fallback for large or exotic trades. CoW's order can expire, and its own R&D plan admits auctions are too slow for some uses. A "firm quote, instant settle" path is a clear difference for retail.

### Strategy 4: Win distribution, not just price
CoW's growth is increasingly B2B (wallets, lending protocols, vault tools). Compete on:
- A better revenue share for integrators. The Aave DAO dispute shows fee ownership is a live pain point.
- A simple SDK, widget and API with predictable fees.
- Wallet partnerships.
- Per-integrator dashboards showing exactly what each integration earns.

### Strategy 5: Solver and market-maker openness
CoW and UniswapX both have concentrated fillers. Open, permissionless solver or filler entry with clear rewards, bonded by a small deposit, would be a credible pitch. It also fits the ERC-7683 direction.

### Strategy 6: Agent-native execution
This repo's concept (an indexer plus an agentic front end) suggests a differentiated angle. Offer an API and tooling for AI agents and bots: structured intents, simulation before signing (your indexer already supports simulations), natural-language trading, and MEV-safe defaults. Neither CoW nor 1inch has taken this as a core identity yet. This is my inference from the sources, not a verified market gap, and should be tested.

### Strategy 7: Credibility and security
After CoW's domain hijack, a clean security story is a selling point: audited contracts, bug bounty, a hardened domain and front-end process, and clear on-chain order verification.

### Strategy 8: Tokenless or light-token launch
CoW's token has weak value accrual, with FDV down 46.5% and heavy governance debate. Consider delaying a token. If you launch one, tie it to real fee flows from day one (burn or buyback rules), rather than ad hoc votes.

---

## 9. Unit economics reality check

- The whole **CoW Protocol makes a few million dollars of revenue a quarter** on about $10B of volume. Gross profit was $2.2M in Q2 2026.
- **1inch handled $214B in 2025 and says it is unprofitable.**
- **Implication:** the aggregator business is thin-margin and highly sector-cyclical (sector volume fell about 59.5% YoY by Q3 2026). A viable plan needs one of:
  - Fee intensity of about 5-7 bps on the flow you serve (CoW's current level).
  - Embedded B2B revenue.
  - Cheap operations.
  - Additional products such as perps, RWAs or tokenized stocks.
- A realistic early target: **$1-3B of monthly volume with 5 bps** gives **$0.5-1.5M a month** of fees, before solver and infra costs. Treat this as an illustrative model, not a forecast.

---

## 10. Recommendation (for discussion)

1. **Positioning:** "The fast, fee-light, multi-chain aggregator with open solvers and agent-ready APIs." Avoid "better than CoW on MEV". They already own that message.
2. **Launch order:** BNB Chain, then Base and Arbitrum, with Ethereum for whales later.
3. **Product:** RFQ and instant mode first, with intent and batch auctions as phase 2.
4. **GTM:** integrator-first, with a fee-share model clearly better than the CoW and 1inch norm.
5. **Metrics to track from day one:** price improvement versus CoW, 1inch and Matcha quotes on the same trade (this repo's indexer could produce that benchmark), fee bps, retention and integrator count.
6. **Before committing:** validate with real quote comparisons and customer interviews. Several numbers above come from secondary sources and a single data provider.

---

## 11. Data quality notes and gaps

- Revenue, fees and gross profit come from Token Terminal's CoW report as reposted on [HTX](http://www.htx.com.jm/es-es/feed/community/21279695/?comment=1). The Token Terminal dashboard page itself did not render in my fetch. Verify at [Token Terminal](https://tokenterminal.com/explorer/studio/dashboards/50809417-b618-4674-8a55-d5e21c753628) and [Dune](https://dune.com/queries/6792350/10667533).
- I did not find Q3 2026 revenue or fee figures. Tokenomics.com shows monthly numbers but its definitions differ.
- "Market share" claims differ by method (22.7% vs 23.5%).
- Competitor revenue was not found for UniswapX, Matcha, KyberSwap or Jupiter. 1inch's profitability claim comes through press reports.
- Fee schedules change often (CoW's volume fee changed in Dec 2025 and Feb 2026). Re-check the [CoW fee docs](https://docs.cow.fi/governance/fees) before relying on them.
- Dates in some sources run into late 2026. I report them as given.

## 12. Sources

- [CoW DAO: 2025 in Review](https://cow.fi/learn/cow-dao-2025-in-review)
- [CoW Protocol Q2 2026 Report (Token Terminal, repost)](http://www.htx.com.jm/es-es/feed/community/21279695/?comment=1)
- [CoW Protocol Q3 2026 Report, Token Terminal](https://tokenterminal.com/explorer/studio/dashboards/50809417-b618-4674-8a55-d5e21c753628)
- [Tokenomics.com CoW revenue table](https://app.tokenomics.com/tokenomics/cow-protocol/revenue)
- [dexwatch: Best DEX aggregators compared](https://dexwatch.com/guides/best-dex-aggregator/)
- [CIP-83 forum thread](https://forum.cow.fi/t/cip-83-replenishing-the-cow-team-grant-allocation/3310)
- [CIP-74 retrospective](https://forum.cow.fi/t/cip-74-retrospective-aligning-rewards-with-revenue/3358/4)
- [CoW docs: fair combinatorial auction](https://docs.cow.fi/llms-full.txt)
- [Order Flow Auctions Explained, CoW DAO](https://cow.fi/learn/order-flow-auctions-explained)
- [arXiv: solver-reward reform study](https://arxiv.org/html/2607.21955v1)
- [ChainCatcher: Aave DAO vs Labs dispute](https://www.chaincatcher.com/en/article/2230070)
- [Blocktempo on 1inch profitability](https://www.blocktempo.com/1inch-800-billion-dex-aggregator-no-profit-defi-kunz/)
- [Shattered.io: CoW vs 1inch Fusion vs UniswapX](https://shattered.io/fr/cow-swap-vs-1inch-fusion-vs-uniswapx-2026/)
- [Zelcore on intents](https://zelcore.io/zh/academy/defi/what-is-an-intent-outcome-vs-transaction-zh)
- [DL News: State of DeFi 2025](https://www.dlnews.com/research/internal/state-of-defi-2025/)
- [Stablecoin.nyc gasless swap comparison](https://stablecoin.nyc/posts/best-gasless-swap-platforms)
