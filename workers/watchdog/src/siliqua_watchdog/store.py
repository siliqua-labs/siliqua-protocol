from datetime import datetime, timedelta

import psycopg


def first_observation(conn: psycopg.Connection) -> datetime | None:
    return conn.execute("select min(observed_at) from price_observations").fetchone()[0]


def observation_gaps(
    conn: psycopg.Connection, start: datetime, end: datetime, max_gap: timedelta
) -> list[tuple[str, datetime, datetime]]:
    """Stretches longer than `max_gap` with no observation for a class.

    The window edges count as boundaries, so a class that is still quiet is reported while the gap
    is open. A class first observed inside the window is new, not quiet: it has no start edge. The database does the search: sending every timestamp out cost too much egress.
    """
    return conn.execute(
        "with seen as ("
        " select distinct gpu_class, observed_at from price_observations"
        " where observed_at >= %(start)s and observed_at <= %(end)s"
        " union all select id, %(start)s::timestamptz from gpu_classes c"
        " where exists (select 1 from price_observations p"
        " where p.gpu_class = c.id and p.observed_at < %(start)s)"
        " or not exists (select 1 from price_observations p where p.gpu_class = c.id)"
        " union all select id, %(end)s::timestamptz from gpu_classes)"
        " select gpu_class, previous, observed_at from ("
        " select gpu_class, observed_at,"
        " lag(observed_at) over (partition by gpu_class order by observed_at) as previous"
        " from seen) ordered"
        " where observed_at - previous > %(max_gap)s order by gpu_class, observed_at",
        {"start": start, "end": end, "max_gap": max_gap},
    ).fetchall()


def latest_by_source(conn: psycopg.Connection) -> dict[str, datetime]:
    rows = conn.execute("select source_id, max(observed_at) from price_observations group by 1")
    return dict(rows)
