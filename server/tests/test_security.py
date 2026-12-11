import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.main import AppConfig, create_app
from app.security import is_allowed_host, origin_matches_host


@pytest.mark.parametrize("host", ["127.0.0.1", "192.168.15.150", "10.1.2.3", "172.16.0.9", "100.80.92.128",
                                  "::1", "fd7a:115c:a1e0::1", "::ffff:192.168.0.2"])
def test_private_hosts_allowed(host):
    assert is_allowed_host(host)


@pytest.mark.parametrize("host", ["8.8.8.8", "167.71.102.104", "100.128.0.1", "172.32.0.1", "2001:4860::1",
                                  "", None, "testclient", "evil.com"])
def test_public_or_invalid_hosts_denied(host):
    assert not is_allowed_host(host)


def test_origin_check():
    assert origin_matches_host(None, "amber:8000")
    assert origin_matches_host("https://amber.ts.net", "amber.ts.net")
    assert not origin_matches_host("https://evil.example", "amber.ts.net")
    assert not origin_matches_host("https://amber.ts.net", None)


def test_http_from_public_ip_gets_403(dist):
    app = create_app(AppConfig(web_dist=dist))
    with TestClient(app, client=("8.8.8.8", 1234)) as c:
        assert c.get("/api/health").status_code == 403


def test_websocket_from_public_ip_closed(dist):
    app = create_app(AppConfig(web_dist=dist))
    with TestClient(app, client=("8.8.8.8", 1234)) as c:
        with pytest.raises(WebSocketDisconnect) as e:
            with c.websocket_connect("/ws/view"):
                pass
        assert e.value.code == 1008


def test_websocket_foreign_origin_closed(client):
    with pytest.raises(WebSocketDisconnect) as e:
        with client.websocket_connect("/ws/view", headers={"origin": "http://evil.example"}):
            pass
    assert e.value.code == 1008


def test_websocket_same_origin_ok(client):
    with client.websocket_connect("/ws/view", headers={"origin": "http://testserver"}) as ws:
        assert ws.receive_json()["type"] == "settings"


def test_allow_any_disables_filter(dist):
    app = create_app(AppConfig(web_dist=dist, allow_any=True))
    with TestClient(app, client=("8.8.8.8", 1234)) as c:
        assert c.get("/api/health").status_code == 200
