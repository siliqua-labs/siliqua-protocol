"""The fixture is the recorded public pricing page (read 2026-12-11) with script, style and
svg removed."""

from datetime import UTC, datetime
from pathlib import Path

import pytest
from price_collectors.providers import crusoe

PAGE = (Path(__file__).parent / "fixtures" / "crusoe_pricing_recorded.html").read_text(
    encoding="utf-8"
)
NOW = datetime(2026, 12, 11, 17, 0, tzinfo=UTC)


def parse(html: str):
    return crusoe.parse(html.encode("utf-8"), NOW)


def page(cards, prices):
    parts = ["GPU model", "On-demand"]
    for card in cards:
        parts.extend(card)
    for price in prices:
        parts.extend([price] if price == "Contact sales" else [price, "/", "GPU-hr"])
    return "".join(f"<p>{part}</p>" for part in [*parts, "CPU instances pricing"])


H200 = ("NVIDIA H200", "141GB", "HGX")
H100 = ("NVIDIA H100", "80GB", "HGX")


def test_recorded_page_gives_the_two_approved_classes():
    prices = {o.gpu_class: o.price_micro_usd for o in parse(PAGE)}
    assert prices == {"h200": 5_400_000, "b300": 9_900_000}


def test_a_card_without_a_list_price_keeps_the_others_aligned():
    html = page([("NVIDIA GB300", "288GB", "NVL72"), H200], ["Contact sales", "$5.40"])
    assert [o.price_micro_usd for o in parse(html)] == [5_400_000]


def test_h200_sold_by_contact_only_gives_no_quote():
    assert parse(page([H200, H100], ["Contact sales", "$4.50"])) == []


def test_a_different_number_of_prices_fails_instead_of_shifting():
    with pytest.raises(ValueError, match="2 GPU cards but 1 prices"):
        parse(page([H200, H100], ["$5.40"]))


def test_a_card_listed_twice_fails():
    with pytest.raises(ValueError, match="listed twice"):
        parse(page([H200, H200], ["$5.40", "$5.50"]))


def test_missing_header_fails_clearly():
    with pytest.raises(ValueError, match="header not found"):
        parse("<p>NVIDIA H200</p><p>$5.40</p>")
