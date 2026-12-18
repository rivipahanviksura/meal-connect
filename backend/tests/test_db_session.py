from pydantic import SecretStr

import app.db.session as db_session


def test_get_db_reuses_process_engine_and_connection_pool(monkeypatch):
    db_session.get_session_factory.cache_clear()
    db_session.get_engine.cache_clear()
    monkeypatch.setattr(
        db_session.settings,
        "database_url",
        SecretStr("sqlite://"),
    )

    engine = db_session.get_engine()
    original_pool = engine.pool
    dependency = db_session.get_db()
    database_session = next(dependency)

    try:
        assert database_session.get_bind() is engine
        assert db_session.get_engine() is engine
    finally:
        dependency.close()
        db_session.get_session_factory.cache_clear()
        db_session.get_engine.cache_clear()
        engine.dispose()

    assert engine.pool is not original_pool
