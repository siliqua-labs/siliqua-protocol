# GRI history API

Every finalized hourly value of a GPU Rent Index, as stored by the oracle contract. Read-only, free, no key.

```
GET https://api.siliqua.tech/v1/indexes/{slug}/history
```

`slug` is one of `4090`, `a100`, `b200`, `b300`, `h100`, `h200`.

## Parameters

| Name | Meaning | Default |
| --- | --- | --- |
| `from` | First hour to include. ISO 8601 with a zone, or unix seconds | the first recorded hour |
| `to` | End of the range, not included | no end |
| `limit` | Points per page, 1 to 1000 | 168 |

## Response

```json
{
  "index": "GRI-H100",
  "indexId": "0x5f4173d72ba8e6e76182a9fe2ee366220e3e89a9ebfe36b16c1a6638dbcde573",
  "points": [
    {
      "hour": "2026-12-11T14:00:00Z",
      "valueMicroUsd": "4390000",
      "keptCount": 3,
      "submittedCount": 3,
      "methodologyVersion": 10000
    }
  ],
  "next": null
}
```

- Points are ordered oldest first. `next` is the `from` of the following page, or `null`.
- `hour` is the start of the hour the value describes.
- `valueMicroUsd` is USD per GPU-hour with 6 decimals, as a string.
- `keptCount` below `submittedCount` means an operator value was dropped for being more than 1% from the median.
- An hour that is not listed was not published. Nothing is filled in or carried forward.

## Limits

- 60 requests per minute per address. Above that the API answers 429.
- New values can take about a minute to appear.
- Errors have the shape `{"error": {"code": "...", "message": "..."}}`.
- To verify a value without this API, call `getSlot(indexId, timestamp)` on the oracle.
- Best effort, no uptime commitment. GRI comes from listed prices, and the oracle is run by one team.
