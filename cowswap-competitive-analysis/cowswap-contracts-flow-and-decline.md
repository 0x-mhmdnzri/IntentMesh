# CoW Protocol: Contracts, Exact Trade Flow, and Why Volume Fell

*Addendum to [cowswap-competitive-analysis.md](./cowswap-competitive-analysis.md).*

**Confidence labels:** **[V]** means verified from a source I read in this session. **[K]** means general protocol knowledge that I did not re-verify here, so check it against the source code or docs before building on it.

---

## 1. Are the contracts open source?

**Yes.**

- The core repo is **github.com/cowprotocol/contracts**. I read `GPv2Settlement.sol` from its `main` branch **[V]** ([raw file](https://raw.githubusercontent.com/cowprotocol/contracts/main/src/contracts/GPv2Settlement.sol)).
- The SPDX license header is **LGPL-3.0-or-later** **[V]**. You may use and modify the code, but modifications to the LGPL code must stay under the same license. A fork is legal. Check the exact terms with a lawyer before shipping one.
- The settlement contract is verified on Etherscan at `0x9008d19f58aabd9ed0d60971565aa8510560ab41` **[V]** ([Etherscan](https://goto.etherscan.com/address/0x9008d19f58aabd9ed0d60971565aa8510560ab41)). The same address is used on every supported chain **[V]** ([cow-rs note](https://github.com/0xSymbiome/cow-rs/commit/ead6cfe2ffb0bb4a48279f34e83a2bfaf59cbd65)).
- The GPv2VaultRelayer on Ethereum is `0xC92E8bdf79f0507f65a392b0ab4667716BFE0110` **[V]** (from the Etherscan result).
- Other open parts: the TWAP and ComposableCoW periphery contracts, the Hooks Trampoline, the Flash Loan Router and the TypeScript and Python SDKs ([docs index](https://docs.cow.bleu.builders/cow-protocol/reference/contracts/core/settlement)). Their repos are under github.com/cowprotocol **[K]**.
- **The solver and backend (autopilot, driver, orderbook) are also open source** in the cowprotocol/services repo **[K]**.

**Contract map**

| Contract | Role |
|---|---|
| `GPv2Settlement` | Entry point. Verifies orders and executes `settle()`. Only authorised solvers can call it. |
| `GPv2VaultRelayer` | The contract users **approve**. It pulls sell tokens only during a settlement. Settlement interactions to it are forbidden. |
| `GPv2AllowListAuthentication` | Allow-list of solvers. |
| `GPv2Signing` mixin | Verifies EIP-712, EIP-1271, ETH-sign and pre-sign signatures. |
| `CoWShed`, `ComposableCoW`, ETH-flow | Periphery for smart-contract wallets, programmatic orders and native-ETH sells **[K]**. |

---

## 2. Exact trade flow

**Walk-through: sell 1000 USDC for WETH.**

### Step 0: one-time approval (the only user transaction)
1. The user calls `USDC.approve(GPv2VaultRelayer, amount)` **[V]** (the relayer is the contract that pulls funds).
   - The approval goes to the **VaultRelayer**, not the Settlement contract.
   - CoW Swap added **partial approvals** in 2025, so users can approve only the needed amount ([2025 review](https://cow.fi/learn/cow-dao-2025-in-review)).
2. Selling native ETH is different. It uses a separate ETH-flow contract, which takes an on-chain transaction **[K]**.

### Step 1: get a quote (off-chain)
3. The frontend sends a quote request to the **orderbook API** (`POST /api/v1/quote`) **[K]**. Solvers estimate the price and gas fee.
4. The app shows the output amount, the network fee (taken from the sell token) and the protocol and partner fees.

### Step 2: sign the order (off-chain, no gas)
5. The user signs an **EIP-712** typed order with the fields below **[V]** (these fields appear in the settlement code: `sellToken`, `buyToken`, `receiver`, `sellAmount`, `buyAmount`, `validTo`, `feeAmount`, `kind`, `partiallyFillable`, `sellTokenBalance`, `buyTokenBalance`). `appData` is also part of the order **[K]**.
6. Smart-contract wallets sign through **EIP-1271** (`isValidSignature`) **[V]**. Another option is **pre-sign**: the wallet makes an on-chain `setPreSignature` call (the settlement contract tracks `preSignature`) **[V]**.
7. The frontend posts the order to the orderbook (`POST /api/v1/orders`). The order gets a UID made of the order digest, owner and `validTo` **[V]**.

### Step 3: batch auction (off-chain)
8. The **autopilot** collects open orders into an auction and sends it to every registered solver **[K]**.
9. Each solver computes a solution: tokens, **uniform clearing prices**, trades and interactions. It can use direct matching (coincidence of wants) and on-chain liquidity (Uniswap, Balancer, Curve and others) **[V]** ([docs](https://docs.cow.fi/llms-full.txt)).
10. The protocol picks the winning solution (fair combinatorial auction, with multiple winners possible in a batch) **[K for the multi-winner detail; V for the auction design]**.

### Step 4: on-chain settlement (the solver pays gas)
11. The winning solver calls **`GPv2Settlement.settle(tokens, clearingPrices, trades, interactions)`** **[V]**. The modifier `onlySolver` requires `authenticator.isSolver(msg.sender)` **[V]**.
12. Inside `settle` **[V]**, in this exact order:
    1. `executeInteractions(interactions[0])`. These are **pre-interactions**, for example a hook or approval.
    2. `computeTradeExecutions(...)`. For each trade:
       - `recoverOrderFromTrade` checks the signature.
       - It requires `validTo >= block.timestamp`, otherwise it reverts with "order expired".
       - It checks the limit price: `sellAmount * sellPrice >= buyAmount * buyPrice`, otherwise "limit price not respected".
       - It computes the executed amounts from the clearing prices and updates `filledAmount[orderUid]`. An over-fill reverts with "order filled".
       - It emits a `Trade` event.
    3. `vaultRelayer.transferFromAccounts(inTransfers)`. This pulls the user's USDC into the settlement contract. It works only if the approval from Step 0 exists.
    4. `executeInteractions(interactions[1])`. These are the **main interactions**, such as calls to Uniswap or Curve. Calls to the vault relayer are forbidden.
    5. `vault.transferToAccounts(outTransfers)`. This sends WETH to the receiver.
    6. `executeInteractions(interactions[2])`. These are **post-interactions**.
    7. It emits `Settlement(solver)`.
13. If anything reverts, the whole settlement reverts. The user pays nothing. The solver bears the failed gas cost.

### Step 5: result
14. The user receives at least the limit amount. Any surplus is shared according to the protocol's fee rules. CoW keeps 50% of quote improvement, subject to its cap ([dexwatch](https://dexwatch.com/guides/best-dex-aggregator/)).
15. The user can cancel before settlement: off-chain through the API (free) or on-chain with `invalidateOrder(orderUid)`. Only the owner can call it **[V]**.

**Key safety properties from the code [V]:**
- User funds move only inside `settle` or `swap`, and only for orders the user signed.
- The settlement contract's interactions cannot target the vault relayer.
- Each order UID has a fill counter, so it cannot be replayed.
- Orders cannot execute after `validTo`.

**What this means for you.** The design cleanly separates three things: a **user-signed intent**, an **off-chain competition** and a **single permissioned on-chain settle call**. An aggregator that copies it needs all three, plus a solver allow-list that you can make more open.

---

## 3. Why volume fell: what the evidence shows

I found five causes. The sources attribute them differently, and no source gives a clean split. I do not claim to know the exact weights.

### Cause 1: a deliberate fee change (best-documented)
- **CIP-74 (effective 8 Dec 2025)** introduced a **2 bps volume fee** and tied solver rewards to protocol revenue.
- The core team's own retrospective says: *"CoW Protocol volume dropped in this period by more than expected."* It attributes the drop largely to **"pruning" low-margin correlated-asset bots, particularly on L2s like Arbitrum and Base** ([CIP-74 retrospective](https://forum.cow.fi/t/cip-74-retrospective-aligning-rewards-with-revenue/3358)).
- The fee rate rose from about 2 bps to 5.6 bps, and the protocol became profitable on trades as small as $1k instead of only above $100k (same source).
- The fee was **visible in the interface** instead of hidden inside surplus. The team says this made CoW look worse on aggregators like DefiLlama for correlated assets (same source).
- On 3 Feb 2026 it cut the fee on correlated pairs from 2 bps to **0.3 bps**, because partners complained (same source).
- A delegate argued that even 0.3 bps is too high for stable swaps and that Spark can do the same swap for gas only (same source).

### Cause 2: the whole market shrank
- Aggregator volume fell about **59.5% YoY** in Q3 2026 ([Token Terminal](https://tokenterminal.com/explorer/studio/dashboards/50809417-b618-4674-8a55-d5e21c753628)).
- Q2 2026: aggregator volume fell about 18% QoQ and total spot DEX volume about 35% ([Q2 report](http://www.htx.com.jm/es-es/feed/community/21279695/?comment=1)).
- CoW says December 2025 volume dropped broadly, so the fee was not the only cause ([CIP-83 thread](https://forum.cow.fi/t/cip-83-replenishing-the-cow-team-grant-allocation/3310/20)).
- Even so, CoW's Q3 2026 volume fell 74.4% YoY against the sector's 59.5%, so CoW underperformed the market. CoW held 22.7% of sector volume.

### Cause 3: a strategic shift away from price-sensitive aggregator flow
- The team says it decided at the end of 2025 to **"stop competing for flow that doesn't pay for itself"** and to move toward **wallet-embedded demand** that monetizes better ([Q2 2026 report](http://www.htx.com.jm/es-es/feed/community/21279695/?comment=1)).
- Result: fees per unit of volume rose (5.8 bps against 2.0 bps a year earlier) while volume fell. Users grew +46.5% YoY, but trades got smaller.

### Cause 4: lost distribution and trust events
- An April 2026 **domain hijack** of cow.fi. The team says contracts were not compromised, but a meta-aggregator listing was lost and was still being negotiated back ([Q2 2026 report](http://www.htx.com.jm/es-es/feed/community/21279695/?comment=1)).
- The Aave DAO vs Aave Labs dispute over fee ownership of the CoW integration ([ChainCatcher](https://www.chaincatcher.com/en/article/2230070)). I found no evidence that it changed volume. It is a relationship risk.

### Cause 5: solver economics
- The team notes that rewards on small orders sometimes fall below solver operating costs, which tightens solver margin and could thin competition ([CIP-74 retrospective](https://forum.cow.fi/t/cip-74-retrospective-aligning-rewards-with-revenue/3358)).
- An academic study finds that CIP-74 shifted who captures value by order size ([arXiv](https://arxiv.org/html/2607.21955v1)). I only read its abstract snippet, so I can't summarise its results further.

**Note on "failing".** I found no evidence that the protocol is technically failing. The contracts have not been reported as exploited in the sources I read. The decline is a mix of a fee-driven pruning of low-margin flow, a sector downturn and some trust damage. Revenue, fees and gross profit were all **up YoY** in Q2 2026 even though volume was down 51%. Whether this is a healthy pivot or a slow loss of share is a judgement call. The valuation fell sharply (FDV down 46.5% YoY), which suggests the market is sceptical.

---

## 4. Implications for our DEX

1. **Reuse the architecture, not the brand.** The signed-intent, auction and permissioned-settle pattern is open source and proven. Checking LGPL obligations is the first legal task.
2. **The VaultRelayer approval pattern is a good trust model.** Users approve a narrow contract that can only pull funds during an authorised settlement.
3. **Fee design is the key lesson.** A visible flat fee drove away correlated-asset flow almost immediately. Decide up front whether you want that flow, and how to stop it costing you money.
4. **Intent execution also fails on speed.** Orders can expire or wait for an auction. An instant RFQ path is a differentiator.
5. **Protect distribution.** One compromised domain cost CoW a listing. Harden the front end and registry from day one.

---

## 5. Still missing (honest gaps)

- I could not load the docs site (docs.cow.fi) directly, and I used a mirror and search snippets for contract documentation.
- I did not read `GPv2VaultRelayer.sol`, `GPv2Signing.sol` or the services (solver and orderbook) code. Items marked **[K]** need checking there.
- I have no per-cause quantification of the volume decline. A proper one needs Dune data (volume by pair type and chain, before and after 8 Dec 2025).
- I did not find audit reports or an incident list for the contracts. Check their audit page and the Immunefi bounty page.

## 6. Sources

- [GPv2Settlement.sol (cowprotocol/contracts)](https://raw.githubusercontent.com/cowprotocol/contracts/main/src/contracts/GPv2Settlement.sol)
- [Etherscan: GPv2Settlement](https://goto.etherscan.com/address/0x9008d19f58aabd9ed0d60971565aa8510560ab41)
- [Etherscan: GPv2VaultRelayer](https://goto.etherscan.com/address/0xC92E8bdf79f0507f65a392b0ab4667716BFE0110)
- [CoW docs mirror: GPv2Settlement](https://docs.cow.bleu.builders/cow-protocol/reference/contracts/core/settlement)
- [CIP-74 retrospective](https://forum.cow.fi/t/cip-74-retrospective-aligning-rewards-with-revenue/3358)
- [CIP-83 thread](https://forum.cow.fi/t/cip-83-replenishing-the-cow-team-grant-allocation/3310)
- [CoW Protocol Q2 2026 report (repost)](http://www.htx.com.jm/es-es/feed/community/21279695/?comment=1)
- [CoW DAO 2025 review](https://cow.fi/learn/cow-dao-2025-in-review)
- [dexwatch aggregator guide](https://dexwatch.com/guides/best-dex-aggregator/)
- [arXiv: solver-reward reform](https://arxiv.org/html/2607.21955v1)
