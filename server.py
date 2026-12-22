#!/usr/bin/env python3
"""Zero-dependency Async HTTP + RFC 6455 WebSocket Multiplayer Server for Soldier Tower.

Run:
    python3 server.py --host 0.0.0.0 --port 8765
Open in browser:
    http://localhost:8765
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import gzip
import hashlib
import json
import mimetypes
import os
import random
import secrets
import string
import struct
import time
import zlib
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs

from game.accounts import RANK_TIERS, AccountStore
from game.builders import REGULAR_BUILDERS, serialize_all_builders, serialize_shared_towers
from game.constants import (
    ARMOR_LABELS_KO,
    ARMOR_TYPES,
    ATTACK_LABELS_KO,
    ATTACK_TYPES,
    CROSSROAD_TILES,
    DAMAGE_MATRIX,
    DIFFICULTY_MODS,
    GRID_COLS,
    GRID_ROWS,
    LUMBER_UPGRADES,
    MAX_PLAYERS,
    PATH_WAYPOINTS_PX,
    PATH_WAYPOINTS_TILES,
    SIM_DT,
    TILE_SIZE,
    VOID_TILES,
)
from game.engine import GameConfig, SoldierTDEngine
from game.waves import WAVES

WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
WEB_DIR = Path(__file__).resolve().parent / "web"
mimetypes.add_type("image/webp", ".webp")

AI_NAMES = [
    "서리군주[AI]",
    "달빛암살[AI]",
    "비전현자[AI]",
    "폭풍족장[AI]",
    "어둠궁수[AI]",
    "성기사단[AI]",
    "숲의현자[AI]",
    "별빛여제[AI]",
    "망령대사[AI]",
    "전쟁노래[AI]",
    "태양군주[AI]",
    "심해여왕[AI]",
]

AI_PERSONALITIES = ("rush", "eco", "utility", "balanced")


# =============================================================================
# RFC 6455 WebSocket Connection Wrapper (Pure Python stdlib asyncio)
# =============================================================================
class WSClient:
    def __init__(
        self,
        client_id: str,
        reader: asyncio.StreamReader,
        writer: asyncio.StreamWriter,
        deflate_enabled: bool = False,
    ):
        self.id = client_id
        self.reader = reader
        self.writer = writer
        self.closed = False
        self.deflate_enabled = deflate_enabled
        self.name = f"Commander_{client_id[-4:]}"
        self.user_id: int | None = None
        self.user_profile: dict[str, Any] | None = None
        self.in_queue: bool = False
        self.room_id: str | None = None
        self.view_player_id: str | None = None
        self.sent_tower_revs: dict[str, int] = {}
        self.sent_static_match: bool = False
        self.sent_standings_once: bool = False
        self.aoi_pids: set[str] | None = None
        self._send_lock = asyncio.Lock()

    def reset_sync(self) -> None:
        self.sent_tower_revs.clear()
        self.sent_static_match = False
        self.sent_standings_once = False
        self.aoi_pids = None

    async def send_json(self, payload: dict[str, Any]) -> None:
        if self.closed:
            return
        try:
            raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            await self.send_frame(0x1, raw, compress=True)
        except Exception:
            self.closed = True

    async def send_frame(self, opcode: int, payload: bytes, compress: bool = False) -> None:
        if self.closed:
            return
        rsv1 = 0
        if compress and self.deflate_enabled and opcode == 0x1 and len(payload) >= 96:
            comp = zlib.compressobj(6, zlib.DEFLATED, -15)
            deflated = comp.compress(payload) + comp.flush(zlib.Z_SYNC_FLUSH)
            if deflated.endswith(b"\x00\x00\xff\xff"):
                deflated = deflated[:-4]
            payload = deflated
            rsv1 = 0x40
        header = bytearray()
        header.append(0x80 | rsv1 | (opcode & 0x0F))
        length = len(payload)
        if length < 126:
            header.append(length)
        elif length < 65536:
            header.append(126)
            header.extend(struct.pack("!H", length))
        else:
            header.append(127)
            header.extend(struct.pack("!Q", length))
        async with self._send_lock:
            if self.closed:
                return
            try:
                self.writer.write(bytes(header) + payload)
                await self.writer.drain()
            except Exception:
                self.closed = True

    async def read_text_message(self) -> str | None:
        """Read one complete RFC 6455 text message, handling Ping/Pong, fragmentation & RFC 7692 deflate."""
        fragments: list[bytes] = []
        msg_compressed = False
        while not self.closed:
            try:
                head = await self.reader.readexactly(2)
            except (asyncio.IncompleteReadError, ConnectionError, OSError):
                self.closed = True
                return None

            b1, b2 = head[0], head[1]
            fin = (b1 & 0x80) != 0
            rsv1 = (b1 & 0x40) != 0
            opcode = b1 & 0x0F
            masked = (b2 & 0x80) != 0
            length = b2 & 0x7F

            try:
                if length == 126:
                    length = struct.unpack("!H", await self.reader.readexactly(2))[0]
                elif length == 127:
                    length = struct.unpack("!Q", await self.reader.readexactly(8))[0]

                # Guard against abusive frame sizes (> 1MB)
                if length > 1_048_576:
                    await self.close()
                    return None

                mask_key = await self.reader.readexactly(4) if masked else b""
                data = await self.reader.readexactly(length) if length > 0 else b""
            except (asyncio.IncompleteReadError, ConnectionError, OSError):
                self.closed = True
                return None

            if masked and data:
                data = bytes(b ^ mask_key[i & 3] for i, b in enumerate(data))

            if opcode == 0x8:  # Close
                await self.close()
                return None
            if opcode == 0x9:  # Ping -> reply Pong
                await self.send_frame(0xA, data)
                continue
            if opcode == 0xA:  # Pong
                continue

            if opcode == 0x1:
                fragments.clear()
                msg_compressed = bool(rsv1 and self.deflate_enabled)
                fragments.append(data)
            elif opcode == 0x0:
                fragments.append(data)
            elif opcode == 0x2:
                # Ignore unexpected binary frames cleanly
                fragments.clear()
                msg_compressed = False
                continue

            if opcode in (0x1, 0x0) and fin:
                raw_msg = b"".join(fragments)
                fragments.clear()
                if msg_compressed:
                    try:
                        decomp = zlib.decompressobj(-15)
                        raw_msg = decomp.decompress(raw_msg + b"\x00\x00\xff\xff", 1_048_576)
                    except zlib.error:
                        return None
                try:
                    return raw_msg.decode("utf-8")
                except UnicodeDecodeError:
                    return None
        return None

    async def close(self) -> None:
        if self.closed:
            return
        self.closed = True
        try:
            self.writer.write(b"\x88\x00")
            await self.writer.drain()
        except Exception:
            pass
        try:
            self.writer.close()
            await self.writer.wait_closed()
        except Exception:
            pass


# =============================================================================
# Multiplayer Game Room
# =============================================================================
class GameRoom:
    def __init__(
        self,
        room_id: str,
        title: str,
        host_id: str,
        config: GameConfig | None = None,
        is_ranked_queue: bool = False,
        on_match_finished=None,
    ):
        self.id = room_id
        self.title = title[:28] or f"솔저타워 #{room_id}"
        self.host_id = host_id
        self.engine = SoldierTDEngine(config=config or GameConfig())
        self.clients: dict[str, WSClient] = {}
        self.spectators: set[str] = set()
        self.chat_log: list[dict] = []
        self.ai_seq: int = 1
        self.created_at = time.time()
        self.is_ranked_queue = is_ranked_queue
        self.results_recorded = False
        self.mmr_updates: dict[str, dict[str, Any]] = {}
        self._on_match_finished = on_match_finished
        self._sim_task: asyncio.Task | None = None
        self._bcast_seq: int = 0
        self._last_bcast_wave: int = -1
        self._last_alive_count: int = -1

    def summary(self) -> dict:
        human_count = sum(1 for p in self.engine.players.values() if not p.is_ai)
        ai_count = sum(1 for p in self.engine.players.values() if p.is_ai)
        return {
            "id": self.id,
            "title": self.title,
            "status": self.engine.status,
            "players": len(self.engine.players),
            "humans": human_count,
            "ais": ai_count,
            "max_players": MAX_PLAYERS,
            "wave": self.engine.global_wave,
            "max_waves": self.engine.config.max_waves,
            "trigger_delay": self.engine.config.trigger_delay,
            "starting_lives": self.engine.config.starting_lives,
            "difficulty": self.engine.config.difficulty,
        }

    def lobby_payload(self) -> dict:
        return {
            "type": "lobby_state",
            "room": self.summary(),
            "host_id": self.host_id,
            "config": self.engine.config.to_dict(),
            "players": self.engine.get_standings(),
            "chat": self.chat_log[-35:],
        }

    def add_chat(self, sender: str, text: str, color: str = "#e2e8f0", system: bool = False) -> dict:
        entry = {
            "sender": sender,
            "text": text[:200],
            "color": color,
            "system": system,
            "ts": round(time.time(), 1),
        }
        self.chat_log.append(entry)
        if len(self.chat_log) > 80:
            self.chat_log = self.chat_log[-80:]
        return entry

    async def broadcast_json(self, payload: dict) -> None:
        dead = []
        for cid, client in list(self.clients.items()):
            if client.closed:
                dead.append(cid)
                continue
            await client.send_json(payload)
        for cid in dead:
            self.clients.pop(cid, None)

    async def broadcast_lobby(self) -> None:
        await self.broadcast_json(self.lobby_payload())

    def start_loop(self) -> None:
        if self._sim_task and not self._sim_task.done():
            return
        self._sim_task = asyncio.create_task(self._run_loop())

    def stop_loop(self) -> None:
        if self._sim_task and not self._sim_task.done():
            self._sim_task.cancel()
        self._sim_task = None

    async def _run_loop(self) -> None:
        """Authoritative 20Hz simulation loop with 10Hz state broadcast."""
        sim_accum = 0.0
        broadcast_counter = 0
        last_time = time.monotonic()

        try:
            while self.clients and self.engine.status == "playing":
                now = time.monotonic()
                elapsed = min(0.15, now - last_time)
                last_time = now

                if not self.engine.paused:
                    sim_accum += elapsed * self.engine.speed
                    steps = 0
                    # Cap substeps per real tick to prevent spiral of death
                    while sim_accum >= SIM_DT and steps < 10:
                        self.engine.step(SIM_DT)
                        sim_accum -= SIM_DT
                        steps += 1
                        if self.engine.status != "playing":
                            break

                broadcast_counter += 1
                if self.engine.paused and self.engine.status == "playing":
                    # Throttle redundant heartbeats while paused (~1Hz instead of 10Hz)
                    if broadcast_counter >= 20:
                        broadcast_counter = 0
                        await self.broadcast_game_state()
                elif broadcast_counter >= 2 or self.engine.status != "playing":
                    broadcast_counter = 0
                    await self.broadcast_game_state()

                await asyncio.sleep(0.05)

            # Record ranked MMR & 75R speedrun records once on finish, then deliver final state cleanly
            if self.engine.status == "finished":
                if not self.results_recorded and self._on_match_finished:
                    self.results_recorded = True
                    await self._on_match_finished(self)
                if self.clients:
                    await self.broadcast_game_state()
        except asyncio.CancelledError:
            pass

    async def broadcast_game_state(self) -> None:
        if not self.clients:
            self.engine.flush_fx()
            return

        alive_cnt = sum(1 for p in self.engine.players.values() if p.alive)
        need_any_initial_standings = any(
            not cl.closed and not cl.sent_standings_once for cl in self.clients.values()
        )
        is_1hz = (
            (self._bcast_seq % 10 == 0)
            or need_any_initial_standings
            or (self.engine.global_wave != self._last_bcast_wave)
            or (alive_cnt != self._last_alive_count)
            or (self.engine.status == "finished")
        )
        self._bcast_seq += 1
        self._last_bcast_wave = self.engine.global_wave
        self._last_alive_count = alive_cnt

        # Precompute unified all-player compact building blocks once per broadcast tick
        lanes_cache = self.engine.serialize_all_lanes_cache(compact=True, include_1hz=is_1hz)

        # Pick a valid fallback lane if a spectator's watched player left
        fallback_pid = self.engine.player_order[0] if self.engine.player_order else None

        for cid, client in list(self.clients.items()):
            if client.closed:
                continue
            view_pid = client.view_player_id
            if not view_pid or view_pid not in self.engine.players:
                view_pid = cid if cid in self.engine.players else fallback_pid
                client.view_player_id = view_pid
            if not view_pid:
                continue
            self_pid = cid if cid in self.engine.players else None
            effective_aoi = (
                client.aoi_pids
                if client.aoi_pids is not None
                else {pid for pid in (self_pid, view_pid) if pid}
            )
            need_static = not client.sent_static_match
            need_standings = is_1hz or (not client.sent_standings_once)
            snap = self.engine.serialize_snapshot(
                view_pid,
                self_player_id=self_pid,
                lanes_cache=lanes_cache,
                compact=True,
                known_tower_revs=client.sent_tower_revs,
                aoi_pids=effective_aoi,
                include_static=need_static,
                include_standings=need_standings,
            )
            client.sent_static_match = True
            if need_standings:
                client.sent_standings_once = True
            snap["room_id"] = self.id
            snap["host_id"] = self.host_id
            snap["view_player_id"] = view_pid
            if self.engine.status == "finished" and self.mmr_updates:
                snap["mmr_updates"] = self.mmr_updates
            await client.send_json(snap)

        self.engine.flush_fx()


# =============================================================================
# Main Multiplayer Server
# =============================================================================
class SoldierTowerServer:
    def __init__(self, host: str = "0.0.0.0", port: int = 8765, db_path: str | Path | None = None):
        self.host = host
        self.port = port
        self.accounts = AccountStore(db_path=db_path)
        self.clients: dict[str, WSClient] = {}
        self.rooms: dict[str, GameRoom] = {}
        self.match_queue: list[str] = []
        self.queue_countdown: int = 0
        self._queue_task: asyncio.Task | None = None
        self._catalog_cache = self._build_catalog()
        self._catalog_json_bytes = json.dumps(
            self._catalog_cache, ensure_ascii=False, separators=(",", ":")
        ).encode("utf-8")
        self._catalog_gz_bytes = gzip.compress(self._catalog_json_bytes, compresslevel=6)
        self._catalog_etag = f'"{hashlib.sha1(self._catalog_json_bytes).hexdigest()[:16]}"'
        # RAM cache for compressible static files (HTML/CSS/JS/JSON/SVG): path -> (mtime_ns, etag, raw, gz, ctype)
        self._static_cache: dict[str, tuple[int, str, bytes, bytes, str]] = {}

    def _build_catalog(self) -> dict:
        return {
            "grid": {
                "cols": GRID_COLS,
                "rows": GRID_ROWS,
                "tile_size": TILE_SIZE,
                "waypoints_tiles": PATH_WAYPOINTS_TILES,
                "waypoints_px": PATH_WAYPOINTS_PX,
                "crossroads": [list(pt) for pt in sorted(CROSSROAD_TILES)],
                "void_tiles": [list(pt) for pt in sorted(VOID_TILES)],
            },
            "difficulties": DIFFICULTY_MODS,
            "rank_tiers": list(RANK_TIERS),
            "attack_types": list(ATTACK_TYPES),
            "armor_types": list(ARMOR_TYPES),
            "attack_labels": ATTACK_LABELS_KO,
            "armor_labels": ARMOR_LABELS_KO,
            "damage_matrix": DAMAGE_MATRIX,
            "lumber_upgrades": LUMBER_UPGRADES,
            "builders": serialize_all_builders(include_hidden=True),
            "shared_towers": serialize_shared_towers(),
            "waves_preview": [w.to_dict() for w in WAVES],
        }

    def list_rooms_summary(self) -> list[dict]:
        return [r.summary() for r in sorted(self.rooms.values(), key=lambda x: x.created_at, reverse=True)]

    def _server_stats_payload(self) -> dict:
        return {
            "online_count": len(self.clients),
            "active_rooms": len(self.rooms),
            "queue_count": len(self.match_queue),
            "queue_countdown": self.queue_countdown,
        }

    async def broadcast_room_list(self) -> None:
        payload = {"type": "room_list", "rooms": self.list_rooms_summary(), **self._server_stats_payload()}
        for client in list(self.clients.values()):
            if not client.closed and client.room_id is None:
                await client.send_json(payload)

    async def broadcast_queue_status(self) -> None:
        stats = self._server_stats_payload()
        queued_names = [
            self.clients[cid].name for cid in self.match_queue if cid in self.clients and not self.clients[cid].closed
        ]
        for client in list(self.clients.values()):
            if not client.closed and client.room_id is None:
                await client.send_json({
                    "type": "queue_status",
                    "in_queue": client.in_queue,
                    "queued_names": queued_names,
                    **stats,
                })

    def _apply_account_to_player(self, client: WSClient, player) -> None:
        prof = client.user_profile
        if prof:
            player.account_id = int(prof["id"])
            player.name = prof["display_name"]
            player.mmr = int(prof["mmr"])
            t = prof["tier"]
            player.tier_id = t["id"]
            player.tier_name = t["name"]
            player.tier_icon = t["icon"]
            player.tier_color = t["color"]
        else:
            player.account_id = None
            player.mmr = 0
            player.tier_id = ""
            player.tier_name = ""
            player.tier_icon = ""
            player.tier_color = ""

    async def _record_room_results(self, room: GameRoom) -> None:
        eng = room.engine
        standings = eng.get_standings()
        player_accounts: dict[str, int] = {}
        finish_times: dict[str, float] = {}
        human_count = 0
        has_strong_ai = False
        for pid, p in eng.players.items():
            if not p.is_ai:
                human_count += 1
                if p.account_id:
                    player_accounts[pid] = p.account_id
            elif p.ai_difficulty in ("hard", "pro"):
                has_strong_ai = True
            if p.finished_game and p.finish_time > 0:
                finish_times[pid] = p.finish_time

        competitive = room.is_ranked_queue or human_count >= 2 or has_strong_ai
        updates = self.accounts.record_match_results(
            room_title=room.title,
            difficulty=eng.config.difficulty,
            max_waves=eng.config.max_waves,
            standings=standings,
            player_account_ids=player_accounts,
            finish_times=finish_times,
            competitive_lobby=competitive,
        )
        room.mmr_updates = updates

        # Push refreshed user profile & updated tier badge to every logged-in participant
        for pid, upd in updates.items():
            cl = room.clients.get(pid)
            uid = upd.get("user_id")
            if not uid:
                continue
            fresh = self.accounts.get_user_by_id(uid)
            if fresh and cl:
                cl.user_profile = fresh
                if pid in eng.players:
                    self._apply_account_to_player(cl, eng.players[pid])
                await cl.send_json({"type": "auth_ok", "user": fresh})

    async def _join_match_queue(self, client: WSClient) -> None:
        if client.room_id:
            await self._leave_room(client)
        if client.id not in self.match_queue:
            self.match_queue.append(client.id)
        client.in_queue = True

        # Prune closed clients
        self.match_queue = [cid for cid in self.match_queue if cid in self.clients and not self.clients[cid].closed]
        if len(self.match_queue) >= MAX_PLAYERS:
            await self._launch_matchmaking_room()
            return

        if not self._queue_task or self._queue_task.done():
            self.queue_countdown = 20
            self._queue_task = asyncio.create_task(self._queue_countdown_loop())
        await self.broadcast_queue_status()

    async def _leave_match_queue(self, client: WSClient, broadcast: bool = True) -> None:
        client.in_queue = False
        if client.id in self.match_queue:
            self.match_queue.remove(client.id)
        if not self.match_queue:
            self.queue_countdown = 0
            if self._queue_task and not self._queue_task.done():
                self._queue_task.cancel()
            self._queue_task = None
        if broadcast:
            await self.broadcast_queue_status()

    async def _queue_countdown_loop(self) -> None:
        try:
            while self.match_queue and self.queue_countdown > 0:
                await asyncio.sleep(1.0)
                self.match_queue = [
                    cid for cid in self.match_queue if cid in self.clients and not self.clients[cid].closed
                ]
                if not self.match_queue:
                    self.queue_countdown = 0
                    break
                if len(self.match_queue) >= MAX_PLAYERS:
                    await self._launch_matchmaking_room()
                    return
                self.queue_countdown -= 1
                if self.queue_countdown <= 0:
                    await self._launch_matchmaking_room()
                    return
                await self.broadcast_queue_status()
        except asyncio.CancelledError:
            pass

    async def _launch_matchmaking_room(self) -> None:
        if self._queue_task and not self._queue_task.done():
            cur_task = asyncio.current_task()
            if cur_task is not self._queue_task:
                self._queue_task.cancel()
        self._queue_task = None
        self.queue_countdown = 0

        batch_ids: list[str] = []
        while self.match_queue and len(batch_ids) < MAX_PLAYERS:
            cid = self.match_queue.pop(0)
            cl = self.clients.get(cid)
            if cl and not cl.closed and cl.room_id is None:
                cl.in_queue = False
                batch_ids.append(cid)

        if not batch_ids:
            await self.broadcast_queue_status()
            return

        host_id = batch_ids[0]
        code = self._gen_room_code()
        cfg = GameConfig(
            max_waves=75,
            starting_lives=20,
            trigger_delay=5.0,
            allow_hidden=True,
            difficulty="classic",
        )
        room = GameRoom(
            code,
            f"⚡ 공식 8인 랭크 매칭 #{code}",
            host_id=host_id,
            config=cfg,
            is_ranked_queue=True,
            on_match_finished=self._record_room_results,
        )
        self.rooms[code] = room

        for cid in batch_ids:
            cl = self.clients[cid]
            room.clients[cid] = cl
            cl.room_id = code
            cl.view_player_id = cid
            cl.reset_sync()
            p = room.engine.add_player(cid, cl.name, is_ai=False, builder_id="soldier")
            self._apply_account_to_player(cl, p)

        # Fill remaining slots up to 8P with balanced Normal/Hard/Pro AI rivals for authentic 8P wave pressure!
        used_names = {p.name for p in room.engine.players.values()}
        ai_diffs = ("normal", "hard", "hard", "pro", "normal", "hard", "pro")
        ai_i = 0
        while len(room.engine.players) < MAX_PLAYERS:
            ai_id = f"ai_{room.ai_seq}"
            room.ai_seq += 1
            avail = [n for n in AI_NAMES if n not in used_names]
            ai_name = random.choice(avail) if avail else f"랭크봇#{room.ai_seq}[AI]"
            used_names.add(ai_name)
            p_ai = room.engine.add_player(
                ai_id,
                ai_name,
                is_ai=True,
                ai_difficulty=ai_diffs[ai_i % len(ai_diffs)],
                ai_personality=random.choice(AI_PERSONALITIES),
                builder_id="random",
            )
            p_ai.picked_random = True
            ai_i += 1

        room.add_chat(
            "시스템",
            f"⚡ 공식 8인 랭크 매칭 완료! (유저 {len(batch_ids)}명 + AI {MAX_PLAYERS - len(batch_ids)}명) — 종족 선택 후 게임을 시작하세요!",
            "#facc15",
            system=True,
        )
        for cid in batch_ids:
            await self.clients[cid].send_json({"type": "joined_room", "room_id": code, "role": "player", "ranked_queue": True})
        await room.broadcast_lobby()
        await self.broadcast_room_list()
        await self.broadcast_queue_status()

    def _gen_room_code(self) -> str:
        alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        for _ in range(100):
            code = "".join(secrets.choice(alphabet) for _ in range(4))
            if code not in self.rooms:
                return code
        return secrets.token_hex(3).upper()

    # =========================================================================
    # Raw TCP Connection Dispatch: HTTP Static / API vs RFC 6455 WebSocket
    # =========================================================================
    async def handle_connection(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            raw_head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=10.0)
        except Exception:
            writer.close()
            return

        try:
            head_text = raw_head.decode("iso-8859-1")
            lines = head_text.split("\r\n")
            req_line = lines[0].split(" ")
            if len(req_line) < 2:
                writer.close()
                return
            method, target = req_line[0].upper(), req_line[1]
            if "?" in target:
                path, query_str = target.split("?", 1)
                query = parse_qs(query_str)
            else:
                path, query = target, {}

            headers: dict[str, str] = {}
            for line in lines[1:]:
                if ":" in line:
                    k, v = line.split(":", 1)
                    headers[k.strip().lower()] = v.strip()
        except Exception:
            writer.close()
            return

        # WebSocket Upgrade check (with RFC 7692 permessage-deflate negotiation)
        if headers.get("upgrade", "").lower() == "websocket" and path.startswith("/ws"):
            ws_key = headers.get("sec-websocket-key", "")
            if not ws_key:
                await self._send_http(writer, 400, "Bad Request", b"Missing Sec-WebSocket-Key")
                return
            accept = base64.b64encode(hashlib.sha1((ws_key + WS_GUID).encode("ascii")).digest()).decode("ascii")
            ws_ext = headers.get("sec-websocket-extensions", "").lower()
            use_deflate = "permessage-deflate" in ws_ext
            ext_hdr = (
                "Sec-WebSocket-Extensions: permessage-deflate; server_no_context_takeover; client_no_context_takeover\r\n"
                if use_deflate
                else ""
            )
            resp = (
                "HTTP/1.1 101 Switching Protocols\r\n"
                "Upgrade: websocket\r\n"
                "Connection: Upgrade\r\n"
                f"Sec-WebSocket-Accept: {accept}\r\n"
                f"{ext_hdr}\r\n"
            ).encode("ascii")
            writer.write(resp)
            await writer.drain()
            await self._handle_ws_session(reader, writer, deflate_enabled=use_deflate)
            return

        accepts_gzip = "gzip" in headers.get("accept-encoding", "").lower()
        if_none_match = headers.get("if-none-match", "")

        # Helper to extract Bearer token
        auth_hdr = headers.get("authorization", "")
        bearer_token = auth_hdr[7:].strip() if auth_hdr.lower().startswith("bearer ") else ""

        # Read optional POST JSON body (capped at 16KB)
        req_body: dict[str, Any] = {}
        if method == "POST":
            try:
                clen = int(headers.get("content-length", "0"))
                if clen < 0 or clen > 16384:
                    await self._send_http(writer, 413, "Payload Too Large", b'{"ok":false,"error":"Payload too large"}', "application/json; charset=utf-8")
                    return
                raw_body = await asyncio.wait_for(reader.readexactly(clen), timeout=5.0) if clen > 0 else b"{}"
                parsed = json.loads(raw_body.decode("utf-8"))
                if isinstance(parsed, dict):
                    req_body = parsed
            except Exception:
                await self._send_http(writer, 400, "Bad Request", b'{"ok":false,"error":"Invalid JSON"}', "application/json; charset=utf-8")
                return

        # REST Auth & Leaderboard API endpoints
        if path == "/api/auth/register" and method == "POST":
            res = self.accounts.register(
                req_body.get("username", ""),
                req_body.get("password", ""),
                req_body.get("display_name", ""),
            )
            body = json.dumps(res, ensure_ascii=False).encode("utf-8")
            await self._send_http(writer, 200 if res["ok"] else 400, "OK" if res["ok"] else "Bad Request", body, "application/json; charset=utf-8")
            return

        if path == "/api/auth/login" and method == "POST":
            res = self.accounts.login(req_body.get("username", ""), req_body.get("password", ""))
            body = json.dumps(res, ensure_ascii=False).encode("utf-8")
            await self._send_http(writer, 200 if res["ok"] else 401, "OK" if res["ok"] else "Unauthorized", body, "application/json; charset=utf-8")
            return

        if path == "/api/auth/logout" and method == "POST":
            tok = bearer_token or str(req_body.get("token", ""))
            self.accounts.logout(tok)
            await self._send_http(writer, 200, "OK", b'{"ok":true}', "application/json; charset=utf-8")
            return

        if path == "/api/auth/me" and method in ("GET", "HEAD"):
            user = self.accounts.authenticate(bearer_token)
            if not user:
                payload = {"ok": False, "user": None, "recent_matches": []}
            else:
                prof = self.accounts.get_profile_with_history(user["id"], limit=15)
                payload = {"ok": True, "user": prof["user"], "recent_matches": prof["recent_matches"]} if prof else {"ok": False, "user": None, "recent_matches": []}
            body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            await self._send_http(
                writer, 200, "OK", body, "application/json; charset=utf-8",
                head_only=(method == "HEAD"), accepts_gzip=accepts_gzip,
            )
            return

        if path == "/api/leaderboard" and method in ("GET", "HEAD"):
            diff = (query.get("difficulty", ["all"])[0] or "all").lower()
            payload = {
                "ok": True,
                "tiers": list(RANK_TIERS),
                "rank_top": self.accounts.get_rank_leaderboard(limit=50),
                "speedrun_top": self.accounts.get_speedrun_leaderboard(difficulty=diff, limit=50),
                **self._server_stats_payload(),
            }
            body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            await self._send_http(
                writer, 200, "OK", body, "application/json; charset=utf-8",
                head_only=(method == "HEAD"), accepts_gzip=accepts_gzip,
            )
            return

        # Standard HTTP static / API handling
        if method not in ("GET", "HEAD"):
            await self._send_http(writer, 405, "Method Not Allowed", b"Method Not Allowed")
            return

        if path == "/api/health":
            body = json.dumps({"ok": True, "rooms": len(self.rooms), "clients": len(self.clients), "queue": len(self.match_queue)}).encode("utf-8")
            await self._send_http(writer, 200, "OK", body, "application/json; charset=utf-8", head_only=(method == "HEAD"))
            return

        if path == "/api/catalog":
            cat_cache = "public, max-age=300"
            if self._etag_matches(if_none_match, self._catalog_etag):
                await self._send_http(
                    writer, 304, "Not Modified", b"", "application/json; charset=utf-8",
                    head_only=True, cache_control=cat_cache, etag=self._catalog_etag, vary_encoding=True,
                )
                return
            cat_body = self._catalog_gz_bytes if accepts_gzip else self._catalog_json_bytes
            await self._send_http(
                writer, 200, "OK", cat_body, "application/json; charset=utf-8",
                head_only=(method == "HEAD"), cache_control=cat_cache,
                etag=self._catalog_etag, content_encoding=("gzip" if accepts_gzip else None), vary_encoding=True,
            )
            return

        # Serve static assets from web/ (with ETag/304, pre-cached gzip for text/JS/CSS/HTML, and 1-year immutable cache)
        rel = "index.html" if path in ("", "/") else path.lstrip("/")
        try:
            file_path = (WEB_DIR / rel).resolve()
            if not str(file_path).startswith(str(WEB_DIR.resolve())) or not file_path.is_file():
                await self._send_http(writer, 404, "Not Found", b"Not Found")
                return
            st = file_path.stat()
            is_immutable = ("v" in query) or path.startswith("/assets/") or path.startswith("/vendor/")
            cache_hdr = "public, max-age=31536000, immutable" if is_immutable else "no-cache"

            ctype, _ = mimetypes.guess_type(str(file_path))
            if not ctype:
                ctype = "application/octet-stream"
            is_text = (
                ctype.startswith("text/")
                or ctype in ("application/javascript", "application/x-javascript", "application/json", "image/svg+xml")
            )
            if ctype.startswith("text/") or ctype in ("application/javascript", "application/x-javascript", "application/json"):
                ctype += "; charset=utf-8"

            if is_text:
                key = str(file_path)
                cached = self._static_cache.get(key)
                if not cached or cached[0] != st.st_mtime_ns:
                    raw_bytes = file_path.read_bytes()
                    etag = f'"{hashlib.sha1(raw_bytes).hexdigest()[:16]}"'
                    gz_bytes = gzip.compress(raw_bytes, compresslevel=6)
                    cached = (st.st_mtime_ns, etag, raw_bytes, gz_bytes, ctype)
                    self._static_cache[key] = cached
                _, etag, raw_bytes, gz_bytes, ctype = cached
                if self._etag_matches(if_none_match, etag):
                    await self._send_http(
                        writer, 304, "Not Modified", b"", ctype,
                        head_only=True, cache_control=cache_hdr, etag=etag, vary_encoding=True,
                    )
                    return
                use_gz = accepts_gzip and len(gz_bytes) < len(raw_bytes)
                await self._send_http(
                    writer, 200, "OK", gz_bytes if use_gz else raw_bytes, ctype,
                    head_only=(method == "HEAD"), cache_control=cache_hdr,
                    etag=etag, content_encoding=("gzip" if use_gz else None), vary_encoding=True,
                )
            else:
                etag = f'W/"{st.st_mtime_ns:x}-{st.st_size:x}"'
                if self._etag_matches(if_none_match, etag):
                    await self._send_http(
                        writer, 304, "Not Modified", b"", ctype,
                        head_only=True, cache_control=cache_hdr, etag=etag,
                    )
                    return
                content = b"" if method == "HEAD" else file_path.read_bytes()
                await self._send_http(
                    writer, 200, "OK", content, ctype,
                    head_only=(method == "HEAD"), cache_control=cache_hdr,
                    etag=etag, content_length_override=st.st_size,
                )
        except Exception:
            await self._send_http(writer, 500, "Internal Server Error", b"Server Error")

    @staticmethod
    def _etag_matches(if_none_match: str, etag: str) -> bool:
        if not if_none_match or not etag:
            return False
        raw = if_none_match.strip()
        if raw == "*":
            return True
        norm = etag[2:] if etag.startswith("W/") else etag
        for token in raw.split(","):
            t = token.strip()
            if t == etag or (t[2:] if t.startswith("W/") else t) == norm:
                return True
        return False

    async def _send_http(
        self,
        writer: asyncio.StreamWriter,
        code: int,
        reason: str,
        body: bytes,
        content_type: str = "text/plain; charset=utf-8",
        head_only: bool = False,
        cache_control: str = "no-cache",
        etag: str | None = None,
        content_encoding: str | None = None,
        accepts_gzip: bool = False,
        vary_encoding: bool = False,
        content_length_override: int | None = None,
    ) -> None:
        if accepts_gzip and not content_encoding and code == 200 and len(body) >= 256:
            gz = gzip.compress(body, compresslevel=6)
            if len(gz) < len(body):
                body = gz
                content_encoding = "gzip"
            vary_encoding = True
        elif accepts_gzip and code == 200:
            vary_encoding = True

        lines = [f"HTTP/1.1 {code} {reason}"]
        if code != 304:
            clen = content_length_override if (content_length_override is not None and not content_encoding) else len(body)
            lines.append(f"Content-Type: {content_type}")
            lines.append(f"Content-Length: {clen}")
        lines.append(f"Cache-Control: {cache_control}")
        if etag:
            lines.append(f"ETag: {etag}")
        if content_encoding:
            lines.append(f"Content-Encoding: {content_encoding}")
        if vary_encoding or content_encoding:
            lines.append("Vary: Accept-Encoding")
        lines.append("Connection: close")
        header = ("\r\n".join(lines) + "\r\n\r\n").encode("ascii")
        try:
            writer.write(header if (head_only or code == 304) else header + body)
            await writer.drain()
        except Exception:
            pass
        finally:
            try:
                writer.close()
                await writer.wait_closed()
            except Exception:
                pass

    # =========================================================================
    # WebSocket Session & Message Router
    # =========================================================================
    async def _handle_ws_session(
        self,
        reader: asyncio.StreamReader,
        writer: asyncio.StreamWriter,
        deflate_enabled: bool = False,
    ) -> None:
        client_id = "u_" + secrets.token_hex(4)
        client = WSClient(client_id, reader, writer, deflate_enabled=deflate_enabled)
        self.clients[client_id] = client

        await client.send_json({
            "type": "welcome",
            "client_id": client_id,
            "catalog": self._catalog_cache,
            "rooms": self.list_rooms_summary(),
            **self._server_stats_payload(),
        })
        await self.broadcast_room_list()

        async def _ws_keepalive() -> None:
            """Send RFC 6455 Ping every 25s so cloud proxies (Render/Cloudflare) never drop idle lobbies."""
            try:
                while not client.closed:
                    await asyncio.sleep(25.0)
                    if not client.closed:
                        await client.send_frame(0x9, b"hb")
            except asyncio.CancelledError:
                pass

        keepalive_task = asyncio.create_task(_ws_keepalive())
        try:
            while not client.closed:
                text = await client.read_text_message()
                if text is None:
                    break
                try:
                    msg = json.loads(text)
                    if isinstance(msg, dict):
                        await self._dispatch_message(client, msg)
                except json.JSONDecodeError:
                    await client.send_json({"type": "error", "message": "잘못된 JSON 요청입니다."})
        finally:
            keepalive_task.cancel()
            await self._on_disconnect(client)

    async def _on_disconnect(self, client: WSClient) -> None:
        self.clients.pop(client.id, None)
        if client.in_queue or client.id in self.match_queue:
            await self._leave_match_queue(client, broadcast=True)
        if client.room_id:
            await self._leave_room(client)
        else:
            await self.broadcast_room_list()
        await client.close()

    async def _dispatch_message(self, client: WSClient, msg: dict[str, Any]) -> None:
        action = msg.get("type", "")

        if action == "ping":
            await client.send_json({"type": "pong", "t": msg.get("t", 0)})
            return

        if action == "auth":
            token = str(msg.get("token", "")).strip()
            user = self.accounts.authenticate(token) if token else None
            if user:
                client.user_id = int(user["id"])
                client.user_profile = user
                client.name = user["display_name"]
            else:
                client.user_id = None
                client.user_profile = None
            room = self.rooms.get(client.room_id or "")
            if room and client.id in room.engine.players:
                self._apply_account_to_player(client, room.engine.players[client.id])
                for cl in room.clients.values():
                    cl.sent_static_match = False
                if room.engine.status == "lobby":
                    await room.broadcast_lobby()
            await client.send_json({"type": "auth_ok", "user": user})
            return

        if action == "join_queue":
            name = str(msg.get("name", "")).strip()[:18]
            if name and not client.user_profile:
                client.name = name
            await self._join_match_queue(client)
            return

        if action == "leave_queue":
            await self._leave_match_queue(client, broadcast=True)
            return

        if action == "queue_start_now":
            if client.id in self.match_queue:
                await self._launch_matchmaking_room()
            return

        if action == "set_name":
            name = str(msg.get("name", "")).strip()[:18]
            if name and not client.user_profile:
                client.name = name
                room = self.rooms.get(client.room_id or "")
                if room and client.id in room.engine.players:
                    room.engine.players[client.id].name = name
                    for cl in room.clients.values():
                        cl.sent_static_match = False
                    if room.engine.status == "lobby":
                        await room.broadcast_lobby()
            return

        if action == "list_rooms":
            await client.send_json({"type": "room_list", "rooms": self.list_rooms_summary(), **self._server_stats_payload()})
            return

        if action == "create_room":
            if client.in_queue:
                await self._leave_match_queue(client, broadcast=True)
            if client.room_id:
                await self._leave_room(client)
            name = str(msg.get("name", "")).strip()[:18]
            if name and not client.user_profile:
                client.name = name
            title = str(msg.get("title", "")).strip()[:28] or f"{client.name}의 솔저타워"
            diff = str(msg.get("difficulty", "classic"))
            if diff not in DIFFICULTY_MODS:
                diff = "classic"
            cfg = GameConfig(
                max_waves=75 if int(msg.get("max_waves", 75)) >= 50 else 35,
                starting_lives=max(5, min(50, int(msg.get("starting_lives", 20)))),
                trigger_delay=float(msg.get("trigger_delay", 5.0)),
                allow_hidden=bool(msg.get("allow_hidden", True)),
                difficulty=diff,
            )
            code = self._gen_room_code()
            room = GameRoom(code, title, host_id=client.id, config=cfg, on_match_finished=self._record_room_results)
            self.rooms[code] = room
            room.clients[client.id] = client
            client.room_id = code
            client.view_player_id = client.id
            client.reset_sync()
            p = room.engine.add_player(client.id, client.name, is_ai=False, builder_id="soldier")
            self._apply_account_to_player(client, p)
            room.add_chat("시스템", f"방 [{code}]이 생성되었습니다. '-r' 입력 시 랜덤(+히든 15%) 건설자 선택!", "#facc15", system=True)
            await client.send_json({"type": "joined_room", "room_id": code, "role": "player"})
            await room.broadcast_lobby()
            await self.broadcast_room_list()
            return

        if action == "join_room":
            code = str(msg.get("room_id", "")).strip().upper()
            room = self.rooms.get(code)
            if not room:
                await client.send_json({"type": "error", "message": f"방 [{code}]을 찾을 수 없습니다."})
                return
            if client.in_queue:
                await self._leave_match_queue(client, broadcast=True)
            if client.room_id:
                await self._leave_room(client)
            name = str(msg.get("name", "")).strip()[:18]
            if name and not client.user_profile:
                client.name = name

            room.clients[client.id] = client
            client.room_id = code
            client.reset_sync()

            if room.engine.status == "lobby" and len(room.engine.players) < MAX_PLAYERS:
                p = room.engine.add_player(client.id, client.name, is_ai=False, builder_id="soldier")
                self._apply_account_to_player(client, p)
                client.view_player_id = client.id
                room.add_chat("시스템", f"{client.name} 님이 입장했습니다.", "#38bdf8", system=True)
                await client.send_json({"type": "joined_room", "room_id": code, "role": "player"})
                await room.broadcast_lobby()
            else:
                # Join as live spectator!
                room.spectators.add(client.id)
                client.view_player_id = room.engine.player_order[0] if room.engine.player_order else None
                room.add_chat("시스템", f"👁️ {client.name} 님이 관전자로 입장했습니다.", "#94a3b8", system=True)
                await client.send_json({"type": "joined_room", "room_id": code, "role": "spectator"})
                if room.engine.status == "lobby":
                    await room.broadcast_lobby()
                else:
                    await room.broadcast_game_state()
            await self.broadcast_room_list()
            return

        if action == "leave_room":
            await self._leave_room(client)
            await client.send_json({"type": "left_room", "rooms": self.list_rooms_summary()})
            return

        # All remaining actions require being in a room
        room = self.rooms.get(client.room_id or "")
        if not room:
            await client.send_json({"type": "error", "message": "먼저 방에 입장해 주세요."})
            return

        await self._handle_room_action(client, room, action, msg)

    async def _leave_room(self, client: WSClient) -> None:
        code = client.room_id
        if not code:
            return
        client.room_id = None
        client.view_player_id = None
        client.reset_sync()
        room = self.rooms.get(code)
        if not room:
            return

        room.clients.pop(client.id, None)
        room.spectators.discard(client.id)

        if room.engine.status == "lobby":
            room.engine.remove_player(client.id)
        else:
            # During an active game, mark disconnected player eliminated if alive so game continues cleanly
            p = room.engine.players.get(client.id)
            if p and p.alive and not p.is_ai:
                p.alive = False
                p.lives = 0
                p.eliminated_wave = room.engine.global_wave
                p.eliminated_at = room.engine.game_time
                p.creeps.clear()
                p.spawners.clear()
                room.engine._push_global_event("eliminated", f"🚪 {p.name} 님이 퇴장하여 탈락 처리되었습니다.")

        # Reassign host if needed
        if room.host_id == client.id:
            human_ids = [cid for cid in room.clients if cid in room.engine.players]
            if human_ids:
                room.host_id = human_ids[0]
            elif room.clients:
                room.host_id = next(iter(room.clients))

        if not room.clients:
            room.stop_loop()
            self.rooms.pop(code, None)
        else:
            room.add_chat("시스템", f"{client.name} 님이 퇴장했습니다.", "#94a3b8", system=True)
            if room.engine.status == "lobby":
                await room.broadcast_lobby()
            else:
                await room.broadcast_game_state()

        await self.broadcast_room_list()

    async def _handle_room_action(self, client: WSClient, room: GameRoom, action: str, msg: dict) -> None:
        eng = room.engine
        is_host = (client.id == room.host_id)

        # Chat (with classic WC3 -r / -random command!)
        if action == "chat":
            text = str(msg.get("text", "")).strip()[:200]
            if not text:
                return
            low = text.lower()
            if eng.status == "lobby" and low in ("-r", "-random", "/r", "/random") and client.id in eng.players:
                eng.select_builder(client.id, "random")
                entry = room.add_chat("시스템", f"🎲 {client.name} 님이 -R 랜덤 건설자를 선택했습니다! (히든 15% + 시작 +10G)", "#facc15", system=True)
                await room.broadcast_json({"type": "chat", "entry": entry})
                await room.broadcast_lobby()
                return
            p = eng.players.get(client.id)
            color = p.color if p else "#cbd5e1"
            entry = room.add_chat(client.name, text, color=color, system=False)
            await room.broadcast_json({"type": "chat", "entry": entry})
            return

        # Lobby Actions
        if action == "select_builder":
            res = eng.select_builder(client.id, str(msg.get("builder_id", "soldier")))
            if not res["ok"]:
                await client.send_json({"type": "toast", "level": "error", "message": res["error"]})
            else:
                await room.broadcast_lobby()
            return

        if action == "update_config" and is_host and eng.status == "lobby":
            if "max_waves" in msg:
                eng.config.max_waves = 75 if int(msg["max_waves"]) >= 50 else 35
            if "starting_lives" in msg:
                lives = max(5, min(50, int(msg["starting_lives"])))
                eng.config.starting_lives = lives
                for p in eng.players.values():
                    p.lives = lives
                    p.max_lives = lives
            if "trigger_delay" in msg:
                d = float(msg["trigger_delay"])
                if d in (2.0, 3.0, 5.0, 8.0):
                    eng.config.trigger_delay = d
            if "allow_hidden" in msg:
                eng.config.allow_hidden = bool(msg["allow_hidden"])
            if "difficulty" in msg and str(msg["difficulty"]) in DIFFICULTY_MODS:
                eng.config.difficulty = str(msg["difficulty"])
            await room.broadcast_lobby()
            await self.broadcast_room_list()
            return

        if action == "add_ai" and is_host and eng.status == "lobby":
            count = max(1, min(MAX_PLAYERS - len(eng.players), int(msg.get("count", 1))))
            diff = str(msg.get("difficulty", "normal"))
            if diff not in ("easy", "normal", "hard", "pro"):
                diff = "normal"
            b_req = str(msg.get("builder_id", "random"))
            used_names = {p.name for p in eng.players.values()}
            for _ in range(count):
                if len(eng.players) >= MAX_PLAYERS:
                    break
                ai_id = f"ai_{room.ai_seq}"
                room.ai_seq += 1
                avail = [n for n in AI_NAMES if n not in used_names]
                ai_name = random.choice(avail) if avail else f"봇#{room.ai_seq}[AI]"
                used_names.add(ai_name)
                pers = random.choice(AI_PERSONALITIES)
                b_pick = b_req
                if b_pick not in ("random",) and b_pick not in {b.id for b in REGULAR_BUILDERS}:
                    b_pick = "random"
                p = eng.add_player(
                    ai_id,
                    ai_name,
                    is_ai=True,
                    ai_difficulty=diff,
                    ai_personality=pers,
                    builder_id=b_pick,
                )
                if b_pick == "random":
                    p.picked_random = True
            await room.broadcast_lobby()
            await self.broadcast_room_list()
            return

        if action == "remove_ai" and is_host and eng.status == "lobby":
            target_id = str(msg.get("player_id", ""))
            p = eng.players.get(target_id)
            if p and p.is_ai:
                eng.remove_player(target_id)
                await room.broadcast_lobby()
                await self.broadcast_room_list()
            return

        if action == "start_game" and is_host and eng.status == "lobby":
            res = eng.start_match()
            if not res["ok"]:
                await client.send_json({"type": "toast", "level": "error", "message": res["error"]})
                return
            room._bcast_seq = 0
            room._last_bcast_wave = -1
            room._last_alive_count = -1
            for cid, cl in room.clients.items():
                cl.reset_sync()
                cl.view_player_id = cid if cid in eng.players else (eng.player_order[0] if eng.player_order else None)
            await room.broadcast_game_state()
            room.start_loop()
            await self.broadcast_room_list()
            return

        if action == "rematch" and is_host and eng.status == "finished":
            room.stop_loop()
            room.results_recorded = False
            room.mmr_updates = {}
            room._bcast_seq = 0
            room._last_bcast_wave = -1
            room._last_alive_count = -1
            eng.status = "lobby"
            eng.global_wave = 0
            for cl in room.clients.values():
                cl.reset_sync()
            for p in eng.players.values():
                p.alive = True
                p.lives = eng.config.starting_lives
                p.max_lives = eng.config.starting_lives
                p.towers.clear()
                p.creeps.clear()
                p.spawners.clear()
                p.towers_rev += 1
                p._dirty_tower_ids.clear()
                p._last_burst_state = False
                if p.picked_random:
                    p.builder_id = "random"
            room.add_chat("시스템", "🔄 로비로 돌아왔습니다. 건설자를 고르고 다시 시작하세요!", "#38bdf8", system=True)
            await room.broadcast_lobby()
            await self.broadcast_room_list()
            return

        # In-Game Camera AOI, View & Speed Controls
        if action == "set_aoi":
            raw_pids = msg.get("pids")
            if isinstance(raw_pids, list):
                new_aoi = {str(x) for x in raw_pids[:12] if str(x) in eng.players}
                prev_aoi = client.aoi_pids or set()
                # Refresh exact tower angles/kills for any sector newly entering the camera frustum
                for pid in new_aoi - prev_aoi:
                    client.sent_tower_revs.pop(pid, None)
                client.aoi_pids = new_aoi
            return

        if action == "set_view_lane":
            target_pid = str(msg.get("player_id", ""))
            if target_pid in eng.players:
                client.view_player_id = target_pid
                if client.aoi_pids is not None and target_pid not in client.aoi_pids:
                    client.aoi_pids.add(target_pid)
                    client.sent_tower_revs.pop(target_pid, None)
                if eng.status != "lobby":
                    self_pid = client.id if client.id in eng.players else None
                    effective_aoi = (
                        client.aoi_pids
                        if client.aoi_pids is not None
                        else {pid for pid in (self_pid, target_pid) if pid}
                    )
                    snap = eng.serialize_snapshot(
                        target_pid,
                        self_player_id=self_pid,
                        compact=True,
                        known_tower_revs=client.sent_tower_revs,
                        aoi_pids=effective_aoi,
                        include_static=not client.sent_static_match,
                        include_standings=not client.sent_standings_once,
                    )
                    client.sent_static_match = True
                    client.sent_standings_once = True
                    snap["room_id"] = room.id
                    snap["host_id"] = room.host_id
                    snap["view_player_id"] = target_pid
                    await client.send_json(snap)
            return

        if action == "set_speed" and is_host and eng.status == "playing":
            try:
                spd = float(msg.get("speed", 1.0))
                eng.set_speed(spd)
            except (TypeError, ValueError):
                pass
            return

        if action == "toggle_pause" and is_host and eng.status == "playing":
            eng.paused = not eng.paused
            await room.broadcast_game_state()
            return

        if action == "skip_prep" and is_host and eng.status == "playing":
            eng.skip_prep()
            return

        # In-Game Player Combat Actions
        if eng.status != "playing" or client.id not in eng.players:
            return

        res: dict | None = None
        if action == "build_tower":
            res = eng.build_tower(
                client.id,
                str(msg.get("tower_id", "")),
                int(msg.get("col", -1)),
                int(msg.get("row", -1)),
            )
        elif action == "sell_tower":
            res = eng.sell_tower(client.id, int(msg.get("tower_id", -1)))
        elif action == "upgrade_tower":
            res = {"ok": False, "error": "유닛 업그레이드가 삭제되었습니다. 상위 타워 건설 또는 목재 강화를 이용하세요."}
        elif action == "set_target_mode":
            res = eng.set_tower_target_mode(client.id, int(msg.get("tower_id", -1)), str(msg.get("mode", "first")))
        elif action == "set_focus":
            cid_raw = msg.get("creep_id")
            res = eng.set_focus_creep(client.id, int(cid_raw) if cid_raw is not None else None)
        elif action == "buy_lumber_upgrade":
            res = eng.buy_lumber_upgrade(client.id, str(msg.get("key", "")))
        elif action == "summon_bonus":
            res = eng.summon_bonus_unit(client.id)

        if res is not None:
            if not res.get("ok"):
                await client.send_json({"type": "toast", "level": "error", "message": res.get("error", "실행 실패")})
            else:
                await client.send_json({"type": "action_ok", "action": action, **res})

    async def start(self) -> asyncio.AbstractServer:
        srv = await asyncio.start_server(self.handle_connection, self.host, self.port)
        return srv


async def main() -> None:
    parser = argparse.ArgumentParser(description="Soldier Tower Multiplayer Server (Warcraft III Edition)")
    parser.add_argument("--host", default=os.environ.get("HOST", "0.0.0.0"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8765")))
    args = parser.parse_args()

    server = SoldierTowerServer(host=args.host, port=args.port)
    tcp_server = await server.start()
    addrs = ", ".join(str(sock.getsockname()) for sock in tcp_server.sockets or [])
    print(f"⚔️  Soldier Tower Multiplayer Server running on http://localhost:{args.port} (bound: {addrs})", flush=True)
    async with tcp_server:
        await tcp_server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nServer stopped.")
