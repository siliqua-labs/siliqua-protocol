from index_engine import migrate


def test_carat_migrations_are_skipped_and_the_rest_keep_their_order(tmp_path):
    for name in [
        "0002_b.sql",
        "0001_a.sql",
        "0008_carat.sql",
        "0009_carat_wallets.sql",
        "0010_c.sql",
    ]:
        (tmp_path / name).write_text("select 1;")
    (tmp_path / "notes.txt").write_text("not sql")
    files = migrate.pending_files(tmp_path, set())
    assert [p.name for p in files] == ["0001_a.sql", "0002_b.sql", "0010_c.sql"]


def test_recorded_files_are_not_applied_again(tmp_path):
    for name in ["0001_a.sql", "0002_b.sql"]:
        (tmp_path / name).write_text("select 1;")
    assert [p.name for p in migrate.pending_files(tmp_path, {"0001_a.sql"})] == ["0002_b.sql"]


class FakeConn:
    def __init__(self, done=(), fail_on=None):
        self.statements = []
        self.done = list(done)
        self.fail_on = fail_on

    def execute(self, sql, params=()):
        self.statements.append((sql, params))
        if self.fail_on and self.fail_on in sql:
            raise migrate.psycopg.errors.SyntaxError("boom")
        if sql.startswith("select name from schema_migrations"):
            return [(name,) for name in self.done]
        return []


def test_migrate_records_each_file_and_always_unlocks(tmp_path):
    (tmp_path / "0001_a.sql").write_text("select 'a';")
    (tmp_path / "0002_b.sql").write_text("select 'b';")
    conn = FakeConn(done=["0001_a.sql"])
    assert migrate.migrate(conn, tmp_path) == ["0002_b.sql"]
    assert ("insert into schema_migrations (name) values (%s)", ("0002_b.sql",)) in conn.statements
    assert "pg_advisory_unlock" in conn.statements[-1][0]


def test_a_failing_file_stops_the_run_names_the_file_and_unlocks(tmp_path):
    (tmp_path / "0001_a.sql").write_text("select 'bad';")
    (tmp_path / "0002_b.sql").write_text("select 'later';")
    conn = FakeConn(fail_on="'bad'")
    try:
        migrate.migrate(conn, tmp_path)
    except RuntimeError as error:
        assert "0001_a.sql" in str(error)
    else:
        raise AssertionError("expected a failure")
    sql = [s for s, _ in conn.statements]
    assert not any("'later'" in s for s in sql)
    assert not any(p == ("0001_a.sql",) for _, p in conn.statements)
    assert "pg_advisory_unlock" in sql[-1]
