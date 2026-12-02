# Testnet sign-off

Date: 2026-12-01. Chain: Robinhood Chain Testnet (46630). Contract addresses: `contracts/announcement.md`.

The owner approves the testnet results below as the basis for the mainnet deploy.

## Observed on testnet

First weekly cycle, betting closed 2026-11-29 12:00 UTC, TWAP window ending 2026-12-01 12:00 UTC.

| Market | Outcome | Paid to the test wallet (tUSDG) |
| --- | --- | --- |
| GRI-H100 | Settled, YES | 14.9 claimed |
| GRI-A100 | Settled, NO | 10.8 claimed |
| GRI-B200 | Settled, YES | 1.98 claimed |
| GRI-4090 | Void | 10 refunded |
| GRI-H200 | Void | 2 refunded |

- Claim and refund amounts were read from the indexed chain events on 2026-12-01.
- Fees of the three settled markets (0.2, 0.2 and 0.02 tUSDG) were swept, and the `FeeRouter` balance was 0 after distribution.

## Confirmed by the owner

- The void, tie and empty-pool branches are tested.
- The legal review is sufficient for launch.

## Gates the owner waived

`docs/ROADMAP.md` still lists these. This decision replaces them.

| Gate | Decision |
| --- | --- |
| Three weekly market cycles | One cycle is enough |
| 14-day oracle run and the 0.5% operator spread measure | Skipped |
| 30 days of raw data without a gap over 6 hours | Skipped |
| Operator-offline and key-rotation drills | Not required |
| Geoblock on the web and the API | Not required |
| Continuous integration | Not required; tests are run by hand |

## Pause drill

Run by the owner on the testnet `MarketFactory`, 2026-12-01. Events and block times read from the chain.

| Step | Time (UTC) | Block | Transaction |
| --- | --- | --- | --- |
| `pause()` | 17:16:55 | 159,869,679 | `0xd9ab181004df395f68b4fdf145a9665962b75663d6965301ce2e7f09d9502cbb` |
| `unpause()` | 17:24:27 | 159,870,578 | `0xaa7e2a49faa9e20ea8c37c3b773de3e8905e665002adf3a4a1dcea85f45e29ba` |

- While paused, the web ticket showed "Buying is paused." and the buy button was disabled. No buy transaction was sent to the paused contract; the on-chain revert is covered by the Foundry tests only.
- After the unpause, a 10 tUSDG YES buy on the GRI-4090 market succeeded (block 159,870,743, `0x0e0045a55b731c3d3bc6985e897a10db161442593e41f8da267139d31dec837c`).
