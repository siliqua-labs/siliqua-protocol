import re
from pathlib import Path

from price_collectors.providers import (
    crusoe,
    empirio,
    hyperstack,
    nebius,
    runpod,
    texel,
    vastai,
    verda,
)

MIGRATIONS = Path(__file__).parents[3] / "db" / "migrations"


def listed_classes() -> set[str]:
    inserted = " ".join(
        match
        for path in MIGRATIONS.glob("*.sql")
        for match in re.findall(r"insert into gpu_classes[^;]*;", path.read_text(encoding="utf-8"))
    )
    return set(re.findall(r"\('(\w+)',", inserted))


def test_every_mapped_class_has_a_row_in_the_database():
    mapped = {
        *crusoe.CLASS_BY_CARD.values(),
        *empirio.CLASS_BY_CARD.values(),
        *hyperstack.CLASS_BY_ROW.values(),
        *nebius.CLASS_BY_ROW.values(),
        *runpod.GPU_CLASS_BY_ID.values(),
        *texel.CLASS_BY_LISTING.values(),
        *(rule[0] for rule in vastai.CLASS_RULES.values()),
        *verda.GPU_CLASS_BY_NAME.values(),
    }
    assert "b300" in mapped
    assert mapped <= listed_classes()
