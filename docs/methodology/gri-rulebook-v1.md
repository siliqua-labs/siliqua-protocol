# GRI rulebook v1

Effective 2026-12-12. This is the citable summary of how the GPU Rent Index (GRI) is defined, computed and published. It points to the documents that hold the detail. Where this page and a linked document differ, the linked document wins.

| Part | Document |
| --- | --- |
| Index definition and hourly computation | [gri-v1.0.md](gri-v1.0.md) |
| Changes made after v1.0 (median, B300 class) | [gri-v1.0-amendments.md](gri-v1.0-amendments.md) |
| Source admission, removal and weighting | [gri-source-rules.md](gri-source-rules.md) |
| Oracle contract and report format | [../spec/oracle-v1.md](../spec/oracle-v1.md) |
| Reading the data | [../history-api.md](../history-api.md), [../consuming-the-index.md](../consuming-the-index.md) |

## 1. What GRI is

The price of renting one GPU for one hour, in USD per GPU-hour, one value per hour per class. It is built from the on-demand prices that providers list. It is not a record of executed transactions, and it does not include spot, interruptible, reserved or bid prices, so it can differ from an index built from transactions.

## 2. Classes

RTX 4090, A100 80GB, H100 80GB SXM, H200 SXM, B200 and B300. One class is one SKU. A GPU name that does not match exactly one SKU is dropped, never guessed.

## 3. Hourly value

1. One quote per provider: the median of its valid on-demand observations in the hour.
2. Quotes further than `3 * max(1.4826 * MAD, 1% of the median)` from the median are dropped.
3. At least 5 quotes must remain, otherwise the hour is not published and is marked stale. Nothing is carried forward as live.
4. GRI is the median of the remaining quotes, rounded half up to the micro-USD. All sources have equal weight.

All arithmetic is integer or exact decimal. The same inputs and package version give the same value.

## 4. Publication

- Three operators each sign their own value for the hour. The contract drops any value more than 1% from the median of the operators, needs at least 2 left, and stores the median of those. Every operator value is emitted in an event.
- A value for an hour arrives on chain about an hour after the hour starts. Reports are accepted up to 3 hours late.
- A stored hour is never rewritten.
- Hours that were not published are shown as missing in the history API and on the public status page. Nothing is filled in.

## 5. Changes

A new methodology version takes effect no earlier than 14 days after it is announced. Adding or removing a source or a class under the source rules is not a version change; it is recorded in the amendments file and announced when it happens. Published hours are not rewritten by any change.

## 6. Limits

- Prices are listed, not transacted. A listed price can differ from what a renter pays.
- The oracle has three operators from one team, on an allowlist. There is no stake and no slashing in v1.
- The contracts are verified on Sourcify and Blockscout and are not audited.
- No values were published from 3 to 8 December 2026 because the relayer ran out of gas. The record is public on the status page.
- Best effort, with no uptime commitment.
