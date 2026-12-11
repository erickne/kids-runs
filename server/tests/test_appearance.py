import numpy as np

from app.engines.appearance import torso_box, torso_signature
from app.models import Person


def _kps(shoulders_conf=0.9, hips_conf=0.9):
    kp = [[0.0, 0.0, 0.0] for _ in range(17)]
    kp[5] = [0.40, 0.30, shoulders_conf]
    kp[6] = [0.60, 0.30, shoulders_conf]
    kp[11] = [0.42, 0.65, hips_conf]
    kp[12] = [0.58, 0.65, hips_conf]
    return kp


def _frame(bgr):
    img = np.zeros((200, 200, 3), dtype=np.uint8)
    img[:, :] = (30, 30, 30)
    img[50:140, 70:130] = bgr  # camiseta
    return img


def test_assinatura_distingue_cores_de_camiseta():
    vermelho = torso_signature(_frame((40, 40, 220)), _kps())
    azul = torso_signature(_frame((220, 60, 40)), _kps())
    assert vermelho is not None and azul is not None
    dist = sum((a - b) ** 2 for a, b in zip(vermelho, azul)) ** 0.5
    assert dist > 60


def test_assinatura_estavel_para_mesma_roupa():
    a = torso_signature(_frame((40, 40, 220)), _kps())
    b = torso_signature(_frame((42, 38, 218)), _kps())
    assert a is not None and b is not None
    assert sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5 < 6


def test_sem_ombros_nao_ha_assinatura():
    assert torso_signature(_frame((40, 40, 220)), _kps(shoulders_conf=0.1)) is None


def test_sem_quadril_estima_o_torso():
    assert torso_box(_kps(hips_conf=0.0), 200, 200) is not None


def test_person_to_dict_inclui_sig_so_quando_existe():
    kps = tuple((0.5, 0.5, 0.9) for _ in range(17))
    com = Person(id=1, keypoints=kps, box=(0, 0, 1, 1), sig=(120, 150, 130)).to_dict()
    sem = Person(id=2, keypoints=kps, box=(0, 0, 1, 1)).to_dict()
    assert com["sig"] == [120, 150, 130]
    assert "sig" not in sem
