# سند طراحی فنی DEX Aggregator مبتنی بر CoW Protocol

**نسخه:** 0.1 — Draft / R&D | **تاریخ:** ۱۴ دسامبر ۲۰۲۶ | **وضعیت:** پیشنهادی، تأیید نشده برای Production

## ۱. خلاصه اجرایی

هدف، توسعه یک DEX Aggregator غیرامانی (Non-custodial) مبتنی بر سفارش‌های امضاشده و رقابت Solverها است. قراردادهای CoW نقطه شروع خواهند بود؛ NestJS مسئول API، Orderbook، orchestration و اتصال به زنجیره است. موتور محاسباتی و شبیه‌سازی باید از API ایزوله شوند. اولویت نخست، اثبات یک معامله کامل روی Testnet است، نه پیاده‌سازی تمام ویژگی‌های CoW.

**اصل طراحی:** NestJS for Orchestration, Rust (پیشنهادی) for Computation, Blockchain for Verification.

این سند سه فایل اولیه و تحلیل‌های مکالمه را ترکیب می‌کند. برچسب «منبع» یعنی مطلب در اسناد اولیه آمده؛ «پیشنهاد» یعنی تصمیم طراحی اضافه‌شده در تحلیل؛ «باز» یعنی نیازمند تحقیق یا تصمیم. علامت‌های V و K در منابع به ترتیب بیانگر ادعای بررسی نویسنده منبع و دانش تأییدنشده او هستند؛ این سند مستقلاً سورس، بازار یا Audit را اعتبارسنجی نکرده است.

## ۲. زمینه محصول و اهداف

**منبع:** CoW Swap رابط کاربری و CoW Protocol موتور اجرای Intent است. کاربر نتیجه مطلوب را امضا می‌کند، نه مسیر اجرای معامله. Solver می‌تواند سفارش‌های مکمل (Coincidence of Wants) را تطبیق دهد یا از نقدینگی DEXهای خارجی استفاده کند. تسویه اتمیک و رقابت Solverها مزایای بالقوه قیمت و کاهش MEV دارند؛ تضمین مطلق حذف MEV فرض نمی‌شود.

اهداف: سفارش Sell/Buy، قیمت محدودکننده، انقضا، Partial Fill، Quote، مزایده، Settlement، بازیابی وضعیت و API برای Walletها و Integratorها. RFQ برای مسیر سریع، Multi-chain، SDK و Agent-native API اهداف مراحل بعدی هستند. Cross-chain atomic execution، توکن حاکمیتی، Solver permissionless و بازنویسی کامل Rust خارج از محدوده MVP پیشنهادی‌اند.

### زمینه اقتصادی (ارقام گزارش اولیه، بدون اعتبارسنجی مستقل)

| شاخص | مقدار |
|---|---:|
| حجم ۲۰۲۴ / ۲۰۲۵ | 40.2B / 87B USD |
| حجم Q2 / Q3 2026 | 9.9B / 9.0B USD |
| کارمزد / درآمد / سود ناخالص Q2 2026 | 5.8M / 3.9M / 2.2M USD |
| سهم Ethereum از حجم Q2 | 92.6% |
| افت حجم Q3 نسبت به سال قبل | 74.4% |

منابع، CIP-74 و حذف جریان کم‌حاشیه، رکود بازار، تغییر تمرکز به B2B، ریسک توزیع و اقتصاد Solver را علت‌های احتمالی افت می‌دانند؛ سهم هر عامل معلوم نیست. نرخ کارمزد جفت‌های همبسته در دو سند صفر و 0.3 bps ذکر شده و نیازمند بررسی است. مزیت پیشنهادی: RFQ سریع، توزیع B2B، شبکه‌های کمتر پوشش‌داده‌شده و Agent API؛ هیچ‌کدام هنوز مزیت اثبات‌شده نیستند. ۵ bps روی یک میلیارد دلار حجم ماهانه معادل ۵۰۰ هزار دلار کارمزد ناخالص قبل از هزینه‌هاست، نه سود یا پیش‌بینی فروش.

## ۳. معماری منطقی و مرزهای سیستم

