import math

import pytest

from app.protocol import (HEADER_SIZE, MAX_FRAME_BYTES, ProtocolError, clamp_number, decode_frame, encode_frame,
                          parse_text, validate_control)


def test_frame_roundtrip():
    packet = decode_frame(encode_frame(42, 1234.5, b"\xff\xd8jpeg"))
    assert (packet.seq, packet.t_ms, packet.jpeg) == (42, 1234.5, b"\xff\xd8jpeg")


@pytest.mark.parametrize("data", [b"", b"short", b"x" * HEADER_SIZE])
def test_frame_too_short_rejected(data):
    with pytest.raises(ProtocolError):
        decode_frame(data)


def test_frame_too_large_rejected():
    with pytest.raises(ProtocolError):
        decode_frame(encode_frame(1, 1.0, b"x" * MAX_FRAME_BYTES))


@pytest.mark.parametrize("bad", [math.nan, math.inf, -math.inf])
def test_frame_invalid_timestamp_rejected(bad):
    with pytest.raises(ProtocolError):
        decode_frame(encode_frame(1, bad, b"jpeg"))


def test_parse_text_ok():
    assert parse_text('{"type":"stats","fps":10}')["fps"] == 10


@pytest.mark.parametrize("raw", ["nao-json", "[1,2]", '{"no_type":1}', '{"type":5}'])
def test_parse_text_rejects_garbage(raw):
    with pytest.raises(ProtocolError):
        parse_text(raw)


def test_validate_control():
    assert validate_control({"action": "start"}) == "start"
    with pytest.raises(ProtocolError):
        validate_control({"action": "format-c"})


@pytest.mark.parametrize("value,expected", [(5, 5.0), (-3, 0.0), (999, 10.0), (None, None), ("7", None),
                                            (True, None), (float("nan"), None), (float("inf"), None)])
def test_clamp_number(value, expected):
    assert clamp_number(value, 0, 10) == expected
