def test_health(client):
    body = client.get("/api/health").json()
    assert body["ok"] is True and body["engine"] == "fake" and body["source"] == "camera"


def test_pages_served(client):
    assert "index" in client.get("/").text
    for name in ("camera", "game", "debug"):
        assert name in client.get(f"/{name}").text
    assert client.get("/assets/app.js").status_code == 200


def test_page_503_when_not_built(tmp_path):
    from fastapi.testclient import TestClient
    from app.main import AppConfig, create_app
    with TestClient(create_app(AppConfig(web_dist=tmp_path / "nope")), client=("127.0.0.1", 1)) as c:
        r = c.get("/game")
        assert r.status_code == 503 and "npm run build" in r.text


def test_openapi_docs_disabled(client):
    assert client.get("/docs").status_code in (404, 405)
    assert client.get("/openapi.json").status_code in (404, 405)


def test_settings_default_and_update(client):
    assert client.get("/api/settings").json() == {"flipX": True, "showSkeleton": True}
    r = client.post("/api/settings", json={"flipX": False})
    assert r.status_code == 200 and r.json()["flipX"] is False
    assert client.get("/api/settings").json()["flipX"] is False


def test_settings_rejects_unknown_and_bad_types(client):
    assert client.post("/api/settings", json={"hack": True}).status_code == 422
    assert client.post("/api/settings", json={"flipX": "yes"}).status_code == 422


def test_settings_change_is_broadcast_to_views(client):
    with client.websocket_connect("/ws/view") as ws:
        assert ws.receive_json() == {"type": "settings", "flipX": True, "showSkeleton": True}
        client.post("/api/settings", json={"flipX": False})
        msg = ws.receive_json()
        assert msg["type"] == "settings" and msg["flipX"] is False