```mermaid
flowchart TD
  C[Wallet / Integrator / Agent] --> API[NestJS API]
  API --> O[Orderbook / PostgreSQL]
  API --> Q[Quote Worker]
  O --> A[Auction Coordinator]
  A --> S[Internal or External Solvers]
  S --> A
  A --> V[Simulation Pool]
  V --> A
  A --> W[Authorized Solver Submitter]
  W --> SC[GPv2Settlement / VaultRelayer / Vault]
  Q --> R[RPC Pool / Liquidity Snapshots]
  S --> R
  V --> R
  SC --> I[Chain Indexer: WS + Backfill]
  I --> O
  I --> R
  O --> B[Outbox / Event Bus]
```

**پیشنهاد:** Modular Monolith با Vertical Slice و Workerهای مستقل؛ NestJS API بدون State محلی حیاتی، PostgreSQL برای State پایدار، Redis برای Cache و NATS JetStream در صورت نیاز به پیام‌رسانی پایدار. استفاده از Rust یا سرویس‌های موجود CoW برای Solver/Auction نیازمند بررسی سازگاری و Benchmark است. مالکیت هر Auction برای هر دامنه اجرای زنجیره باید یکتا باشد (lease همراه fencing یا قفل پایدار). افزایش replica بدون کنترل مالکیت، مزایده و ارسال تکراری ایجاد می‌کند.

| ماژول | مسئولیت | وابستگی اصلی |
|---|---|---|
| OrdersModule | ایجاد، دریافت، لغو، اعتبارسنجی سفارش | DB، Signature، Chain |
| QuoteModule | قیمت، Gas، Fee، اعتبار زمانی Quote | Liquidity، RPC، Solver |
| AuctionModule | Snapshot، توزیع، Deadline، انتخاب راه‌حل | Orders، Solver، Simulation |
| SolversModule | ثبت، Allow-list، امتیاز، کنترل دسترسی | Authenticator، DB |
| ChainModule | viem، Multicall، RPC، دریافت Logs | RPC providers |
| SettlementModule | Submission tracking و Reconciliation | Events، DB |
| Risk/Policy (پیشنهاد) | محدودیت‌ها، کنترل توکن، سیاست Fee | Config، Orders |

### ساختار پیشنهادی مخزن

```text
apps/
  api/
  quote-worker/
  auction-worker/
  chain-worker/
  simulation-worker/
libs/
  orders/  quotes/  auctions/  solvers/
  settlement/  chain/  policies/
  persistence/  messaging/  observability/
solver/                  # Rust یا سرویس مرجع
contracts/               # fork با commit ثابت
infra/                   # Docker, migrations, deployment
tests/                   # unit, integration, fork, load
```

جداسازی deployment از جداسازی منطقی ماژول‌ها مستقل است. ماژول‌های دامنه نباید مستقیماً به viem یا ORM وابسته باشند؛ adapterها در مرز زیرساخت قرار گیرند.

## ۴. قراردادهای هوشمند و جریان معامله

| قرارداد | نقش طبق منابع |
|---|---|
| GPv2Settlement | بررسی سفارش و اجرای settle؛ فقط Solver مجاز |
| GPv2VaultRelayer | مقصد Approval و انتقال ورودی |
| GPv2AllowListAuthentication | مجوز Solver |
| GPv2Signing | EIP-712، EIP-1271، ETH-sign، pre-sign |
| Balancer V2 Vault (IVault) | وابستگی قرارداد و انتقال دارایی |
| ComposableCoW، CoWShed، ETH-flow | قابلیت‌های پیرامونی؛ بررسی تکمیلی لازم |

منبع دوم آدرس Settlement مرجع را `0x9008d19f58aabd9ed0d60971565aa8510560ab41` و VaultRelayer اتریوم را `0xC92E8bdf79f0507f65a392b0ab4667716BFE0110` اعلام کرده است. این‌ها آدرس Deployment پروژه جدید نیستند. برای هر chain باید deployment manifest شامل chainId، addresses، bytecode hash، ABI، deployment block و نسخه قرارداد تولید شود. مجوز LGPL-3.0-or-later طبق منبع؛ بررسی حقوقی قبل از انتشار الزامی است. وجود Vault و سازگاری آن در هر شبکه باید تأیید شود.

### جریان End-to-End

