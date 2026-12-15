# Plan: Clone CoW Contracts + NestJS Backend (Feasibility and Phases)

*Addendum to [cowswap-contracts-flow-and-decline.md](./cowswap-contracts-flow-and-decline.md). Items marked **[V]** were verified in the contract source I read. Items marked **[K]** are my general knowledge and need checking before you rely on them.*

---

## 1. The proposed approach

- **Blockchain side:** clone CoW's smart contracts as they are.
- **Backend:** NestJS.
- **Reads:** multicall at block X, batched.
- **Updates:** a WebSocket event listener for changes, running continuously.
- **Storage:** save only orders.

---

## 2. What works in this plan

| Idea | Verdict |
|---|---|
| Fork the contracts | Legal. The license is LGPL-3.0-or-later **[V]**. Changes to the LGPL code must stay under the same license. Have a lawyer review it before launch. |
| Multicall at block X for reads | Sound. It matches the existing `indexer` (read-optimized multicall, block-pinned reads, optional cache). |
| WebSocket listener for changes | Sound. Listen for `Trade`, `Settlement`, `Interaction` and `OrderInvalidated` **[V]**, all events in `GPv2Settlement`. |
| Store only orders | Right for chain data (the chain is the source of truth for fills), but orders are the whole product (see section 3). |

---

## 3. Why it is harder than it looks

1. **Orders are off-chain.** The contract only checks an order at settlement time **[V]**. The backend therefore has to do all of this:
   - Validate signatures (EIP-712, EIP-1271, pre-sign).
   - Check balances and allowances to the vault relayer.
   - Serve the quote endpoint, with gas and fee estimates.
   - Run the auction: send batches to solvers and pick winners.
   - Handle cancellations (off-chain and `invalidateOrder`), expiry and partial fills.
   - Pay solver rewards, track performance and slash.
2. **Nothing settles without solvers.** `settle()` has the `onlySolver` modifier, which calls `authenticator.isSolver(msg.sender)` **[V]**. A fresh deployment has an empty solver list, no routing and no liquidity access. Solvers are the real product.
3. **Balancer V2 Vault dependency.** The constructor takes `IVault vault_` and creates the vault relayer from it **[V]**. You need a Vault on every chain you target, or a modified contract. A modified contract is no longer an "exact clone".
4. **New addresses mean no trust.** Wallets, integrators and users recognise CoW's addresses. Your deployment needs its own audits, bug bounty and reputation.
5. **The backend already exists.** CoW's orderbook, autopilot and driver are open source in `cowprotocol/services` **[K]**. Decide between forking and running them, or rewriting in NestJS. A rewrite throws away years of edge-case fixes.
6. **Copying the design copies the economics.** Thin margins and the volume pruning described in the previous report apply to a clone as well. A clone has no distribution edge.

---

## 4. Decision: fork the services or rewrite in NestJS

| | Fork `cowprotocol/services` **[K]** | Rewrite in NestJS |
|---|---|---|
| Time to a working flow | Short | Long |
| Edge-case coverage | Inherited | Must be rebuilt |
| Team skills | Rust required | TypeScript, matches your stack |
| Control and customization | Medium | High |
| Fit with existing `indexer` | Separate system | Shares viem and multicall code |
| Risk | Complex deployment | Subtle auction and signing bugs |

**Suggested path:** keep the NestJS backend as the API and indexing layer. For the auction and solver engine, start from the open-source services for the reference behaviour. Do not rewrite signing or settlement-encoding logic from scratch. Use CoW's TypeScript contracts SDK for order hashing and signing **[K]**.

---

## 5. Proposed NestJS architecture (orders-only storage)

**Modules**
- `OrdersModule`: create, get, cancel and list orders. It validates signatures and stores them.
- `QuoteModule`: price and fee estimates, with a pluggable quote source.
- `AuctionModule`: builds batches from open orders and talks to solvers.
- `SolversModule`: registration, allow-list sync and scoring.
- `ChainModule`: viem clients, multicall reads pinned to block X, and the WebSocket event listener.
- `SettlementModule`: reconciles `Trade` events into order fill status.

**Order entity (suggested fields)**
- `uid` (order digest, owner, `validTo`) **[V]** structure.
- `owner`, `sellToken`, `buyToken`, `receiver`, `sellAmount`, `buyAmount`, `validTo`, `feeAmount`, `kind`, `partiallyFillable`, `sellTokenBalance`, `buyTokenBalance`, `appData` **[V for the order fields; K for appData]**.
- `signature`, `signingScheme`.
- `status`: open, fulfilled, partially filled, cancelled, expired.
- `executedSellAmount`, `executedBuyAmount` (from `Trade` events).
- `createdAt`, `chainId`.

**Reads at block X.** Batch these with the multicall: owner balances, allowances to the vault relayer, `filledAmount(orderUid)` **[V]** (public mapping), and `isSolver`.

**Events to index** **[V]:** `Trade(owner, sellToken, buyToken, sellAmount, buyAmount, feeAmount, orderUid)`, `Settlement(solver)`, `Interaction(target, value, selector)`, `OrderInvalidated(owner, orderUid)`.

**Reorg handling.** Track confirmed block depth, and re-read `filledAmount` after a reorg. Mark fills as final only after N confirmations.

---

## 6. Phases

| Phase | Goal | Output |
|---|---|---|
| **0. Prove the flow** (testnet) | Deploy the unmodified contracts, plus a Vault. Minimal NestJS orderbook with signing, order storage and one in-house solver. | A trade settles end to end. |
| **1. Auction and solver API** | Batch auction logic, a solver interface, and an RFQ instant-fill path for early liquidity. | Multiple solvers can compete. |
| **2. Open solvers and more chains** | Allow-list process, bonding, and monitoring. Add chains. | Public testnet. |
| **3. Security and launch** | LGPL legal review, external audit, bug bounty, front-end hardening. | Mainnet. |

---

## 7. Risks and open questions

- LGPL obligations for a modified fork, and for any code compiled with it.
- Balancer Vault availability per chain, or whether to modify the contracts.
- Who runs the first solvers, and what liquidity they route to.
- MEV and griefing: a fake order flood. Needs rate limits, balance checks and minimum sizes.
- The fee model. See the CIP-74 lessons in the previous report before choosing.
- A full solver incentive and slashing design, which I have not researched.

---

## 8. Immediate next steps

1. Read `GPv2VaultRelayer.sol`, `GPv2Signing.sol` and the allow-list contract, then confirm every **[K]** item.
2. Review `cowprotocol/services` and decide fork or rewrite.
3. Scaffold the NestJS app with the modules in section 5, reusing the viem and multicall code from `indexer`.
4. Deploy the contracts to a testnet and settle one order.
