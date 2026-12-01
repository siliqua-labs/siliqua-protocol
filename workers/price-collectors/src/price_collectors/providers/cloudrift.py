"""CloudRift public pricing page: https://www.cloudrift.ai/pricing

USD per GPU-hour, on demand, from the server-rendered pricing table. The page says a row offers
Rent when a node is free and Request when none is, so only a Rent row is a quote. Only RTX 4090
is mapped (owner decision 2026-12-01). robots.txt allows the page. The terms forbid automated
access and commercial use without permission; the owner accepted the risk on 2026-12-01
(docs/sources.md). Off unless COLLECTOR_CLOUDRIFT_ENABLED=true.
"""

import logging
import re
from datetime import datetime
from decimal import Decimal

import httpx

from price_collectors.html_text import visible_text_tokens
from price_collectors.observation import Observation, payload_sha256, price_to_micro_usd

NAME = "cloudrift"
API_KEY_ENV = None
PAGE_URL = "https://www.cloudrift.ai/pricing"

# (name on the page, VRAM in GB) -> class.
CLASS_BY_ROW = {("NVIDIA RTX 4090", "24"): "4090"}

# The table header, then one seven-cell row per GPU: name, on demand, 1 month, 3 months, VRAM,
# the unit, and the action.
HEADER = ["Model", "On-Demand", "1 Month", "3 Month", "VRAM", "Rent or request"]
ROW_CELLS = 7
PRICE = re.compile(r"^\$(\d+(?:\.\d+)?)$")
RENTABLE = "Rent"
NOT_RENTABLE = "Request"

log = logging.getLogger(__name__)


def fetch(client: httpx.Client, api_key: str | None) -> bytes:
    response = client.get(PAGE_URL, headers={"User-Agent": "price-collector/0.1"})
    response.raise_for_status()
    return response.content


def parse(payload: bytes, observed_at: datetime) -> list[Observation]:
    rows = _rows(visible_text_tokens(payload.decode("utf-8")))
    missing = sorted(set(CLASS_BY_ROW) - set(rows))
    if missing:
        raise ValueError(f"cloudrift pricing layout changed: no row for {missing}")
    digest = payload_sha256(payload)
    observations = []
    for key, gpu_class in CLASS_BY_ROW.items():
        on_demand, action = rows[key]
        if action == NOT_RENTABLE:
            log.info("cloudrift: %s has no free node, no quote", gpu_class)
            continue
        match = PRICE.match(on_demand)
        if match is None:
            raise ValueError(f"cloudrift rents {key[0]!r} without an exact price: {on_demand!r}")
        observations.append(
            Observation(
                provider=NAME,
                gpu_class=gpu_class,
                price_micro_usd=price_to_micro_usd(Decimal(match.group(1))),
                observed_at=observed_at,
                payload_sha256=digest,
            )
        )
    log.info("cloudrift: %d rows, %d observations", len(rows), len(observations))
    return observations


def _rows(tokens: list[str]) -> dict[tuple[str, str], tuple[str, str]]:
    """(name, VRAM) -> (on-demand cell, action) for every row of the pricing table."""
    start = next(
        (i for i in range(len(tokens) - len(HEADER) + 1) if tokens[i : i + len(HEADER)] == HEADER),
        None,
    )
    if start is None:
        raise ValueError("cloudrift pricing layout changed: table header not found")
    rows: dict[tuple[str, str], tuple[str, str]] = {}
    position = start + len(HEADER)
    while position + ROW_CELLS <= len(tokens) and tokens[position + 5] == "GB":
        name, on_demand, _month, _quarter, vram, _unit, action = tokens[
            position : position + ROW_CELLS
        ]
        if action not in (RENTABLE, NOT_RENTABLE):
            raise ValueError(f"cloudrift pricing layout changed at row {name!r}: {action!r}")
        if (name, vram) in rows:
            raise ValueError(f"cloudrift lists {name!r} twice")
        rows[name, vram] = (on_demand, action)
        position += ROW_CELLS
    return rows