1. کاربر برای ERC-20 به VaultRelayer (نه Settlement) اجازه برداشت می‌دهد؛ Approval تراکنش On-chain است. Native ETH و pre-sign استثنا دارند.
2. Quote از API دریافت می‌شود: خروجی مورد انتظار، محدودیت قیمت، fee، gas و expiry.
3. Wallet سفارش EIP-712 را با domain مربوط به chain و قرارداد پروژه امضا می‌کند. EIP-1271 برای contract wallet و pre-sign مسیرهای جداگانه دارند.
4. API امضا، ساختار، انقضا، balance و allowance را بررسی و سفارش را idempotent ذخیره می‌کند؛ پذیرش تضمین اجرا نیست.
5. Autopilot/Auction Coordinator سفارش‌های واجد شرایط و Snapshot بلاک را انتخاب و به Solverها توزیع می‌کند.
6. Solverها راه‌حل شامل tokens، clearingPrices، trades و interactions تولید می‌کنند. انتخاب مطابق سیاست امتیازدهی و deadline انجام می‌شود؛ جزئیات fair combinatorial auction و چند برنده باید از سرویس مرجع بررسی شود.
7. راه‌حل منتخب با account صحیح Solver و state مشخص شبیه‌سازی می‌شود. Simulation تضمین موفقیت آینده نیست.
8. Solver مجاز `settle(tokens, clearingPrices, trades, interactions)` را ارسال می‌کند.
9. Chain Worker رویدادها را پردازش می‌کند؛ Fill ابتدا provisional و پس از سیاست finality شبکه نهایی می‌شود.

ترتیب داخل settle طبق منبع دوم: Pre-interactions → recover/validate orders و limit/expiry/fill checks → ثبت filledAmount و Trade event → vaultRelayer.transferFromAccounts → main interactions → vault.transferToAccounts → post-interactions → Settlement event. Revert تمام اثرهای همان تراکنش را بازمی‌گرداند؛ Solver هزینه Gas شکست را متحمل می‌شود. هزینه Approval مستقل است. لغو Off-chain مانع قطعی اجرای سفارش امضاشده خارج از Orderbook نیست؛ invalidateOrder روی زنجیره برای ابطال قطعی پس از finality مطرح است.

## ۵. API و قراردادهای تبادل داده (پیشنهادی)

| Endpoint | کاربرد |
|---|---|
| POST /api/v1/quote | Quote با محدودیت قیمت و expiry |
| POST /api/v1/orders | ثبت سفارش امضاشده و بازگرداندن UID |
| GET /api/v1/orders/{uid}?chainId=... | وضعیت، مقدار اجرا، finality |
| GET /api/v1/orders | فهرست صفحه‌بندی‌شده با فیلتر owner/chain/status |
| POST /api/v1/orders/{uid}/cancel | درخواست لغو احرازشده Off-chain |
| GET /internal/v1/auctions/{id} | Snapshot مجاز Solver |
| POST /internal/v1/auctions/{id}/solutions | ثبت solution قبل از deadline |

مسیرهای quote/orders از سند اولیه؛ سایر مسیرها پیشنهادی هستند. همه مقادیر uint256 در JSON به صورت رشته ده‌دهی منتقل شوند؛ از JavaScript Number برای مقادیر مالی استفاده نشود. Validation برای address، chainId، token decimals، مقادیر، signature size و payload limit انجام شود. خطاها شامل INVALID_SIGNATURE، ORDER_EXPIRED، INSUFFICIENT_ALLOWANCE، RPC_UNAVAILABLE، QUOTE_EXPIRED و AUCTION_CLOSED باشند. API version، correlationId، rate limit و idempotency key تعریف شوند. اطلاعات حساس Solver و سفارش قبل از انتشار مجاز نباید در Logs عمومی قرار گیرند.

## ۶. Persistence و مدل دامنه

**منبع:** Orders-only Storage؛ **پیشنهاد:** نگهداری حداقل داده عملیاتی برای Recovery، Audit و Reconciliation، نه کپی کامل بلاکچین.

