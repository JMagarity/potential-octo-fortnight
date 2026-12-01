import os
import uuid

import psycopg
import pytest


@pytest.fixture
def conn():
    """Connection whose search_path is a fresh throwaway schema (dropped afterwards).

    Needs TEST_DATABASE_URL (see pipeline/README.md); skipped when unset.
    """
    url = os.environ.get("TEST_DATABASE_URL")
    if not url:
        pytest.skip("TEST_DATABASE_URL not set")
    schema = f"t_{uuid.uuid4().hex[:10]}"
    c = psycopg.connect(url, autocommit=True)
    c.execute(f"CREATE SCHEMA {schema}")
    c.execute(f"SET search_path TO {schema}")
    c.autocommit = False
    try:
        yield c
    finally:
        c.rollback()
        c.autocommit = True
        c.execute(f"DROP SCHEMA {schema} CASCADE")
        c.close()
