# Security Policy

Siliqua contracts hold real funds on Robinhood Chain mainnet and have not had an external audit. If you find a vulnerability, tell us privately first.

## How to report

Use GitHub private vulnerability reporting: [open a private report](https://github.com/siliqua-labs/siliqua-protocol/security/advisories/new). If that does not work for you, send a direct message to [@SiliquaCompute](https://x.com/SiliquaCompute) asking for a private channel, without the details.

Please include:

- What is affected: contract name and address, API route, service, Carat command or web page.
- Steps to reproduce, or a proof of concept. A Foundry test or a fork test is ideal.
- What an attacker could gain, and what it would cost them.
- The name to use if you want credit.

Do not open a public issue or pull request, or post on social media, for a security problem.

## What happens next

We aim to acknowledge a report within 3 business days and to keep you updated until it is resolved. These are targets, not guarantees. This is a small team.

Give us reasonable time to fix the problem before you publish details.

## Scope

In scope:

- Contracts in [`contracts/src/`](contracts/src/) deployed on Robinhood Chain mainnet (4663) or testnet (46630). Addresses are in [contracts/announcement.md](contracts/announcement.md).
- The API, indexer, market keeper and web application (`services/`, `apps/web/`).
- The oracle operator nodes, collectors and index engine (`workers/`, `packages/`).
- Carat (`carat/`).

Out of scope:

- Third-party contracts and services, including the USDG token, the chain, price providers, rental vendors and hosting. Report those to their own teams.
- Social engineering, phishing or physical attacks against team members.
- Denial-of-service and volumetric attacks.
- Findings that need a compromised admin, Safe or operator key.
- Reports from automated scanners with no demonstrated impact.
- The limits listed below, which are known and deliberate.

## Known limits

- The three oracle operators are one team. There is no stake and no slashing in v1, so two colluding operators can set a value.
- Market contracts are immutable. There is no admin path to rescue a running market. Pausing stops buying only.

## Testing rules

- Do not test against other people's wallets, funds or rentals.
- Test on a local fork or on Robinhood Chain testnet. Do not send exploit transactions to mainnet.
- Do not access, change or keep data beyond what is needed to show the problem.

If you act in good faith and follow these rules, we will not take legal action against you for your research.

There is no bug bounty program at this time.

## Supported versions

Only the code on `main` and the contracts listed in [contracts/announcement.md](contracts/announcement.md) are supported.
