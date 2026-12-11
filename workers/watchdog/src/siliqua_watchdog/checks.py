from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

# Plan gate N3: no raw-coverage gap over 6 hours.
MAX_COVERAGE_GAP = timedelta(hours=6)


@dataclass(frozen=True)
class Finding:
    key: str
    message: str


def coverage_findings(gaps: Sequence[tuple[str, datetime, datetime]]) -> list[Finding]:
    """One finding per (class, before, after) stretch with no observation."""
    return [
        Finding(
            key=f"coverage:{gpu_class}:{before.isoformat()}",
            message=(
                f"{gpu_class}: no observation from {before:%Y-%m-%d %H:%M} to"
                f" {after:%Y-%m-%d %H:%M} UTC ({after - before})"
            ),
        )
        for gpu_class, before, after in gaps
    ]


def stale_sources(
    latest_by_source: Mapping[str, datetime],
    expected: Collection[str],
    now: datetime,
    max_age: timedelta,
) -> list[Finding]:
    """Report enabled sources whose newest observation is too old, or that never reported."""
    findings = []
    for source in sorted(expected):
        latest = latest_by_source.get(source)
        if latest is None:
            findings.append(Finding(f"freshness:{source}", f"{source}: no observation yet"))
        elif now - latest > max_age:
            findings.append(
                Finding(
                    f"freshness:{source}",
                    f"{source}: last observation {latest:%Y-%m-%d %H:%M} UTC is {now - latest} old",
                )
            )
    return findings
