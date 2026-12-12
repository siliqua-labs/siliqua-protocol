# GRI source inclusion and weighting rules

Effective 2026-12-12. Section 1 and section 4 restate GRI methodology v1.0 and its amendments. Sections 2 and 3 govern sources added or removed from this date.

## 1. What counts as a source

- One source is one provider. A marketplace with many hosts counts as one source.
- A quote is on-demand, without commitment, in USD per GPU-hour, for exactly one listed class. Spot, interruptible, reserved and bid prices are excluded.
- Where the provider shows stock, a price with no stock is not a quote.
- A source's hourly quote is the median of its observations inside the hour.

## 2. Admitting a new source

A provider is added only if all of these hold:

1. It sets its own price. Aggregators are excluded, and so is a reseller whose prices follow another source, until independence is shown.
2. The price can be read from a documented API or a public page without bypassing a login, a block or robots.txt.
3. Its terms have been read and recorded, with an owner decision. A clause that bars index use means no admission without written permission.
4. The class can be identified exactly (memory size and form factor). Ambiguous names are dropped, not guessed.
5. It has been observed for 7 days without counting toward the index, with at least 90% of hours present. Its distance from the median over that week is recorded.
6. The collector has a test on a recorded response and fails on a layout change instead of guessing.

## 3. Removing or suspending a source

- Suspend at once: the provider asks us to stop, its terms change to bar this use, or the collector would have to get around a block.
- Review: no quote for 72 hours, or dropped by the outlier filter in more than half of the hours over 7 days. A source is not removed only because its price differs.
- Every change is dated and recorded in [gri-v1.0-amendments.md](gri-v1.0-amendments.md). Published hours are never rewritten.

## 4. Weighting

- All sources have weight 1.
- Quotes further than 3 * max(1.4826 * MAD, 1% of the median) from the median are dropped.
- The index is the median of the kept quotes.
- At least 5 kept sources, otherwise the hour is not published.

## 5. Changing the rules

- A new methodology version takes effect no earlier than 14 days after it is announced.
- Weighting, the outlier bound and the 5-source minimum are methodology and follow the 14-day notice. Adding or removing a source under sections 2 and 3 is not a version change, but is announced when it happens.
- Weights stay equal until there is data on rented volume. Listed prices give no basis for any other weight.