| جدول | فیلدهای کلیدی پیشنهادی |
|---|---|
| orders | chain_id, uid, owner, receiver, sell_token, buy_token, sell_amount, buy_amount, fee_amount, valid_to, kind, partially_fillable, sell_token_balance, buy_token_balance, app_data, signature, signing_scheme, status, executed_sell_amount, executed_buy_amount, created_at, version |
| auctions | id, chain_id, snapshot_block, block_hash, deadline, status, policy_version |
| auction_orders | auction_id, chain_id, order_uid |
| solvers | id, chain_id, address, enabled, allowlist_status |
| solver_solutions | id, auction_id, solver_id, payload_hash, score, simulation_status, submitted_at |
| settlements | id, chain_id, auction_id, solver_id, tx_hash, nonce, status, block_hash |
| order_executions | chain_id, order_uid, tx_hash, log_index, block_hash, amounts, finality |
| chain_checkpoints | chain_id, consumer, block_number, block_hash |
| processed_chain_events | chain_id, block_hash, tx_hash, log_index, canonical |
| outbox_messages | id, aggregate_id, type, payload, created_at, published_at |
| fee_policies | id, version, chain_id, configuration, effective_from |

کلید سفارش `(chain_id, uid)`؛ UID از digest، owner و validTo ساخته می‌شود. نوع مبلغ PostgreSQL `numeric(78,0)` با محدودیت بازه uint256؛ TypeScript bigint در محاسبه. ایندکس‌های آغازین: `(chain_id,status,valid_to)` برای Auction، `(chain_id,owner,created_at)` برای history، unique روی هویت رویداد. ایندکس‌ها با EXPLAIN و بار واقعی ارزیابی شوند. ثبت تغییر وضعیت و Outbox در یک transaction؛ Consumer باید idempotent باشد. برای هر fill از داده canonical استفاده شود؛ حذف اثر reorg با journal یا rebuild projection صورت گیرد.

### وضعیت سفارش و تسویه

```mermaid
stateDiagram-v2
  [*] --> Open
  Open --> PartiallyFilled
  Open --> Fulfilled
  Open --> Cancelled
  Open --> Expired
  PartiallyFilled --> Fulfilled
  PartiallyFilled --> Cancelled
  PartiallyFilled --> Expired
```

وضعیت تجاری و finality دو محور مستقل هستند. لغو API و ابطال On-chain جدا ثبت شوند. Settlement states پیشنهادی: Created → Simulated → Submitted → Mined → Confirmed؛ Failed، Replaced، Reorged مسیرهای جایگزین. Reorg ممکن است Fulfilled را به Open یا PartiallyFilled بازگرداند. هنگام timeout ارسال تراکنش، ابتدا nonce/tx hash بررسی شود؛ retry کورکورانه ممنوع است.

## ۷. Blockchain integration و بازیابی

خواندن balance، allowance، filledAmount و isSolver با Multicall در بلاک X؛ cache key شامل chainId، block hash/number و call arguments. استفاده از block hash در صورت پشتیبانی RPC، یا کنترل hash پس از read. Multicall کاهش round trip است، نه کاهش تعداد عملیات EVM. Snapshot قدیمی ممکن است نامعتبر شود.

رویدادهای منبع: `Trade(owner,sellToken,buyToken,sellAmount,buyAmount,feeAmount,orderUid)`، `Settlement(solver)`، `Interaction(target,value,selector)` و `OrderInvalidated(owner,orderUid)`.

```mermaid
flowchart LR
  WS[WebSocket] --> N[Normalize]
  RPC[eth_getLogs backfill] --> N
  N --> D[Deduplicate + canonical check]
  D --> T[DB transaction: projection + checkpoint + outbox]
  T --> F[Finality / reconciliation]
```

WebSocket مسیر کم‌تأخیر است؛ RPC backfill مسیر بازیابی. هنگام reconnect از checkpoint آخر با overlap مناسب خوانده شود. ترتیب block/transaction/log رعایت شود. اختلاف hash موجب توقف projection متاثر، یافتن common ancestor و بازپخش canonical logs می‌شود. پس از reorg، filledAmount دوباره خوانده شود. N confirmations برای هر شبکه تصمیم باز است؛ شبکه‌های L2 سیاست finality متفاوت دارند. Provider pool دارای health check، timeout، bounded retry با jitter، circuit breaker، quota و concurrency budget باشد.

## ۸. گلوگاه‌های پردازشی و مدل ظرفیت

