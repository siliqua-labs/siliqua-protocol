"""The fixture is the recorded public pricing page (read 2026-12-01) with script, style and
svg removed."""

from datetime import UTC, datetime
from pathlib import Path

import pytest
from price_collectors.providers import cloudrift

PAGE = (Path(__file__).parent / "fixtures" / "cloudrift_pricing_recorded.html").read_text(
    encoding="utf-8"
)
NOW = datetime(2026, 12, 1, 16, 0, tzinfo=UTC)
HEADER = "".join(f"<th>{cell}</th>" for cell in cloudrift.HEADER)


def parse(html: str):
    return cloudrift.parse(html.encode("utf-8"), NOW)


def row(name="NVIDIA RTX 4090", price="$0.36", vram="24", action="Rent"):
    cells = [name, price, "$0.32", "$0.31"]
    tds = "".join(f"<td>{cell}</td>" for cell in cells)
    return f"<tr>{tds}<td><b>{vram}</b> <i>GB</i></td><td>{action}</td></tr>"


def page(*rows):
    return f"<table><tr>{HEADER}</tr>{''.join(rows)}</table><p>Prices can fluctuate.</p>"


def test_recorded_page_gives_the_rentable_4090_price():
    assert {o.gpu_class: o.price_micro_usd for o in parse(PAGE)} == {"4090": 360_000}


def test_rows_before_the_4090_are_read_past():
    upon_request = row("NVIDIA GB200 NVL72", "Upon request", "186", "Request")
    assert [o.price_micro_usd for o in parse(page(upon_request, row()))] == [360_000]


def test_a_listed_price_with_no_free_node_is_not_a_quote():
    assert parse(page(row(action="Request"))) == []


def test_another_vram_size_is_not_the_sku():
    with pytest.raises(ValueError, match="no row for"):
        parse(page(row(vram="48")))


def test_missing_header_fails_clearly():
    with pytest.raises(ValueError, match="header not found"):
        parse("<p>NVIDIA RTX 4090</p><p>$0.36</p>")


def test_a_rentable_row_without_an_exact_price_fails_clearly():
    with pytest.raises(ValueError, match="without an exact price"):
        parse(page(row(price="from $0.36")))


def test_an_unknown_action_fails_clearly():
    with pytest.raises(ValueError, match="layout changed at row"):
        parse(page(row(action="Join waitlist")))


def test_a_row_listed_twice_fails_clearly():
    with pytest.raises(ValueError, match="twice"):
        parse(page(row(), row(price="$0.40")))
