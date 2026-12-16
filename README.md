<div align="center">

<img src="docs/assets/banner.png" alt="Siliqua: the price of a GPU hour, recomputable by anyone" width="100%">

# SILIQUA

**On-chain compute indexes and a weekly prediction market**

_The price of a GPU hour, computed by published rules._

[Website](https://siliqua.tech) &nbsp;·&nbsp; [X](https://x.com/SiliquaCompute) &nbsp;·&nbsp; [Contracts](contracts/announcement.md) &nbsp;·&nbsp; Status: **live on Robinhood Chain mainnet, contracts not audited**

### $SILQ contract address

```
0xa2025b907c4fef3f884fc915bef2d159c8e28943
```

<sub>Robinhood Chain (4663) &nbsp;·&nbsp; <a href="https://robinhoodchain.blockscout.com/token/0xa2025b907c4fef3f884fc915bef2d159c8e28943">View on Blockscout</a> &nbsp;·&nbsp; Check every character before you use it</sub>

[![CI](https://github.com/siliqua-labs/siliqua-protocol/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/siliqua-labs/siliqua-protocol/actions/workflows/ci.yml)
![Indexes](https://img.shields.io/badge/Indexes-GRI_%C2%B7_CMI-6d001a)
![Chain](https://img.shields.io/badge/Chain-Robinhood_4663-1a1a1a)
![Runtime](https://img.shields.io/badge/Runtime-Next.js_%C2%B7_TypeScript_%C2%B7_Python-f6f2ec)
![Contracts](https://img.shields.io/badge/Contracts-Solidity_%C2%B7_Foundry-1a1a1a)
![Audit](https://img.shields.io/badge/Audit-not_done-a1500b)

</div>

---

Siliqua computes two indexes and runs a weekly YES/NO market on top of the GPU rent index.

- **GRI (GPU Rent Index)** is the median on-demand rental price of a GPU class, in USD per GPU-hour, with 6 decimals. Classes: H100 80GB SXM, H200 SXM, B200, A100 80GB, RTX 4090 24GB. Signed values are stored on chain.
- **CMI (compute narrative share)** is the share of social attention held by each compute narrative, from 0 to 10,000 bps. It is computed daily and served by the API. It is not published on chain.
- **Market**: a weekly parimutuel market in USDG. It closes 24 hours before a 24-hour TWAP window of the hourly GRI, and the TWAP settles it.

Siliqua indexes are published data, not investment advice. Nothing here is a statement of fact about any provider, and no provider endorses it.

## Status

Live on Robinhood Chain mainnet (chain ID 4663) since 2026-12-02. Markets use real USDG, with a bet cap of 20 USDG. The contracts have not had an external audit. The earlier testnet deployment (46630) is listed in [contracts/announcement.md](contracts/announcement.md).

| Part                                     | State |
| ---------------------------------------- | --- |
| Website (`apps/web`)                     | Live at [siliqua.tech](https://siliqua.tech): indexes, narratives, markets, portfolio, methodology, oracle, data, docs, whitepaper and FAQ pages. Wallet connect, buy and the refund of a void market on mainnet. No mainnet market has settled yet, so claim has been run on testnet only |
| API (`services/api`)                     | Live. Indexes, narratives, markets and oracle status, rate limited |
| Price collectors, index engine, watchdog | Running. A class is published only with at least 5 valid sources after the outlier filter; otherwise the hour is marked and not published |
| CMI                                      | Farcaster and Bluesky, keyword classifier. X is off. The 500-post evaluation of the classifier is not done |
| Oracle contract and 3 operator nodes     | Running on mainnet |
| Relayer, indexer, market keeper          | Running on mainnet |
| Market contracts and fee router          | Deployed on mainnet, source verified on Sourcify and Blockscout (markets after the first four are not verified automatically) |
| Admin                                    | 2 of 3 Safe and a timelock with a 1 hour delay. The Safe pauses buying and removes an operator without the delay |
| Contract audit                           | Not done |

Addresses, deploy transactions, source verification status and trust boundaries are listed in [contracts/announcement.md](contracts/announcement.md). The methodology is still a draft: [GRI](docs/methodology/gri-v1.0.md) with its [amendments](docs/methodology/gri-v1.0-amendments.md) (GRI uses the median, not the mean in the original text), [CMI](docs/methodology/cmi-v1.0.md).

## How GRI is computed

1. Collectors read prices from each source every 10 minutes and store the raw observations with a payload hash.
2. For each class and hour, each source contributes one quote (the median of its observations in that hour).
3. Quotes further than `3 * max(1.4826 * MAD, 1% of median)` from the median are dropped.
4. With at least 5 quotes left, the GRI is their median (every weight is 1 in v1.0). Otherwise the hour is not published.
5. The market settles on the 24-hour TWAP of the hourly GRI. Empty hours are skipped and counted as stale. More than 6 stale hours in the window voids the market with a full refund.

All arithmetic is integer micro-USD with half-up rounding. No floating point touches a price. A monthly export with a SHA-256 manifest and a `verify` script recompute published hours without a database. Raw inputs are published only where source terms allow it, so not every hour can be recomputed from public data.

## Trust model

Three oracle operators, all from the Siliqua team, sign their own values (EIP-712). The contract drops values more than 1% from the median and needs at least 2 left. There is **no stake and no slashing in v1**. This is trust in one team, not economic security. Market contracts are immutable and pin the oracle address at creation. Pausing stops buying only; it never blocks claims or refunds.

## Repository

```
apps/web                   Next.js frontend
services/api               Fastify API and oracle report relayer
services/indexer           Reads oracle and market events into Postgres
services/market-keeper     Creates and settles the weekly markets
packages/siliqua-index     Pure index functions, shared by the engine and the oracle node
packages/chain             Chain and token configuration with a verified flag per value
packages/db                Database types and migrations runner
workers/price-collectors   Provider collectors
workers/social-collectors  Farcaster and Bluesky collectors for CMI
workers/index-engine       Hourly GRI, daily CMI, monthly export, verify
workers/oracle-node        One per operator: computes and signs
workers/watchdog           Coverage and freshness alerts
contracts                  Solidity contracts and Foundry tests
db/migrations              Plain SQL migrations
test-vectors               Golden vectors shared by every consumer
docs                       Specs, methodology and the integration guide
```

Stack: TypeScript (Next.js, Fastify, viem), Python 3.12, Postgres, Solidity with Foundry. Workspaces are pnpm for TypeScript and uv for Python.

## Run it locally

Needs Node 26, pnpm, uv, Python 3.12 and Docker. Foundry is needed only for the contracts. The services read environment variables and do not load `.env` themselves, so export it first.

```bash
git clone --recurse-submodules https://github.com/siliqua-labs/siliqua-protocol.git
cd siliqua-protocol
cp .env.example .env              # set POSTGRES_PASSWORD, DATABASE_URL and provider keys
set -a; . ./.env; set +a
docker compose up -d              # local Postgres, migrations apply on first start
pnpm install
uv sync --all-packages --python 3.12

uv run python -m price_collectors --once
uv run python -m index_engine --once
pnpm --filter @siliqua/api start
```

Frontend, in a second terminal:

```bash
API_BASE_URL=http://127.0.0.1:8080 pnpm --filter @siliqua/web dev
```

Without `API_BASE_URL` the pages show labelled sample data. Markets are live only when `CHAIN_ENV`, `RPC_URL` and `FACTORY_ADDRESS` are set as well.

Providers are off by default. Set `COLLECTOR_<NAME>_ENABLED=true` and the key where one is needed. Several providers need written permission before their prices may feed a published index. Check each provider's terms before enabling it.

Export a month and recompute it without a database (replace the month):

```bash
uv run python -m index_engine.export 2026-11 ./export
uv run python -m index_engine.verify ./export --sample 100
```

## Checks

```bash
pnpm lint
pnpm typecheck
pnpm -r test
DATABASE_URL=... uv run --python 3.12 pytest db packages workers
cd contracts && forge test
```

## Documents

- [Oracle spec](docs/spec/oracle-v1.md) and [market spec](docs/spec/market-v1.md)
- [Reading GRI from a contract or the API](docs/consuming-the-index.md)

## Out of scope

The $SILQ token and its launch are not part of this repository. Its address is read from configuration only.

## License

Not yet chosen.
