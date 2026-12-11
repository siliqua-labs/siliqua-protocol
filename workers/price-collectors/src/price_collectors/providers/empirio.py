"""EmpirioLabs public GPU page: https://platform.empiriolabs.ai/dashboard/gpu-cloud

On-demand list price, USD per GPU-hour. robots.txt allows this path by name. The terms bar
scraping of non-public service information (docs/sources.md): off unless
COLLECTOR_EMPIRIO_ENABLED=true. Only RTX 4090 was approved.
"""

import logging
import re
from datetime import datetime
from decimal import Decimal

import httpx

from price_collectors.html_text import visible_text_tokens
from price_collectors.observation import Observation, payload_sha256, price_to_micro_usd

NAME = "empirio"
API_KEY_ENV = None
PAGE_URL = "https://platform.empiriolabs.ai/dashboard/gpu-cloud"

# (name, VRAM in GB) -> class.
CLASS_BY_CARD = {("RTX 4090", "24"): "4090"}

AVAILABLE = re.compile(r"^\d+ available$")
FULL = "Capacity full"
PRICE = re.compile(r"^\$(\d+\.\d+)$")

log = logging.getLogger(__name__)


def fetch(client: httpx.Client, api_key: str | None) -> bytes:
    response = client.get(PAGE_URL, headers={"User-Agent": "price-collector/0.1"})
    response.raise_for_status()
    return response.content


def parse(payload: bytes, observed_at: datetime) -> list[Observation]:
    tokens = visible_text_tokens(payload.decode("utf-8"))
    digest = payload_sha256(payload)
    observations = []
    for (name, vram), gpu_class in CLASS_BY_CARD.items():
        price = _on_demand_price(tokens, name, vram)
        if price is not None:
            observations.append(
                Observation(
                    provider=NAME,
                    gpu_class=gpu_class,
                    price_micro_usd=price_to_micro_usd(price),
                    observed_at=observed_at,
                    payload_sha256=digest,
                )
            )
    log.info("empirio: %d observations", len(observations))
    return observations


def _on_demand_price(tokens: list[str], name: str, vram: str) -> Decimal | None:
    """The card's price, or None while it has no free capacity."""
    # A row is: name, VRAM, "GB VRAM", GPUs per box, availability, price, "/hour".
    starts = [i for i in range(len(tokens) - 6) if tokens[i : i + 3] == [name, vram, "GB VRAM"]]
    if len(starts) != 1:
        raise ValueError(f"empirio layout changed: {name} {vram} GB listed {len(starts)} times")
    availability, price, unit = tokens[starts[0] + 4 : starts[0] + 7]
    if availability == FULL:
        return None
    match = PRICE.match(price)
    if AVAILABLE.match(availability) is None or match is None or unit != "/hour":
        raise ValueError(f"empirio layout changed at the {name} row")
    return None if availability == "0 available" else Decimal(match.group(1))