رتبه‌بندی زیر فرضیه مهندسی است؛ اندازه‌گیری نشده است. موقعیت Solver (داخلی یا خارجی)، تعداد سفارش باز، تعداد Quote و رفتار RPC تعیین‌کننده‌اند.

| مؤلفه | نوع فشار | عامل تشدید | اقدام |
|---|---|---|---|
| Solver / Routing | CPU-bound | تعداد سفارش، pool، hop، candidate | Process مستقل، pruning، parallelism، deadline |
| Simulation | CPU در EVM / I/O در API | تعداد candidate و پیچیدگی calldata | Pool مستقل، prefilter، concurrency cap |
| Auction | Deadline + CPU/I/O | snapshot بزرگ، fan-out، solver latency | bounded deadline، مالکیت یکتا، scoring deterministic |
| RPC / Multicall | I/O و quota | read amplification، provider failure | batching، cache، backpressure |
| Quote | CPU/I/O | نسبت Quote به Order، bot traffic | snapshot cache، dedup، rate limit |
| Chain Indexer | I/O و DB | burst logs، reorg، backfill | checkpoint، batch write، replay |
| Signature | CPU یا RPC | EIP-1271، payload flood | early validation، rate limit، isolate if measured |
| Orderbook | DB I/O | open-order scans، update contention | index، pagination، pool budget |

**MVP:** RPC و Quote محتمل‌ترین محدودیت؛ **Growth:** Auction/Simulation؛ **Scale:** Solver داخلی و هزینه محاسبات. در صورت Solver خارجی، هزینه CPU آن عمدتاً خارج از backend است اما fan-out، validation و latency باقی می‌ماند.

### محاسبات نمونه (نه ظرفیت تأییدشده)

- Matching ساده تمام جفت‌ها: n(n−1)/2. برای ۱۰۰۰ سفارش ۴۹۹٬۵۰۰ و برای ۵۰۰۰ سفارش ۱۲٬۴۹۷٬۵۰۰ جفت. الگوریتم واقعی الزاماً O(n²) نیست؛ دسته‌بندی pair و pruning لازم است.
- ۱۰۰۰ Order/s × چهار read = ۴۰۰۰ عملیات خواندن/s. با batch ایده‌آل ۱۰۰تایی، حدود ۴۰ RPC request/s، اما همان ۴۰۰۰ subcall؛ latency، اندازه calldata و quota باید اندازه‌گیری شوند.
- ۱۰ Solver × ۲۰ solution = حداکثر ۲۰۰ candidate در مثال. اگر هر simulation میانگین ۲۰۰ms داشته باشد و ۲۰ slot هم‌زمان در دسترس باشد، حد نظری حدود ۲s بدون overhead است. با deadline کوتاه‌تر باید تعداد candidate یا زمان پردازش کاهش یابد.
- CPU cores تقریبی = نرخ job × CPU-seconds هر job / utilization هدف. مثال فرضی ۱۰۰ job/s × 0.05 CPU-s / 0.7 ≈ ۸ هسته. I/O wait در این محاسبه CPU لحاظ نمی‌شود.
- قانون Little: concurrent in-flight ≈ arrival rate × mean latency. Queue نامحدود به حافظه و latency فشار وارد می‌کند.

### جداسازی پردازشی

Node.js برای I/O async مناسب است؛ Promise.all محاسبات JS را روی چند هسته موازی نمی‌کند. Worker threads یا child process برای CPU-bound؛ Rust یک گزینه پیشنهادی است نه پیش‌نیاز اثبات‌شده. API نباید منتظر اجرای طولانی Auction بماند. Quote synchronous با timeout محدود؛ Settlement asynchronous با status endpoint. Workerها باید queue bounded، deadline propagation، cancellation، admission control و اولویت traffic داشته باشند. NATS/Redis انتخاب پیشنهادی است؛ برای MVP می‌توان با DB-backed jobs شروع کرد اگر recovery و ownership تضمین شوند.

| سرویس | سیگنال Scaling | محدودیت |
|---|---|---|
| API | RPS، p99، event-loop lag | DB/RPC connection budget |
| Quote | latency، queue age | snapshot freshness |
| Solver | CPU، solution duration | deadline، memory |
| Simulation | in-flight، latency | RPC quota / EVM resources |
| Auction | deadline miss، duration | single owner per domain |
| Chain Worker | block lag | ordering و provider quota |

