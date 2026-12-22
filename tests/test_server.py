#!/usr/bin/env python3
"""End-to-End HTTP + RFC 6455 WebSocket Multiplayer Server Test."""

from __future__ import annotations

import asyncio
import base64
import gzip
import json
import os
import struct
import sys
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from server import SoldierTowerServer


class MinimalWSClient:
    """Pure stdlib RFC 6455 (+ optional RFC 7692 permessage-deflate) test client."""

    def __init__(
        self,
        reader: asyncio.StreamReader,
        writer: asyncio.StreamWriter,
        deflate_enabled: bool = False,
    ):
        self.reader = reader
        self.writer = writer
        self.deflate_enabled = deflate_enabled

    @classmethod
    async def connect(
        cls,
        host: str,
        port: int,
        path: str = "/ws",
        request_deflate: bool = False,
    ) -> "MinimalWSClient":
        reader, writer = await asyncio.open_connection(host, port)
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        ext_hdr = "Sec-WebSocket-Extensions: permessage-deflate; client_max_window_bits\r\n" if request_deflate else ""
        req = (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {host}:{port}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            f"{ext_hdr}"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        ).encode("ascii")
        writer.write(req)
        await writer.drain()
        resp = await reader.readuntil(b"\r\n\r\n")
        assert b"101 Switching Protocols" in resp, f"Expected 101, got {resp!r}"
        negotiated_deflate = b"permessage-deflate" in resp.lower()
        if request_deflate:
            assert negotiated_deflate, f"Expected permessage-deflate negotiation, got {resp!r}"
        return cls(reader, writer, deflate_enabled=negotiated_deflate)

    async def send_json(self, obj: dict, compress: bool = False) -> None:
        payload = json.dumps(obj).encode("utf-8")
        first_byte = 0x81
        if compress and self.deflate_enabled:
            comp = zlib.compressobj(6, zlib.DEFLATED, -15)
            d = comp.compress(payload) + comp.flush(zlib.Z_SYNC_FLUSH)
            if d.endswith(b"\x00\x00\xff\xff"):
                d = d[:-4]
            payload = d
            first_byte = 0xC1
        mask = os.urandom(4)
        header = bytearray([first_byte])
        n = len(payload)
        if n < 126:
            header.append(0x80 | n)
        elif n < 65536:
            header.append(0x80 | 126)
            header.extend(struct.pack("!H", n))
        else:
            header.append(0x80 | 127)
            header.extend(struct.pack("!Q", n))
        header.extend(mask)
        masked = bytes(b ^ mask[i & 3] for i, b in enumerate(payload))
        self.writer.write(bytes(header) + masked)
        await self.writer.drain()

    async def recv_json(self, timeout: float = 3.0) -> dict:
        head = await asyncio.wait_for(self.reader.readexactly(2), timeout=timeout)
        rsv1 = (head[0] & 0x40) != 0
        length = head[1] & 0x7F
        if length == 126:
            length = struct.unpack("!H", await self.reader.readexactly(2))[0]
        elif length == 127:
            length = struct.unpack("!Q", await self.reader.readexactly(8))[0]
        data = await self.reader.readexactly(length)
        if rsv1:
            assert self.deflate_enabled, "Received RSV1 compressed frame without negotiating deflate!"
            data = zlib.decompressobj(-15).decompress(data + b"\x00\x00\xff\xff")
        return json.loads(data.decode("utf-8"))

    async def recv_until(self, msg_type: str, timeout: float = 4.0) -> dict:
        deadline = asyncio.get_event_loop().time() + timeout
        while True:
            rem = deadline - asyncio.get_event_loop().time()
            if rem <= 0:
                raise TimeoutError(f"Timed out waiting for message type={msg_type}")
            m = await self.recv_json(timeout=rem)
            if m.get("type") == msg_type:
                return m

    async def close(self) -> None:
        try:
            self.writer.close()
            await self.writer.wait_closed()
        except Exception:
            pass


async def http_get_full(
    host: str,
    port: int,
    path: str,
    extra_headers: dict[str, str] | None = None,
) -> tuple[int, dict[str, str], bytes]:
    reader, writer = await asyncio.open_connection(host, port)
    hdr_lines = [f"GET {path} HTTP/1.1", f"Host: {host}:{port}", "Connection: close"]
    for k, v in (extra_headers or {}).items():
        hdr_lines.append(f"{k}: {v}")
    writer.write(("\r\n".join(hdr_lines) + "\r\n\r\n").encode("ascii"))
    await writer.drain()
    raw = await reader.read()
    writer.close()
    await writer.wait_closed()
    head, body = raw.split(b"\r\n\r\n", 1)
    lines = head.decode("iso-8859-1").split("\r\n")
    code = int(lines[0].split(" ", 2)[1])
    headers: dict[str, str] = {}
    for ln in lines[1:]:
        if ":" in ln:
            k, v = ln.split(":", 1)
            headers[k.strip().lower()] = v.strip()
    return code, headers, body


