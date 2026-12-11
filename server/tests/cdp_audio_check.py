"""Liga o audio do jogo num Chromium real e dispara todos os efeitos + musica; reporta erros. Uso: python tests/cdp_audio_check.py URL"""
import asyncio, json, subprocess, sys, time, urllib.request
import websockets

JS = """(async () => {
  const errs = []; window.addEventListener('error', e => errs.push(String(e.message)));
  const a = window.__kidsrun.audio; a.unlock(); await new Promise(r => setTimeout(r, 300));
  const names = ['jump','land','hit','coin','heart','star','turbo','beep','go','fanfare','milestone','down','revive','join','splash','multiplier','bonus','ready'];
  for (const n of names) { try { a.sfx(n, 2); } catch (e) { errs.push(n + ': ' + e.message); } }
  a.setIntensity(0.8); a.startMusic(); await new Promise(r => setTimeout(r, 1500)); a.stopMusic();
  a.setMuted(true); a.setMuted(false);
  return JSON.stringify({unlocked: a.unlocked, sfx: names.length, errs});
})()"""

async def main(url: str) -> None:
    proc = subprocess.Popen(["/snap/bin/chromium", "--headless=new", "--no-sandbox", "--remote-debugging-port=9334",
        "--autoplay-policy=no-user-gesture-required", "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(40):
            try:
                tabs = json.load(urllib.request.urlopen("http://127.0.0.1:9334/json")); break
            except Exception:
                time.sleep(0.5)
        ws_url = next(t["webSocketDebuggerUrl"] for t in tabs if t["type"] == "page")
        async with websockets.connect(ws_url, max_size=None) as ws:
            n = 0
            async def call(method, **p):
                nonlocal n
                n += 1
                await ws.send(json.dumps({"id": n, "method": method, "params": p}))
                while True:
                    m = json.loads(await ws.recv())
                    if m.get("id") == n:
                        return m.get("result", {})
            await call("Page.navigate", url=url)
            await asyncio.sleep(4)
            r = await call("Runtime.evaluate", expression=JS, awaitPromise=True, returnByValue=True)
            print(r["result"].get("value", r))
    finally:
        proc.terminate()

asyncio.run(main(sys.argv[1]))
