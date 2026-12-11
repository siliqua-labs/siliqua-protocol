"""The fixture is the recorded public GPU page (read 2026-12-12) with script, style and svg
removed."""

from datetime import UTC, datetime
from pathlib import Path

import pytest
from price_collectors.providers import empirio

PAGE = (Path(__file__).parent / "fixtures" / "empirio_gpu_cloud_recorded.html").read_text(
    encoding="utf-8"
)
NOW = datetime(2026, 12, 11, 18, 0, tzinfo=UTC)


def parse(html: str):
    return empirio.parse(html.encode("utf-8"), NOW)


def row(availability, price="$0.70", unit="/hour"):
    cells = ("RTX 4090", "24", "GB VRAM", "up to 8x per box", availability, price, unit)
    return "".join(f"<p>{cell}</p>" for cell in cells)


def test_recorded_page_gives_the_rtx_4090_price():
    assert [(o.gpu_class, o.price_micro_usd) for o in parse(PAGE)] == [("4090", 700_000)]


@pytest.mark.parametrize("availability", ["Capacity full", "0 available"])
def test_a_price_without_stock_is_not_a_quote(availability):
    assert parse(row(availability)) == []


@pytest.mark.parametrize(
    "html",
    [row("13 available", price="Spot from"), row("13 available", unit="/month"), "<p>x</p>"],
)
def test_a_changed_layout_fails(html):
    with pytest.raises(ValueError, match="layout changed"):
        parse(html)
