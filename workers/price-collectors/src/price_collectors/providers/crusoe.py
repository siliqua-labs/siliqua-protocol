"""Crusoe public GPU pricing page: https://www.crusoe.ai/cloud/pricing

On-demand list price, USD per GPU-hour. robots.txt allows the page. The terms read bar
derivative works of the Services (docs/sources.md): off unless COLLECTOR_CRUSOE_ENABLED=true.

The page prints the GPU cards and then the prices as two separate runs of text, paired only by
order, so any difference in their number fails the read.
"""

import logging
import re
from datetime import datetime
from decimal import Decimal

import httpx

from price_collectors.html_text import visible_text_tokens
from price_collectors.observation import Observation, payload_sha256, price_to_micro_usd

NAME = "crusoe"
API_KEY_ENV = None
PAGE_URL = "https://www.crusoe.ai/cloud/pricing"

# (name, memory, form factor) -> class. Only the classes the owner approved for Crusoe.
CLASS_BY_CARD = {
    ("NVIDIA H200", "141GB", "HGX"): "h200",
    ("NVIDIA B300", "288GB", "HGX"): "b300",
}

HEADER = ["GPU model", "On-demand"]
MEMORY = re.compile(r"^\d+GB$")
FORM_FACTORS = ("HGX", "SXM", "PCIe", "NVL72")
PRICE = re.compile(r"^\$(\d+\.\d+)$")
NO_PRICE = "Contact sales"

log = logging.getLogger(__name__)


def fetch(client: httpx.Client, api_key: str | None) -> bytes:
    response = client.get(PAGE_URL, headers={"User-Agent": "price-collector/0.1"})
    response.raise_for_status()
    return response.content


def parse(payload: bytes, observed_at: datetime) -> list[Observation]:
    tokens = visible_text_tokens(payload.decode("utf-8"))
    prices = _card_prices(tokens)
    digest = payload_sha256(payload)
    observations = [
        Observation(
            provider=NAME,
            gpu_class=gpu_class,
            price_micro_usd=price_to_micro_usd(prices[card]),
            observed_at=observed_at,
            payload_sha256=digest,
        )
        for card, gpu_class in CLASS_BY_CARD.items()
        if prices.get(card) is not None
    ]
    log.info("crusoe: %d cards, %d observations", len(prices), len(observations))
    return observations


def _card_prices(tokens: list[str]) -> dict[tuple[str, str, str], Decimal | None]:
    position = next(
        (i for i in range(len(tokens) - 1) if tokens[i : i + len(HEADER)] == HEADER), None
    )
    if position is None:
        raise ValueError("crusoe pricing layout changed: GPU price header not found")
    position += len(HEADER)

    cards: list[tuple[str, str, str]] = []
    while position + 1 < len(tokens) and tokens[position].startswith(("NVIDIA ", "AMD ")):
        name, memory = tokens[position : position + 2]
        if MEMORY.match(memory) is None:
            raise ValueError(f"crusoe pricing layout changed at card {name!r}")
        position += 2
        form = ""
        if position < len(tokens) and tokens[position] in FORM_FACTORS:
            form = tokens[position]
            position += 1
        cards.append((name, memory, form))

    prices: list[Decimal | None] = []
    while position < len(tokens):
        if tokens[position] == NO_PRICE:
            prices.append(None)
            position += 1
            continue
        match = PRICE.match(tokens[position])
        if match is None or tokens[position + 1 : position + 3] != ["/", "GPU-hr"]:
            break
        prices.append(Decimal(match.group(1)))
        position += 3

    if not cards or len(cards) != len(prices):
        raise ValueError(
            f"crusoe pricing layout changed: {len(cards)} GPU cards but {len(prices)} prices"
        )
    if len(set(cards)) != len(cards):
        raise ValueError("crusoe pricing layout changed: a GPU card is listed twice")
    return dict(zip(cards, prices, strict=True))
