#!/usr/bin/env python3
"""Automated Tests for Stage 1: Accounts, Bronze->Grandmaster Rank Tiers, 75R Leaderboard, and 8P Ranked Queue."""

from __future__ import annotations

import asyncio
import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from game.accounts import AccountStore, tier_for_mmr
from server import SoldierTowerServer
from tests.test_server import MinimalWSClient, http_get


async def http_post_json(host: str, port: int, path: str, payload: dict, token: str = "") -> tuple[int, dict]:
    raw_body = json.dumps(payload).encode("utf-8")
    reader, writer = await asyncio.open_connection(host, port)
    auth_line = f"Authorization: Bearer {token}\r\n" if token else ""
    req = (
        f"POST {path} HTTP/1.1\r\n"
        f"Host: {host}:{port}\r\n"
        "Content-Type: application/json\r\n"
        f"{auth_line}"
        f"Content-Length: {len(raw_body)}\r\n"
        "Connection: close\r\n\r\n"
    ).encode("ascii") + raw_body
    writer.write(req)
    await writer.drain()
    raw = await reader.read()
    writer.close()
    await writer.wait_closed()
    head, body = raw.split(b"\r\n\r\n", 1)
    code = int(head.split(b" ", 2)[1])
    return code, json.loads(body.decode("utf-8"))


async def http_get_auth(host: str, port: int, path: str, token: str = "") -> tuple[int, dict]:
    reader, writer = await asyncio.open_connection(host, port)
    auth_line = f"Authorization: Bearer {token}\r\n" if token else ""
    req = (
        f"GET {path} HTTP/1.1\r\n"
        f"Host: {host}:{port}\r\n"
        f"{auth_line}"
        "Connection: close\r\n\r\n"
    ).encode("ascii")
    writer.write(req)
    await writer.drain()
    raw = await reader.read()
    writer.close()
    await writer.wait_closed()
    head, body = raw.split(b"\r\n\r\n", 1)
    code = int(head.split(b" ", 2)[1])
    return code, json.loads(body.decode("utf-8"))


def test_tier_ladder_and_speedrun_db() -> None:
    assert tier_for_mmr(800)["id"] == "bronze"
    assert tier_for_mmr(1000)["id"] == "silver"
    assert tier_for_mmr(1250)["id"] == "gold"
    assert tier_for_mmr(1450)["id"] == "platinum"
    assert tier_for_mmr(1650)["id"] == "diamond"
    assert tier_for_mmr(1850)["id"] == "master"
    assert tier_for_mmr(2050)["id"] == "grandmaster"

    with tempfile.TemporaryDirectory() as tmp:
        db = AccountStore(Path(tmp) / "test.db")
        r1 = db.register("alpha", "pass1234", "알파지휘관")
        assert r1["ok"] and r1["user"]["mmr"] == 950 and r1["user"]["tier"]["id"] == "bronze"
        r_dup = db.register("ALPHA", "pass1234")
        assert not r_dup["ok"], "Case-insensitive duplicate username must be rejected"

        r2 = db.register("beta", "secret99", "베타지휘관")
        assert r2["ok"]

        # Simulate an 8P classic 75R match where alpha wins 75R in 812.4s (13:32.4) -> promotes Bronze -> Silver!
        standings = [
            {"rank": 1, "id": "p1", "builder_id": "nikke", "builder_name": "방주 발키리 소대", "builder_icon": "🔫", "finished_game": True, "highest_cleared_wave": 75, "lives": 16, "first_clears": 22, "total_kills": 1020},
            {"rank": 2, "id": "p2", "builder_id": "soldier", "builder_name": "성간 방위 사단", "builder_icon": "🎖️", "finished_game": True, "highest_cleared_wave": 75, "lives": 11, "first_clears": 10, "total_kills": 1015},
            {"rank": 3, "id": "ai1", "builder_id": "zerg", "builder_name": "군체", "builder_icon": "🕷️", "finished_game": False, "highest_cleared_wave": 60, "lives": 0, "first_clears": 2, "total_kills": 800},
            {"rank": 4, "id": "ai2", "builder_id": "goblin", "builder_name": "고블린", "builder_icon": "💰", "finished_game": False, "highest_cleared_wave": 55, "lives": 0, "first_clears": 1, "total_kills": 750},
            {"rank": 5, "id": "ai3", "builder_id": "undead", "builder_name": "망령", "builder_icon": "💀", "finished_game": False, "highest_cleared_wave": 48, "lives": 0, "first_clears": 0, "total_kills": 620},
            {"rank": 6, "id": "ai4", "builder_id": "tauren", "builder_name": "부족", "builder_icon": "🐂", "finished_game": False, "highest_cleared_wave": 42, "lives": 0, "first_clears": 0, "total_kills": 550},
            {"rank": 7, "id": "ai5", "builder_id": "dragon", "builder_name": "고룡", "builder_icon": "🐉", "finished_game": False, "highest_cleared_wave": 30, "lives": 0, "first_clears": 0, "total_kills": 410},
            {"rank": 8, "id": "ai6", "builder_id": "warden", "builder_name": "감시단", "builder_icon": "🌙", "finished_game": False, "highest_cleared_wave": 21, "lives": 0, "first_clears": 0, "total_kills": 290},
        ]
        upds = db.record_match_results(
            room_title="⚡ 공식 8인 랭크 매칭",
            difficulty="classic",
            max_waves=75,
            standings=standings,
            player_account_ids={"p1": r1["user"]["id"], "p2": r2["user"]["id"]},
            finish_times={"p1": 812.4, "p2": 845.0},
            competitive_lobby=True,
        )
        assert upds["p1"]["promoted"] is True, f"Alpha should promote from Bronze -> Silver: {upds['p1']}"
        assert upds["p1"]["tier_after"]["id"] == "silver"
        assert upds["p1"]["new_75r_record"] is True
        assert upds["p1"]["mmr_delta"] > upds["p2"]["mmr_delta"] > 0

        # Check Leaderboards
        rank_lb = db.get_rank_leaderboard()
        assert len(rank_lb) == 2 and rank_lb[0]["display_name"] == "알파지휘관"
        sr_lb = db.get_speedrun_leaderboard(difficulty="classic")
        assert len(sr_lb) == 2 and sr_lb[0]["display_name"] == "알파지휘관" and sr_lb[0]["clear_time_label"] == "13:32.4"
        sr_hell = db.get_speedrun_leaderboard(difficulty="hell")
        assert len(sr_hell) == 0

        # Check Profile + Match History
        prof = db.get_profile_with_history(r1["user"]["id"])
        assert prof and prof["user"]["wins"] == 1 and prof["user"]["clears_75r"] == 1
        assert len(prof["recent_matches"]) == 1
    print("[PASS] AccountStore, Bronze->Grandmaster tiers, MMR promotion & 75R speedrun leaderboard verified!")


