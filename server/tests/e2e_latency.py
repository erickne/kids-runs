"""Medicao manual ponta a ponta: camera (JPEG) -> servidor YOLO -> tela. Uso: python tests/e2e_latency.py PORT IMAGEM"""
import asyncio, json, struct, sys, time
import websockets

async def main(port: int, image: str, n: int = 40) -> None:
    jpeg = open(image, "rb").read()
    base = f"ws://127.0.0.1:{port}"
    async with websockets.connect(f"{base}/ws/view") as view, websockets.connect(f"{base}/ws/camera") as cam:
        sent: dict[int, float] = {}
        lat: list[float] = []
        counts: list[int] = []

        async def recv_view():
            while len(lat) < n:
                m = json.loads(await view.recv())
                if m.get("type") == "poses" and m["seq"] in sent:
                    lat.append((time.perf_counter() - sent[m["seq"]]) * 1000)
                    counts.append(len(m["people"]))

        task = asyncio.create_task(recv_view())
        for seq in range(n * 3):
            if task.done():
                break
            sent[seq] = time.perf_counter()
            await cam.send(struct.pack(">Id", seq, time.time() * 1000) + jpeg)
            await asyncio.sleep(0.12)
        await asyncio.wait_for(task, 10)
        lat.sort()
        print(f"quadros={len(lat)} pessoas(mediana)={sorted(counts)[len(counts)//2]} "
              f"lat p50={lat[len(lat)//2]:.0f}ms p95={lat[int(len(lat)*.95)-1]:.0f}ms")

asyncio.run(main(int(sys.argv[1]), sys.argv[2]))
