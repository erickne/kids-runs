import asyncio
import json

import numpy as np
import pytest

from app.engines import create_engine
from app.engines.synthetic import SyntheticEngine
from app.engines.yolo import resolve_device, results_to_people
from app.hub import Hub
from app.models import NUM_KEYPOINTS, Person
from app.settings import RuntimeSettings
from app.skeleton import bbox_of, person_from, synth_skeleton, synthetic_people


# ---------- esqueleto sintetico ----------
def test_skeleton_has_17_points_in_unit_square():
    for kp in (synth_skeleton(0.5), synth_skeleton(0.5, arms_up=True), synth_skeleton(0.5, hip_dy=-0.4),
               synth_skeleton(0.5, hip_dy=0.4)):
        assert len(kp) == NUM_KEYPOINTS
        assert all(0 <= x <= 1 and 0 <= y <= 1 for x, y, _ in kp)


def test_arms_up_puts_wrists_above_shoulders():
    kp = synth_skeleton(0.5, arms_up=True)
    assert kp[9][1] < kp[5][1] and kp[10][1] < kp[6][1]
    down = synth_skeleton(0.5)
    assert down[9][1] > down[5][1]


def test_hip_dy_moves_hips_in_the_right_direction():
    base = synth_skeleton(0.5)[11][1]
    assert synth_skeleton(0.5, hip_dy=-0.4)[11][1] < base   # pulo: y menor = mais alto
    assert synth_skeleton(0.5, hip_dy=0.4)[11][1] > base    # agachar


def test_person_requires_17_keypoints():
    with pytest.raises(ValueError):
        Person(id=1, keypoints=((0, 0, 1),), box=(0, 0, 1, 1))


def test_person_to_dict_rounds_and_shapes():
    d = person_from(9, cx=0.123456).to_dict()
    assert d["id"] == 9 and len(d["kp"]) == 17 and len(d["kp"][0]) == 3 and len(d["box"]) == 4


def test_bbox_contains_all_points():
    kp = synth_skeleton(0.4)
    x1, y1, x2, y2 = bbox_of(kp)
    assert all(x1 <= x <= x2 and y1 <= y <= y2 for x, y, _ in kp)


def test_synthetic_script_players_join_staggered_and_ids_stable():
    assert synthetic_people(0.0) == ()
    assert [p.id for p in synthetic_people(1.0)] == [101]
    assert [p.id for p in synthetic_people(10.0)] == [101, 102, 103, 104]
    assert synthetic_people(10.0) == synthetic_people(10.0)  # deterministico


def test_synthetic_script_new_player_raises_arms_then_lowers():
    early = {p.id: p for p in synthetic_people(0.5 + 0.9 * 1 + 0.3)}   # J2 acabou de entrar
    assert early[102].keypoints[9][1] < early[102].keypoints[5][1]
    late = {p.id: p for p in synthetic_people(0.5 + 0.9 * 1 + 2.0)}
    assert late[102].keypoints[9][1] > late[102].keypoints[5][1]


def test_synthetic_engine_uses_clock_and_reset():
    now = [100.0]
    eng = SyntheticEngine(clock=lambda: now[0])
    assert eng.infer(b"").people == ()
    now[0] = 110.0
    assert len(eng.infer(b"").people) == 4
    eng.reset()
    assert eng.infer(b"").people == ()


def test_create_engine_factory():
    assert create_engine("none") is None
    assert create_engine("synthetic").name == "synthetic"
    with pytest.raises(ValueError):
        create_engine("magic")


# ---------- conversao YOLO ----------
def _yolo_arrays(n=2):
    xyn = np.full((n, 17, 2), 0.5, dtype=np.float32)
    kconf = np.full((n, 17), 0.9, dtype=np.float32)
    boxes = np.tile(np.array([0.1, 0.2, 0.6, 0.9], dtype=np.float32), (n, 1))
    return xyn, kconf, boxes


def test_results_to_people_basic_and_sorted():
    xyn, kconf, boxes = _yolo_arrays(2)
    people = results_to_people([7.0, 3.0], xyn, kconf, boxes)
    assert [p.id for p in people] == [3, 7]
    assert people[0].keypoints[0] == pytest.approx((0.5, 0.5, 0.9))
    assert people[0].box == pytest.approx((0.1, 0.2, 0.6, 0.9))


def test_results_to_people_without_ids_is_empty():
    xyn, kconf, boxes = _yolo_arrays(1)
    assert results_to_people(None, xyn, kconf, boxes) == ()
    assert results_to_people([], xyn, kconf, boxes) == ()


def test_results_to_people_zero_point_means_not_visible():
    xyn, kconf, boxes = _yolo_arrays(1)
    xyn[0][5] = (0.0, 0.0)
    p = results_to_people([1.0], xyn, kconf, boxes)[0]
    assert p.keypoints[5][2] == 0.0 and p.keypoints[4][2] == pytest.approx(0.9)