async def http_get(host: str, port: int, path: str) -> tuple[int, bytes]:
    code, _, body = await http_get_full(host, port, path)
    return code, body


def _lane_pid(lane: dict) -> str:
    return lane["m"][0] if "m" in lane else lane["player_id"]


def _lane_rev(lane: dict) -> int:
    return lane["m"][7] if "m" in lane else lane.get("towers_rev", 0)


async def run_tests() -> None:
    srv = SoldierTowerServer(host="127.0.0.1", port=0)
    tcp = await srv.start()
    port = tcp.sockets[0].getsockname()[1]

    c1 = c2 = None
    try:
        # 1. Verify HTTP static, gzip, immutable Cache-Control, ETag & 304 Not Modified, and WebP assets
        code, html = await http_get("127.0.0.1", port, "/")
        assert code == 200 and b"SOLDIER TOWER" in html
        code, css = await http_get("127.0.0.1", port, "/styles.css")
        assert code == 200 and b"--border-gold" in css
        code, js_hdrs, js_gz = await http_get_full(
            "127.0.0.1", port, "/js/renderer3d.js?v=22", {"Accept-Encoding": "gzip"}
        )
        assert code == 200 and js_hdrs.get("content-encoding") == "gzip"
        assert "immutable" in js_hdrs.get("cache-control", "") and "31536000" in js_hdrs.get("cache-control", "")
        assert js_hdrs.get("etag")
        js_plain = gzip.decompress(js_gz)
        assert b"BattlefieldRenderer3D" in js_plain and len(js_gz) < len(js_plain) * 0.4

        # Conditional If-None-Match -> 304 Not Modified (0-byte body!)
        code304, _, body304 = await http_get_full(
            "127.0.0.1", port, "/js/renderer3d.js?v=22",
            {"Accept-Encoding": "gzip", "If-None-Match": js_hdrs["etag"]},
        )
        assert code304 == 304 and body304 == b""

        # Verify WebP binary sprite + ETag 304
        code_w, webp_hdrs, webp_bytes = await http_get_full(
            "127.0.0.1", port, "/assets/anim/soldier_t1.webp?v=22", {"Accept-Encoding": "gzip"}
        )
        assert code_w == 200 and webp_hdrs.get("content-type") == "image/webp"
        assert "content-encoding" not in webp_hdrs, "WebP binary must not be double-gzipped"
        assert webp_bytes[:4] == b"RIFF" and webp_bytes[8:12] == b"WEBP"
        code_w304, _, body_w304 = await http_get_full(
            "127.0.0.1", port, "/assets/anim/soldier_t1.webp?v=22", {"If-None-Match": webp_hdrs["etag"]}
        )
        assert code_w304 == 304 and body_w304 == b""

        # Verify /api/catalog gzip + ETag
        code, cat_hdrs, cat_gz = await http_get_full(
            "127.0.0.1", port, "/api/catalog", {"Accept-Encoding": "gzip"}
        )
        assert code == 200 and cat_hdrs.get("content-encoding") == "gzip"
        cat = json.loads(gzip.decompress(cat_gz).decode("utf-8"))
        assert len(cat["builders"]) == 17 and len(cat["shared_towers"]) == 2 and len(cat["waves_preview"]) == 75
        assert cat["lumber_upgrades"]["heal"]["cost"] == 1
        print("[PASS] HTTP static WebP, gzip compression, immutable Cache-Control & ETag/304 verified.")

        # 2. Connect TWO live WebSocket players (C1 with RFC 7692 permessage-deflate, C2 plain WS)
        c1 = await MinimalWSClient.connect("127.0.0.1", port, request_deflate=True)
        w1 = await c1.recv_until("welcome")
        c1_id = w1["client_id"]

        c2 = await MinimalWSClient.connect("127.0.0.1", port, request_deflate=False)
        w2 = await c2.recv_until("welcome")
        c2_id = w2["client_id"]

        # 3. C1 creates room (sending compressed client->server frame!) & uses -r chat command; adds 1 AI
        await c1.send_json({"type": "create_room", "name": "HostPlayer", "title": "TestRoom", "max_waves": 75}, compress=True)
        joined = await c1.recv_until("joined_room")
        room_code = joined["room_id"]
        await c1.recv_until("lobby_state")

        await c1.send_json({"type": "chat", "text": "-r"}, compress=True)
        lob_after_r = await c1.recv_until("lobby_state")
        p1_lob = next(p for p in lob_after_r["players"] if p["id"] == c1_id)
        assert p1_lob["builder_id"] == "random" and p1_lob["picked_random"] is True

        await c1.send_json({"type": "add_ai", "count": 1, "difficulty": "normal"})
        await c1.recv_until("lobby_state")

        # 4. C2 joins room by code & selects Warden builder
        await c2.send_json({"type": "join_room", "room_id": room_code, "name": "GuestPlayer"})
        await c2.recv_until("joined_room")
        lob2 = await c2.recv_until("lobby_state")
        assert len(lob2["players"]) == 3

        await c2.send_json({"type": "select_builder", "builder_id": "warden"})
        lob3 = await c2.recv_until("lobby_state")
        p2_lob = next(p for p in lob3["players"] if p["id"] == c2_id)
        assert p2_lob["builder_id"] == "warden"
        ai_id = next(p["id"] for p in lob3["players"] if p["is_ai"])
        print("[PASS] Multi-client room create/join (deflate + plain WS), -r command, AI add & builder selection verified.")

        # 5. Start game, verify 1-time p_static/config, AOI culling, build tower, set_aoi & Wave 1 spawn!
        await c1.send_json({"type": "start_game"})
        st1 = await c1.recv_until("state")
        st2 = await c2.recv_until("state")
        assert st1["status"] == "playing" and st2["status"] == "playing"
        assert "view_lane" not in st1, "Compact wire state should omit duplicate view_lane"
        assert "p_static" in st1 and "config" in st1 and "s_rows" in st1, "Initial state must include static metadata & s_rows"
        assert len(st1["p_static"]) == 3
        assert st1["view_player_id"] == c1_id and st2["view_player_id"] == c2_id
        c1_lane0 = next(l for l in st1["lanes"] if _lane_pid(l) == c1_id)
        ai_lane0 = next(l for l in st1["lanes"] if _lane_pid(l) == ai_id)
        assert "t_rows" in c1_lane0 and "me_ext" in c1_lane0
        assert ai_lane0.get("o") == 1, "Off-screen AI sector outside C1 default AOI must be marked o=1"

        # Second state tick must NOT resend p_static or config!
        st1_second = await c1.recv_until("state")
        assert "p_static" not in st1_second and "config" not in st1_second, "Static match metadata must be sent only once!"

        # C2 builds a Warden Archer -> towers_rev increments, c1 receives updated t_rows once then omits on idle tick
        await c2.send_json({"type": "build_tower", "tower_id": "warden_t1", "col": 15, "row": 5})
        ok_b = await c2.recv_until("action_ok")
        assert ok_b["action"] == "build_tower" and ok_b["tower_id"] == 1

        # Verify unit upgrades are removed (rejected with informative toast)
        await c2.send_json({"type": "upgrade_tower", "tower_id": 1})
        up_toast = await c2.recv_until("toast")
        assert up_toast.get("level") == "error"

        # C1 updates camera AOI via set_aoi to watch both C1 and C2 (while keeping AI off-screen)
        await c1.send_json({"type": "set_aoi", "pids": [c1_id, c2_id]}, compress=True)
        await c1.send_json({"type": "set_view_lane", "player_id": c2_id})
        spec_st = await c1.recv_until("state")
        while spec_st.get("view_player_id") != c2_id:
            spec_st = await c1.recv_until("state")
        c2_lane = next(l for l in spec_st["lanes"] if _lane_pid(l) == c2_id)
        assert c2_lane.get("o") is None, "C2 is inside C1 AOI so o=1 must not be set"
        st_next = await c1.recv_until("state")
        c2_lane_next = next(l for l in st_next["lanes"] if _lane_pid(l) == c2_id)
        assert "t_rows" not in c2_lane_next, "Idle delta tick must omit unchanged tower list!"
        assert _lane_rev(c2_lane) >= 2

        # C1 sets speed 4x and skips prep -> verify Wave 1 launches, AOI lanes get c_rows, off-screen AI omits c_rows!
        await c1.send_json({"type": "set_speed", "speed": 4.0})
        await c1.send_json({"type": "skip_prep"})
        got_w1 = False
        for _ in range(25):
            s = await c1.recv_until("state")
            c2_l = next(l for l in s["lanes"] if _lane_pid(l) == c2_id)
            ai_l = next(l for l in s["lanes"] if _lane_pid(l) == ai_id)
            if s["global_wave"] >= 1 and len(c2_l.get("c_rows", [])) > 0:
                assert "c_rows" not in ai_l and ai_l.get("o") == 1, "Off-screen AI sector must omit 10Hz c_rows!"
                got_w1 = True
                break
        assert got_w1, "Wave 1 should spawn creeps after skip_prep"
        print("[PASS] Live multiplayer AOI culling, 1-time p_static, permessage-deflate & Wave 1 spawn verified!")

    finally:
        if c1:
            await c1.close()
        if c2:
            await c2.close()
        for cl in list(srv.clients.values()):
            await cl.close()
        for room in list(srv.rooms.values()):
            room.stop_loop()
        tcp.close()
        await tcp.wait_closed()


if __name__ == "__main__":
    asyncio.run(run_tests())
    print("\nALL SERVER & WEBSOCKET MULTIPLAYER TESTS PASSED!")
