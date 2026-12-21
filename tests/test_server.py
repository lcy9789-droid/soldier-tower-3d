#!/usr/bin/env python3
"""End-to-End HTTP + RFC 6455 WebSocket Multiplayer Server Test."""

from __future__ import annotations

import asyncio
import base64
import json
import os
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from server import SoldierTowerServer


class MinimalWSClient:
    """Pure stdlib RFC 6455 test client."""

    def __init__(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
        self.reader = reader
        self.writer = writer

    @classmethod
    async def connect(cls, host: str, port: int, path: str = "/ws") -> "MinimalWSClient":
        reader, writer = await asyncio.open_connection(host, port)
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        req = (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {host}:{port}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        ).encode("ascii")
        writer.write(req)
        await writer.drain()
        resp = await reader.readuntil(b"\r\n\r\n")
        assert b"101 Switching Protocols" in resp, f"Expected 101, got {resp!r}"
        return cls(reader, writer)

    async def send_json(self, obj: dict) -> None:
        payload = json.dumps(obj).encode("utf-8")
        mask = os.urandom(4)
        header = bytearray([0x81])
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
        length = head[1] & 0x7F
        if length == 126:
            length = struct.unpack("!H", await self.reader.readexactly(2))[0]
        elif length == 127:
            length = struct.unpack("!Q", await self.reader.readexactly(8))[0]
        data = await self.reader.readexactly(length)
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


async def http_get(host: str, port: int, path: str) -> tuple[int, bytes]:
    reader, writer = await asyncio.open_connection(host, port)
    writer.write(f"GET {path} HTTP/1.1\r\nHost: {host}:{port}\r\nConnection: close\r\n\r\n".encode("ascii"))
    await writer.drain()
    raw = await reader.read()
    writer.close()
    await writer.wait_closed()
    head, body = raw.split(b"\r\n\r\n", 1)
    code = int(head.split(b" ", 2)[1])
    return code, body


async def run_tests() -> None:
    srv = SoldierTowerServer(host="127.0.0.1", port=0)
    tcp = await srv.start()
    port = tcp.sockets[0].getsockname()[1]

    try:
        # 1. Verify HTTP static & API endpoints
        code, html = await http_get("127.0.0.1", port, "/")
        assert code == 200 and b"SOLDIER TOWER" in html
        code, css = await http_get("127.0.0.1", port, "/styles.css")
        assert code == 200 and b"--border-gold" in css
        code, js = await http_get("127.0.0.1", port, "/js/app.js")
        assert code == 200 and b"BattlefieldRenderer" in js
        code, cat_bytes = await http_get("127.0.0.1", port, "/api/catalog")
        assert code == 200
        cat = json.loads(cat_bytes.decode("utf-8"))
        assert len(cat["builders"]) == 17 and len(cat["shared_towers"]) == 2 and len(cat["waves_preview"]) == 75
        assert cat["lumber_upgrades"]["heal"]["cost"] == 1
        print("[PASS] HTTP static files & /api/catalog verified.")

        # 2. Connect TWO live WebSocket players
        c1 = await MinimalWSClient.connect("127.0.0.1", port)
        w1 = await c1.recv_until("welcome")
        c1_id = w1["client_id"]

        c2 = await MinimalWSClient.connect("127.0.0.1", port)
        w2 = await c2.recv_until("welcome")
        c2_id = w2["client_id"]

        # 3. C1 creates room & uses -r chat command; adds 1 AI
        await c1.send_json({"type": "create_room", "name": "HostPlayer", "title": "TestRoom", "max_waves": 75})
        joined = await c1.recv_until("joined_room")
        room_code = joined["room_id"]
        await c1.recv_until("lobby_state")

        await c1.send_json({"type": "chat", "text": "-r"})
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
        print("[PASS] Multi-client room create/join, -r command, AI add, and builder selection verified.")

        # 5. Start game, skip prep, build/upgrade/sell tower, and live spectate!
        await c1.send_json({"type": "start_game"})
        st1 = await c1.recv_until("state")
        st2 = await c2.recv_until("state")
        assert st1["status"] == "playing" and st2["status"] == "playing"
        assert "view_lane" not in st1, "Compact wire state should omit duplicate view_lane"
        assert st1["view_player_id"] == c1_id
        assert st2["view_player_id"] == c2_id
        assert any(l["player_id"] == c1_id and "t_rows" in l and "builder" not in l for l in st1["lanes"])

        # C2 builds a Warden Archer -> towers_rev increments, c1 receives updated t_rows once then delta
        await c2.send_json({"type": "build_tower", "tower_id": "warden_t1", "col": 15, "row": 5})
        ok_b = await c2.recv_until("action_ok")
        assert ok_b["action"] == "build_tower" and ok_b["tower_id"] == 1

        # Verify unit upgrades are removed (rejected with informative toast)
        await c2.send_json({"type": "upgrade_tower", "tower_id": 1})
        up_toast = await c2.recv_until("toast")
        assert up_toast.get("level") == "error"

        # C1 switches spectator view to watch C2's lane!
        await c1.send_json({"type": "set_view_lane", "player_id": c2_id})
        spec_st = await c1.recv_until("state")
        while spec_st.get("view_player_id") != c2_id:
            spec_st = await c1.recv_until("state")
        c2_lane = next(l for l in spec_st["lanes"] if l["player_id"] == c2_id)
        # Depending on prior broadcast ordering, c1 either got t_rows now or already synced rev >= 2
        st_next = await c1.recv_until("state")
        c2_lane_next = next(l for l in st_next["lanes"] if l["player_id"] == c2_id)
        assert "t_rows" not in c2_lane_next, "Idle delta tick must omit unchanged tower list!"
        assert c2_lane.get("towers_rev", 0) >= 2

        # C1 sets speed 4x and skips prep -> verify Wave 1 launches & compact creeps stream cleanly!
        await c1.send_json({"type": "set_speed", "speed": 4.0})
        await c1.send_json({"type": "skip_prep"})
        got_w1 = False
        for _ in range(25):
            s = await c2.recv_until("state")
            c2_l = next(l for l in s["lanes"] if l["player_id"] == c2_id)
            if s["global_wave"] >= 1 and len(c2_l.get("c_rows", [])) > 0:
                got_w1 = True
                break
        assert got_w1, "Wave 1 should spawn creeps after skip_prep"
        print("[PASS] Live multiplayer compact delta sync, spectate rival lane, speed control & Wave 1 spawn verified!")

        await c1.close()
        await c2.close()
    finally:
        for room in list(srv.rooms.values()):
            room.stop_loop()
        tcp.close()
        await tcp.wait_closed()


if __name__ == "__main__":
    asyncio.run(run_tests())
    print("\nALL SERVER & WEBSOCKET MULTIPLAYER TESTS PASSED!")
