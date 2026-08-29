from __future__ import annotations

from app import __version__


def test_health_reports_ok(client) -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": __version__}


def test_health_body_leaks_no_configuration(client) -> None:
    body = client.get("/api/health").json()
    assert set(body) == {"status", "version"}


def test_unknown_route_uses_the_error_envelope(client) -> None:
    response = client.get("/api/does-not-exist")
    assert response.status_code == 404
    assert response.json() == {
        "error": {"code": "not_found", "message": "The requested resource does not exist."}
    }


def test_openapi_schema_is_not_exposed(client) -> None:
    for path in ("/openapi.json", "/docs", "/redoc"):
        assert client.get(path).status_code == 404