## ۹. امنیت و ریسک

| تهدید | کنترل پیشنهادی |
|---|---|
| سفارش جعلی یا flood | rate limit per owner/integrator/IP، محدودیت اندازه، early validation |
| replay و cross-chain signature | domain separation، UID uniqueness، filledAmount checks |
| دستکاری Solver یا راه‌حل | allowlist، validation، simulation، scoring audit، policy version |
| سرقت کلید Solver | signer ایزوله، KMS/HSM سازگار، محدودیت دسترسی، rotation |
| Token غیرمتعارف | allowlist اولیه، بررسی fee-on-transfer/rebasing و رفتار قرارداد |
| RPC stale یا دستکاری‌شده | block identity check، provider redundancy، reconciliation |
| Reorg و duplicate | canonical event journal، idempotent consumers، finality policy |
| حمله Frontend/DNS | registrar lock، MFA، CI/CD controls، CSP، manifest verification |
| MEV | private submission در صورت امکان، limit enforcement، بررسی interactionها |
| تغییر قرارداد | pin commit، differential tests، independent audit، bug bounty |

AI Agent تنها Intent ساختاریافته پیشنهاد می‌کند؛ policy deterministic، wallet authorization و simulation جدا هستند. Agent نباید به کلید خصوصی کاربر یا اختیار نامحدود امضا دسترسی داشته باشد. مدل incentive، bonding و slashing هنوز طراحی نشده؛ پذیرش Solver عمومی تا تعیین مسئولیت و کنترل ریسک به تعویق افتد.

## ۱۰. قابلیت اطمینان، Observability و تست

OpenTelemetry برای trace از quote تا settlement، Prometheus/Grafana برای metrics. شناسه‌های auctionId، orderUid، chainId و txHash در trace/log؛ از high-cardinality labels در metric خودداری شود. متریک‌های اصلی: API p50/p95/p99، event-loop lag، heap/GC، CPU، DB pool saturation، RPC p99/error/rate limit، cache hit، queue age/depth، block lag، auction duration/deadline miss، solution time، simulation latency/revert، settlement revert، reconciliation discrepancy. مقادیر SLO و alert پس از baseline تعیین شوند؛ نمونه‌های عددی این سند تعهد سرویس نیستند.

تست‌ها: unit برای amount/signature/domain/expiry، integration برای PostgreSQL و RPC adapters، differential tests با CoW SDK/contract مرجع، Foundry fork tests برای settle و limit/partial fills، integration برای outbox و idempotency، chaos برای قطع WS/RPC و restart، reorg مصنوعی، آزمون nonce/replacement، security fuzzing، load test برای quote-heavy و auction-heavy، soak test برای memory leak. معیار قبول: عدم overfill، عدم ثبت دوباره اثر event، بازیابی بدون gap، عدم پذیرش solution خارج deadline، و عدم از دست رفتن سفارش ثبت‌شده پس از restart.

Load test مرحله‌ای: baseline تک‌سرویس → افزایش Quote RPS → افزایش تعداد open orders → افزایش Solver fan-out و candidate → RPC throttling → تست ترکیبی و recovery. اندازه‌گیری throughput پایدار، tail latency، هزینه به ازای Quote/Settlement و deadline misses؛ تعیین سقف ظرفیت با اولین نقض SLO نه فقط CPU=100%. Backup PostgreSQL و تست restore؛ RPO/RTO با مالک محصول تعیین شوند.

## ۱۱. نقشه راه و معیار خروج

| فاز | خروجی | معیار خروج |
|---|---|---|
| 0 — Feasibility | قراردادهای Testnet، Vault، Orderbook، یک Solver | معامله E2E با امضای معتبر و reconciliation پس از restart |
| 1 — Auction/RFQ | Solver API، Snapshot، scoring، simulation، مسیر RFQ | حداقل دو Solver رقابت کنند؛ deadline و failure tests پاس شوند |
| 2 — Scale/Multi-chain | worker isolation، backfill/reorg، monitoring، chain adapters | load test و recovery pass؛ سیاست شبکه مشخص |
| 3 — Security/Mainnet | Audit، حقوقی، key management، bug bounty، launch controls | رفع findings بحرانی و تأیید launch gate |
| 4 — Differentiation | SDK، Agent API، integrator dashboard | pilot واقعی و اندازه‌گیری conversion و unit economics |

