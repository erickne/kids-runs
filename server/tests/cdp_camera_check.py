"""Abre /camera no Chromium com camera falsa via CDP e le as estatisticas da pagina. Uso: python tests/cdp_camera_check.py URL SAIDA.png"""
import asyncio, base64, json, subprocess, sys, time, urllib.request
import websockets

async def main(url: str, out: str) -> None:
    proc = subprocess.Popen(["/snap/bin/chromium", "--headless=new", "--no-sandbox", "--remote-debugging-port=9333",
        "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--window-size=1280,720", "about:blank"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(40):
            try:
                tabs = json.load(urllib.request.urlopen("http://127.0.0.1:9333/json"))
                break
            except Exception:
                time.sleep(0.5)
        ws_url = next(t["webSocketDebuggerUrl"] for t in tabs if t["type"] == "page")
        async with websockets.connect(ws_url, max_size=None) as ws:
            i = 0
            async def call(method, **params):
                nonlocal i
                i += 1
                await ws.send(json.dumps({"id": i, "method": method, "params": params}))
                while True:
                    m = json.loads(await ws.recv())
                    if m.get("id") == i:
                        return m.get("result", {})
            await call("Page.navigate", url=url)
            await asyncio.sleep(10)
            r = await call("Runtime.evaluate", expression="document.getElementById('stats').textContent+' | '+document.getElementById('people').textContent+' | '+document.getElementById('link-text').textContent+' | video='+document.getElementById('video').videoWidth", returnByValue=True)
            print(r["result"]["value"])
            shot = await call("Page.captureScreenshot", format="png")
            open(out, "wb").write(base64.b64decode(shot["data"]))
    finally:
        proc.terminate()

asyncio.run(main(sys.argv[1], sys.argv[2]))