def test_results_to_people_clamps_and_limits_and_handles_missing_conf():
    xyn, _, boxes = _yolo_arrays(3)
    xyn[0][0] = (1.7, -0.3)
    people = results_to_people([1, 2, 3], xyn, None, boxes, max_people=2)
    assert len(people) == 2
    x, y, c = people[0].keypoints[0]
    assert (x, y) == (1.0, 0.0) and c == 1.0


def test_resolve_device_explicit_passthrough():
    assert resolve_device("cpu") == "cpu"
    assert resolve_device("0") == "0"
    assert resolve_device("auto") in ("cpu", "0")


# ---------- settings ----------
def test_runtime_settings_immutable_update():
    s = RuntimeSettings()
    s2 = s.updated({"flipX": False})
    assert s.flip_x is True and s2.flip_x is False
    with pytest.raises(ValueError):
        s.updated({"nope": 1})
    with pytest.raises(ValueError):
        s.updated({"flipX": 1})


# ---------- fontes ----------
def test_synthetic_source_broadcasts_poses():
    from app.sources import run_synthetic_source

    class FakeWs:
        def __init__(self): self.sent = []
        async def send_text(self, t): self.sent.append(json.loads(t))
        async def send_bytes(self, b): self.sent.append(b)

    async def scenario():
        hub, ws = Hub(), FakeWs()
        hub.add_view(ws, wants_video=False)
        t = [0.0]
        def clock():
            t[0] += 0.5
            return t[0]
        task = asyncio.create_task(run_synthetic_source(hub, fps=1000, clock=clock))
        await asyncio.sleep(0.05)
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)
        return ws.sent

    sent = asyncio.run(scenario())
    assert len(sent) >= 2 and all(m["type"] == "poses" for m in sent)
    assert sent[-1]["seq"] == len(sent) - 1
    assert len(sent[-1]["people"]) >= 1


def test_hub_drops_dead_clients_and_survives():
    class Dead:
        async def send_text(self, t): raise RuntimeError("boom")
        async def send_bytes(self, b): raise RuntimeError("boom")

    class Alive:
        def __init__(self): self.n = 0
        async def send_text(self, t): self.n += 1
        async def send_bytes(self, b): self.n += 1

    async def scenario():
        hub, alive = Hub(), Alive()
        hub.add_view(Dead(), False)
        hub.add_view(alive, False)
        await hub.broadcast({"type": "x"})
        return hub.view_count, alive.n

    assert asyncio.run(scenario()) == (1, 1)


def test_hub_broadcast_with_no_views_is_noop():
    asyncio.run(Hub().broadcast({"type": "x"}))


def _write_video(path, frames=6, w=64, h=48):
    cv2 = pytest.importorskip("cv2")
    out = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"MJPG"), 10, (w, h))
    for i in range(frames):
        out.write(np.full((h, w, 3), i * 30, dtype=np.uint8))
    out.release()


def test_iter_video_jpegs_reads_and_loops(tmp_path):
    from app.sources import iter_video_jpegs
    path = tmp_path / "v.avi"
    _write_video(path, frames=4)
    gen = iter_video_jpegs(str(path), loop=True)
    frames = [next(gen) for _ in range(10)]   # mais que 4 => voltou ao inicio
    assert all(j[:2] == b"\xff\xd8" for j, _ in frames)
    assert frames[0][1] == pytest.approx(0.1)


def test_iter_video_jpegs_no_loop_ends(tmp_path):
    from app.sources import iter_video_jpegs
    path = tmp_path / "v.avi"
    _write_video(path, frames=3)
    assert len(list(iter_video_jpegs(str(path), loop=False))) == 3


def test_iter_video_missing_file_raises(tmp_path):
    from app.sources import iter_video_jpegs
    with pytest.raises(FileNotFoundError):
        next(iter_video_jpegs(str(tmp_path / "nope.mp4")))


def test_video_source_feeds_engine_and_hub(tmp_path):
    from concurrent.futures import ThreadPoolExecutor
    from app.sources import run_video_source
    from tests.conftest import FakeEngine
    path = tmp_path / "v.avi"
    _write_video(path, frames=3)

    class FakeWs:
        def __init__(self): self.texts, self.blobs = [], []
        async def send_text(self, t): self.texts.append(json.loads(t))
        async def send_bytes(self, b): self.blobs.append(b)

    async def scenario():
        hub, eng, ws = Hub(), FakeEngine(), FakeWs()
        hub.add_view(ws, wants_video=True)
        ex = ThreadPoolExecutor(max_workers=1)
        task = asyncio.create_task(run_video_source(hub, eng, ex, str(path), loop=False))
        await asyncio.wait_for(task, 5)
        ex.shutdown()
        return eng, ws

    eng, ws = asyncio.run(scenario())
    assert len(eng.calls) == 3 and len(ws.texts) == 3 and len(ws.blobs) == 3
    assert [m["seq"] for m in ws.texts] == [0, 1, 2]