منابع چهار فاز ۰ تا ۳ دارند؛ فاز ۴ و معیارهای خروج توسعه پیشنهادی‌اند. سند تجاری RFQ-first و سند فنی PoC settlement-first را پیشنهاد می‌کنند؛ تصمیم تلفیقی: ابتدا اثبات settle، سپس RFQ برای عرضه اولیه و توسعه auction رقابتی در فاز ۱.

## ۱۲. تصمیم‌های معماری و مسائل باز

| ADR | تصمیم پیشنهادی | وضعیت |
|---|---|---|
| ADR-01 | Hybrid: NestJS + reuse CoW services/Rust | بررسی سازگاری و هزینه عملیات |
| ADR-02 | PostgreSQL + operational journal | پیشنهادی |
| ADR-03 | Block-pinned reads + WS/backfill | پیشنهادی، نیازمند تست |
| ADR-04 | Separate API/CPU worker | پیشنهادی |
| ADR-05 | Redis/NATS در صورت نیاز قابل اثبات | مشروط |
| ADR-06 | Single-chain MVP | شبکه هنوز انتخاب نشده |
| ADR-07 | Fee/solver incentive | باز |
| ADR-08 | Auction scoring و multi-winner | باز |

موارد حل‌نشده: بررسی کامل GPv2VaultRelayer، GPv2Signing و authenticator؛ مطالعه orderbook/autopilot/driver و SDK با commit ثابت؛ انتخاب chain و Vault؛ liquidity sources و اولین Solver؛ بررسی Audit و LGPL؛ سیاست cancel/finality؛ معیار scoring؛ کارمزد و reward/slashing؛ SLO، TPS هدف، بودجه RPC، ظرفیت و هزینه. داده بازار، سهم رقبا و نرخ کارمزد منابع مستقل تأیید نشده‌اند.

## ۱۳. اقدام‌های فوری به ترتیب اولویت

1. تثبیت نسخه قرارداد و مطالعه سورس سرویس‌های مرجع و مجوز؛ انتخاب یک شبکه و بررسی Vault.
2. تعریف مدل Order و تست بردارهای EIP-712/UID با SDK مرجع؛ اجرای قرارداد روی محیط Testnet.
3. ساخت minimal NestJS Orderbook، Quote adapter و Solver داخلی؛ اجرای اولین settle.
4. پیاده‌سازی Chain Worker با backfill و reorg؛ اثبات recovery پس از restart.
5. اندازه‌گیری baseline RPC، CPU، Quote latency و Simulation؛ تصمیم درباره Rust، message broker و sizing بر اساس نتیجه.
6. طراحی Auction deadline، scoring و سیاست اقتصادی؛ اضافه‌کردن Solver دوم و RFQ.
7. تدوین Threat Model، انجام audit و تصمیم go/no-go پیش از Mainnet.

## ۱۴. منابع و حدود اعتبار

- S1: `cowswap-competitive-analysis.md`، بخش‌های ۱ تا ۱۲؛ بازار، مدل درآمد، رقبا و استراتژی.
- S2: `cowswap-contracts-flow-and-decline.md`، بخش‌های ۱ تا ۶؛ قراردادها، جریان معامله و علت افت حجم.
- S3: `clone-plan-nestjs-backend.md`، بخش‌های ۱ تا ۸؛ امکان‌سنجی، ماژول‌ها، Order entity و مراحل.
- تحلیل‌های تکمیلی مکالمه: Persistence توسعه‌یافته، معماری worker، گلوگاه‌ها، capacity model، security و roadmap.
- مراجع معرفی‌شده در منابع (در این سند مجدداً بررسی نشده‌اند): https://github.com/cowprotocol/contracts ، https://github.com/cowprotocol/services ، https://docs.cow.fi/ ، https://forum.cow.fi/t/cip-74-retrospective-aligning-rewards-with-revenue/3358

**نتیجه:** این سند baseline طراحی و R&D است، نه مشخصات قطعی Production. هیچ Benchmark واقعی، audit مستقل یا انتخاب نهایی chain انجام نشده است. تصمیم نهایی پس از PoC و تست ظرفیت گرفته شود.
