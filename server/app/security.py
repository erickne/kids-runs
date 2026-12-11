"""Somente rede local / Tailscale. Nada de exposicao publica."""
from __future__ import annotations

import ipaddress
from urllib.parse import urlparse

_ALLOWED = tuple(
    ipaddress.ip_network(n)
    for n in (
        "127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16",
        "169.254.0.0/16", "100.64.0.0/10",           # CGNAT (Tailscale)
        "::1/128", "fe80::/10", "fc00::/7",          # inclui fd7a:115c:a1e0::/48 (Tailscale)
    )
)


def is_allowed_host(host: str | None) -> bool:
    if not host:
        return False
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return any(ip in net for net in _ALLOWED)


def origin_matches_host(origin: str | None, host: str | None) -> bool:
    """Protege contra WebSocket vindo de outra origem (CSWSH). Sem Origin = cliente nativo = ok."""
    if not origin:
        return True
    if not host:
        return False
    return urlparse(origin).netloc.lower() == host.lower()


class NetworkGuard:
    """Middleware ASGI puro: barra IPs fora da rede privada e WebSockets de origem estranha."""

    def __init__(self, app, allow_any: bool = False):
        self.app = app
        self.allow_any = allow_any

    async def __call__(self, scope, receive, send):
        if scope["type"] not in ("http", "websocket") or self.allow_any:
            return await self.app(scope, receive, send)

        client = scope.get("client")
        headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers", [])}
        ok = bool(client) and is_allowed_host(client[0])
        if ok and scope["type"] == "websocket":
            ok = origin_matches_host(headers.get("origin"), headers.get("host"))

        if ok:
            return await self.app(scope, receive, send)
        if scope["type"] == "websocket":
            await receive()  # consome o websocket.connect
            await send({"type": "websocket.close", "code": 1008})
            return
        body = b"forbidden"
        await send({"type": "http.response.start", "status": 403,
                    "headers": [(b"content-type", b"text/plain"), (b"content-length", str(len(body)).encode())]})
        await send({"type": "http.response.body", "body": body})