async def test_live_auth_and_8p_queue() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        srv = SoldierTowerServer(host="127.0.0.1", port=0, db_path=Path(tmp) / "live.db")
        tcp = await srv.start()
        port = tcp.sockets[0].getsockname()[1]

        ws1 = ws2 = None
        try:
            # 1. HTTP Register + Login + /api/auth/me + /api/leaderboard
            code, reg = await http_post_json("127.0.0.1", port, "/api/auth/register", {
                "username": "cmd_one", "password": "pw1234", "display_name": "원탑지휘관"
            })
            assert code == 200 and reg["ok"] and reg["token"]
            tok1 = reg["token"]

            code, me = await http_get_auth("127.0.0.1", port, "/api/auth/me", token=tok1)
            assert code == 200 and me["ok"] and me["user"]["display_name"] == "원탑지휘관"

            code, bad = await http_post_json("127.0.0.1", port, "/api/auth/login", {
                "username": "cmd_one", "password": "wrong"
            })
            assert code == 401 and not bad["ok"]

            code, reg2 = await http_post_json("127.0.0.1", port, "/api/auth/register", {
                "username": "cmd_two", "password": "pw1234", "display_name": "이인자"
            })
            assert code == 200 and reg2["ok"]
            tok2 = reg2["token"]

            # 2. Two WS clients authenticate & join 8P Ranked Matchmaking Queue together!
            ws1 = await MinimalWSClient.connect("127.0.0.1", port)
            ws2 = await MinimalWSClient.connect("127.0.0.1", port)
            await ws1.recv_until("welcome")
            await ws2.recv_until("welcome")

            await ws1.send_json({"type": "auth", "token": tok1})
            a1 = await ws1.recv_until("auth_ok")
            assert a1["user"]["display_name"] == "원탑지휘관"

            await ws2.send_json({"type": "auth", "token": tok2})
            a2 = await ws2.recv_until("auth_ok")
            assert a2["user"]["display_name"] == "이인자"

            await ws1.send_json({"type": "join_queue"})
            q1 = await ws1.recv_until("queue_status")
            assert q1["in_queue"] and q1["queue_count"] == 1

            await ws2.send_json({"type": "join_queue"})
            q2 = await ws2.recv_until("queue_status")
            while not (q2.get("in_queue") and q2.get("queue_count") == 2):
                q2 = await ws2.recv_until("queue_status")
            assert q2["in_queue"] and q2["queue_count"] == 2

            # Trigger instant launch (fills remaining 6 slots with balanced AI -> 8P room!)
            await ws1.send_json({"type": "queue_start_now"})
            j1 = await ws1.recv_until("joined_room")
            j2 = await ws2.recv_until("joined_room")
            assert j1["room_id"] == j2["room_id"] and j1.get("ranked_queue") is True

            lob1 = await ws1.recv_until("lobby_state")
            assert len(lob1["players"]) == 8, f"Expected full 8P ranked room, got {len(lob1['players'])}"
            humans = [p for p in lob1["players"] if not p["is_ai"]]
            assert len(humans) == 2
            assert all(h["tier_id"] == "bronze" and h["mmr"] == 950 for h in humans)

            # Check /api/leaderboard endpoint returns both registered accounts
            code, lb = await http_get_auth("127.0.0.1", port, "/api/leaderboard?difficulty=all")
            assert code == 200 and lb["ok"] and len(lb["rank_top"]) == 2 and lb["online_count"] == 2

            print("[PASS] Live HTTP auth API, WS token binding, and 8P Ranked Matchmaking Queue verified!")
        finally:
            if ws1:
                await ws1.close()
            if ws2:
                await ws2.close()
            tcp.close()
            await tcp.wait_closed()


if __name__ == "__main__":
    test_tier_ladder_and_speedrun_db()
    asyncio.run(test_live_auth_and_8p_queue())
    print("\nALL STAGE 1 RANKED / AUTH / LEADERBOARD TESTS PASSED!")
