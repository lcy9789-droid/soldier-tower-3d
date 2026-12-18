"""SQLite Account Auth, Rank Tier (Bronze -> Grandmaster), and 75R Speedrun Leaderboard.

100% pure Python stdlib (sqlite3 + PBKDF2-HMAC-SHA256 + secrets) — zero external dependencies.
"""

from __future__ import annotations

import hashlib
import hmac
import os
import re
import secrets
import sqlite3
import time
from pathlib import Path
from typing import Any

DEFAULT_STARTING_MMR = 950
MIN_MMR = 600
SESSION_TTL_SECONDS = 30 * 24 * 3600  # 30 days
PBKDF2_ITERATIONS = 120_000

RANK_TIERS: tuple[dict[str, Any], ...] = (
    {"id": "bronze", "name": "브론즈", "icon": "🥉", "color": "#cd7f32", "min_mmr": 0, "next_mmr": 1000},
    {"id": "silver", "name": "실버", "icon": "🥈", "color": "#cbd5e1", "min_mmr": 1000, "next_mmr": 1200},
    {"id": "gold", "name": "골드", "icon": "🥇", "color": "#facc15", "min_mmr": 1200, "next_mmr": 1400},
    {"id": "platinum", "name": "플래티넘", "icon": "💠", "color": "#2dd4bf", "min_mmr": 1400, "next_mmr": 1600},
    {"id": "diamond", "name": "다이아몬드", "icon": "💎", "color": "#60a5fa", "min_mmr": 1600, "next_mmr": 1800},
    {"id": "master", "name": "마스터", "icon": "🔮", "color": "#c084fc", "min_mmr": 1800, "next_mmr": 2000},
    {"id": "grandmaster", "name": "그랜드마스터", "icon": "👑", "color": "#f43f5e", "min_mmr": 2000, "next_mmr": None},
)

USERNAME_RE = re.compile(r"^[0-9A-Za-z가-힣_.-]{2,16}$")


def tier_for_mmr(mmr: int) -> dict[str, Any]:
    chosen = RANK_TIERS[0]
    for t in RANK_TIERS:
        if mmr >= t["min_mmr"]:
            chosen = t
    next_mmr = chosen["next_mmr"]
    if next_mmr is None:
        progress = 100
        to_next = 0
    else:
        span = max(1, next_mmr - chosen["min_mmr"])
        progress = max(0, min(100, int(round(((mmr - chosen["min_mmr"]) / span) * 100))))
        to_next = max(0, next_mmr - mmr)
    return {
        "id": chosen["id"],
        "name": chosen["name"],
        "icon": chosen["icon"],
        "color": chosen["color"],
        "min_mmr": chosen["min_mmr"],
        "next_mmr": next_mmr,
        "to_next": to_next,
        "progress_pct": progress,
    }


def _hash_password(password: str, salt_hex: str | None = None) -> str:
    salt = bytes.fromhex(salt_hex) if salt_hex else secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${salt.hex()}${dk.hex()}"


def _verify_password(password: str, stored: str) -> bool:
    try:
        algo, salt_hex, hash_hex = stored.split("$", 2)
        if algo != "pbkdf2_sha256":
            return False
        candidate = _hash_password(password, salt_hex=salt_hex)
        return hmac.compare_digest(candidate, stored)
    except Exception:
        return False


def format_duration_mmss(sec: float | None) -> str:
    if sec is None or sec <= 0:
        return "-"
    mins = int(sec // 60)
    rem = sec - mins * 60
    return f"{mins:02d}:{rem:04.1f}"


class AccountStore:
    """Thread/async-safe SQLite store for user accounts, sessions, MMR, and 75R speedruns."""

    def __init__(self, db_path: str | Path | None = None):
        if db_path is None:
            env_path = os.environ.get("SOLDIER_TOWER_DB", "").strip()
            if env_path:
                db_path = Path(env_path)
            else:
                db_path = Path(__file__).resolve().parent.parent / "data" / "soldier_tower.db"
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(str(self.db_path), timeout=10.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL;")
        conn.execute("PRAGMA foreign_keys=ON;")
        conn.execute("PRAGMA busy_timeout=5000;")
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    username TEXT NOT NULL,
                    username_lower TEXT NOT NULL UNIQUE,
                    display_name TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    mmr INTEGER NOT NULL DEFAULT 950,
                    games_played INTEGER NOT NULL DEFAULT 0,
                    wins INTEGER NOT NULL DEFAULT 0,
                    top4 INTEGER NOT NULL DEFAULT 0,
                    clears_75r INTEGER NOT NULL DEFAULT 0,
                    best_75r_time REAL,
                    total_first_clears INTEGER NOT NULL DEFAULT 0,
                    total_kills INTEGER NOT NULL DEFAULT 0,
                    created_at REAL NOT NULL,
                    last_login_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS sessions (
                    token TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    created_at REAL NOT NULL,
                    expires_at REAL NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

                CREATE TABLE IF NOT EXISTS speedrun_records (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    display_name TEXT NOT NULL,
                    builder_id TEXT NOT NULL,
                    builder_name TEXT NOT NULL,
                    builder_icon TEXT NOT NULL,
                    difficulty TEXT NOT NULL,
                    player_count INTEGER NOT NULL,
                    clear_time_sec REAL NOT NULL,
                    lives_left INTEGER NOT NULL,
                    first_clears INTEGER NOT NULL,
                    total_kills INTEGER NOT NULL,
                    recorded_at REAL NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_speedrun_time ON speedrun_records(difficulty, clear_time_sec);

                CREATE TABLE IF NOT EXISTS match_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    room_title TEXT NOT NULL,
                    rank INTEGER NOT NULL,
                    total_players INTEGER NOT NULL,
                    builder_id TEXT NOT NULL,
                    builder_name TEXT NOT NULL,
                    difficulty TEXT NOT NULL,
                    highest_wave INTEGER NOT NULL,
                    clear_time_sec REAL,
                    mmr_before INTEGER NOT NULL,
                    mmr_after INTEGER NOT NULL,
                    mmr_delta INTEGER NOT NULL,
                    played_at REAL NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_history_user ON match_history(user_id, played_at DESC);
                """
            )

    def _serialize_user(self, row: sqlite3.Row) -> dict[str, Any]:
        mmr = int(row["mmr"])
        games = int(row["games_played"])
        wins = int(row["wins"])
        win_rate = round((wins / games) * 100, 1) if games > 0 else 0.0
        best_t = row["best_75r_time"]
        return {
            "id": int(row["id"]),
            "username": row["username"],
            "display_name": row["display_name"],
            "mmr": mmr,
            "tier": tier_for_mmr(mmr),
            "games_played": games,
            "wins": wins,
            "top4": int(row["top4"]),
            "win_rate": win_rate,
            "clears_75r": int(row["clears_75r"]),
            "best_75r_time": round(float(best_t), 2) if best_t is not None else None,
            "best_75r_label": format_duration_mmss(best_t),
            "total_first_clears": int(row["total_first_clears"]),
            "total_kills": int(row["total_kills"]),
        }

    # =========================================================================
    # Auth Operations
    # =========================================================================
    def register(self, username: str, password: str, display_name: str = "") -> dict[str, Any]:
        uname = str(username or "").strip()
        pwd = str(password or "")
        dname = str(display_name or "").strip()[:16] or uname

        if not USERNAME_RE.match(uname):
            return {"ok": False, "error": "아이디는 2~16자의 한글/영문/숫자(_, ., -)만 사용할 수 있습니다."}
        if len(pwd) < 4 or len(pwd) > 64:
            return {"ok": False, "error": "비밀번호는 4~64자 사이로 입력해 주세요."}
        if len(dname) < 2:
            return {"ok": False, "error": "지휘관 닉네임은 2자 이상이어야 합니다."}

        now = time.time()
        pw_hash = _hash_password(pwd)
        token = secrets.token_urlsafe(32)

        try:
            with self._connect() as conn:
                cur = conn.execute(
                    """
                    INSERT INTO users (username, username_lower, display_name, password_hash, mmr, created_at, last_login_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (uname, uname.lower(), dname, pw_hash, DEFAULT_STARTING_MMR, now, now),
                )
                uid = int(cur.lastrowid)
                conn.execute(
                    "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
                    (token, uid, now, now + SESSION_TTL_SECONDS),
                )
                row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
        except sqlite3.IntegrityError:
            return {"ok": False, "error": "이미 사용 중인 아이디입니다. 다른 아이디를 선택해 주세요."}

        return {"ok": True, "token": token, "user": self._serialize_user(row)}

    def login(self, username: str, password: str) -> dict[str, Any]:
        uname = str(username or "").strip()
        pwd = str(password or "")
        if not uname or not pwd:
            return {"ok": False, "error": "아이디와 비밀번호를 모두 입력해 주세요."}

        now = time.time()
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM users WHERE username_lower = ?", (uname.lower(),)).fetchone()
            if not row or not _verify_password(pwd, row["password_hash"]):
                return {"ok": False, "error": "아이디 또는 비밀번호가 일치하지 않습니다."}

            uid = int(row["id"])
            token = secrets.token_urlsafe(32)
            conn.execute("UPDATE users SET last_login_at = ? WHERE id = ?", (now, uid))
            conn.execute("DELETE FROM sessions WHERE expires_at < ?", (now,))
            conn.execute(
                "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
                (token, uid, now, now + SESSION_TTL_SECONDS),
            )
            row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()

        return {"ok": True, "token": token, "user": self._serialize_user(row)}

    def logout(self, token: str) -> None:
        if not token:
            return
        with self._connect() as conn:
            conn.execute("DELETE FROM sessions WHERE token = ?", (token,))

    def authenticate(self, token: str | None) -> dict[str, Any] | None:
        if not token:
            return None
        now = time.time()
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT u.* FROM sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token = ? AND s.expires_at > ?
                """,
                (token, now),
            ).fetchone()
            if not row:
                return None
            return self._serialize_user(row)

    def get_user_by_id(self, user_id: int) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            return self._serialize_user(row) if row else None

    def get_profile_with_history(self, user_id: int, limit: int = 15) -> dict[str, Any] | None:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
            if not row:
                return None
            hist_rows = conn.execute(
                """
                SELECT * FROM match_history
                WHERE user_id = ?
                ORDER BY played_at DESC
                LIMIT ?
                """,
                (user_id, limit),
            ).fetchall()
            # Global rank position
            rank_row = conn.execute(
                """
                SELECT COUNT(*) + 1 AS pos FROM users
                WHERE mmr > ? OR (mmr = ? AND wins > ?)
                """,
                (row["mmr"], row["mmr"], row["wins"]),
            ).fetchone()
            user = self._serialize_user(row)
            user["global_rank"] = int(rank_row["pos"]) if rank_row else 1
            history = [
                {
                    "room_title": h["room_title"],
                    "rank": int(h["rank"]),
                    "total_players": int(h["total_players"]),
                    "builder_id": h["builder_id"],
                    "builder_name": h["builder_name"],
                    "difficulty": h["difficulty"],
                    "highest_wave": int(h["highest_wave"]),
                    "clear_time_sec": round(float(h["clear_time_sec"]), 2) if h["clear_time_sec"] else None,
                    "clear_time_label": format_duration_mmss(h["clear_time_sec"]),
                    "mmr_before": int(h["mmr_before"]),
                    "mmr_after": int(h["mmr_after"]),
                    "mmr_delta": int(h["mmr_delta"]),
                    "played_at": h["played_at"],
                }
                for h in hist_rows
            ]
            return {"user": user, "recent_matches": history}

    # =========================================================================
    # MMR Calculation & Match + 75R Speedrun Recording
    # =========================================================================
    def compute_mmr_delta(
        self,
        rank: int,
        total_players: int,
        difficulty: str,
        max_waves: int,
        finished_75r: bool,
        competitive_lobby: bool,
    ) -> int:
        diff_mult = {"normal": 0.72, "classic": 1.0, "hell": 1.35}.get(difficulty, 1.0)
        if total_players <= 1:
            # Solo 75R challenge rewards clear without punishing practice failures
            if finished_75r and max_waves >= 75:
                return max(8, int(round(18 * diff_mult)))
            return 0

        mid = (total_players + 1) / 2.0
        base_k = 24.0 + min(18.0, (total_players - 2) * 3.0)  # 2P=24, 4P=30, 8P=42
        pos_score = ((mid - rank) / max(0.5, mid - 1.0)) * base_k

        wave_mult = 1.0 if max_waves >= 75 else 0.65
        quality_mult = 1.0 if competitive_lobby else 0.65
        delta = pos_score * diff_mult * wave_mult * quality_mult

        if finished_75r and max_waves >= 75:
            delta += (14.0 if rank == 1 else 10.0) * diff_mult

        return int(round(delta))

    def record_match_results(
        self,
        room_title: str,
        difficulty: str,
        max_waves: int,
        standings: list[dict[str, Any]],
        player_account_ids: dict[str, int],
        finish_times: dict[str, float],
        competitive_lobby: bool,
    ) -> dict[str, dict[str, Any]]:
        """Persist MMR updates, match history, and 75R speedrun records for all logged-in participants."""
        updates: dict[str, dict[str, Any]] = {}
        if not player_account_ids:
            return updates

        total_players = max(1, len(standings))
        now = time.time()

        with self._connect() as conn:
            for st in standings:
                pid = st["id"]
                uid = player_account_ids.get(pid)
                if not uid:
                    continue
                row = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
                if not row:
                    continue

                rank = int(st["rank"])
                is_win = rank == 1
                is_top4 = rank <= min(4, max(1, total_players // 2 if total_players <= 4 else 4))
                finished_game = bool(st.get("finished_game"))
                is_75r_clear = finished_game and max_waves >= 75
                clear_time = float(finish_times.get(pid, 0.0)) if is_75r_clear else None
                if clear_time is not None and clear_time <= 0.0:
                    clear_time = None

                mmr_before = int(row["mmr"])
                delta = self.compute_mmr_delta(
                    rank=rank,
                    total_players=total_players,
                    difficulty=difficulty,
                    max_waves=max_waves,
                    finished_75r=is_75r_clear,
                    competitive_lobby=competitive_lobby,
                )
                mmr_after = max(MIN_MMR, mmr_before + delta)
                actual_delta = mmr_after - mmr_before

                tier_before = tier_for_mmr(mmr_before)
                tier_after = tier_for_mmr(mmr_after)
                tier_idx = {t["id"]: i for i, t in enumerate(RANK_TIERS)}
                promoted = tier_idx[tier_after["id"]] > tier_idx[tier_before["id"]]
                demoted = tier_idx[tier_after["id"]] < tier_idx[tier_before["id"]]

                prev_best = row["best_75r_time"]
                new_best_time = prev_best
                new_75r_record = False
                if clear_time is not None and (prev_best is None or clear_time < float(prev_best)):
                    new_best_time = clear_time
                    new_75r_record = True

                conn.execute(
                    """
                    UPDATE users SET
                        mmr = ?,
                        games_played = games_played + 1,
                        wins = wins + ?,
                        top4 = top4 + ?,
                        clears_75r = clears_75r + ?,
                        best_75r_time = ?,
                        total_first_clears = total_first_clears + ?,
                        total_kills = total_kills + ?
                    WHERE id = ?
                    """,
                    (
                        mmr_after,
                        1 if is_win else 0,
                        1 if is_top4 else 0,
                        1 if is_75r_clear else 0,
                        new_best_time,
                        int(st.get("first_clears", 0)),
                        int(st.get("total_kills", 0)),
                        uid,
                    ),
                )

                conn.execute(
                    """
                    INSERT INTO match_history (
                        user_id, room_title, rank, total_players, builder_id, builder_name,
                        difficulty, highest_wave, clear_time_sec, mmr_before, mmr_after, mmr_delta, played_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        uid,
                        room_title[:36],
                        rank,
                        total_players,
                        str(st.get("builder_id", "soldier")),
                        str(st.get("builder_name", "")),
                        difficulty,
                        int(st.get("highest_cleared_wave", 0)),
                        clear_time,
                        mmr_before,
                        mmr_after,
                        actual_delta,
                        now,
                    ),
                )

                if clear_time is not None:
                    conn.execute(
                        """
                        INSERT INTO speedrun_records (
                            user_id, display_name, builder_id, builder_name, builder_icon,
                            difficulty, player_count, clear_time_sec, lives_left, first_clears, total_kills, recorded_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            uid,
                            row["display_name"],
                            str(st.get("builder_id", "soldier")),
                            str(st.get("builder_name", "")),
                            str(st.get("builder_icon", "🏰")),
                            difficulty,
                            total_players,
                            clear_time,
                            int(st.get("lives", 0)),
                            int(st.get("first_clears", 0)),
                            int(st.get("total_kills", 0)),
                            now,
                        ),
                    )

                updates[pid] = {
                    "user_id": uid,
                    "mmr_before": mmr_before,
                    "mmr_after": mmr_after,
                    "mmr_delta": actual_delta,
                    "tier_before": tier_before,
                    "tier_after": tier_after,
                    "promoted": promoted,
                    "demoted": demoted,
                    "new_75r_record": new_75r_record,
                    "clear_time_sec": round(clear_time, 2) if clear_time is not None else None,
                    "clear_time_label": format_duration_mmss(clear_time),
                }

        return updates

    # =========================================================================
    # Public Leaderboards
    # =========================================================================
    def get_rank_leaderboard(self, limit: int = 50) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                """
                SELECT * FROM users
                ORDER BY mmr DESC, wins DESC, clears_75r DESC, total_first_clears DESC, id ASC
                LIMIT ?
                """,
                (max(1, min(100, limit)),),
            ).fetchall()
        out = []
        for idx, r in enumerate(rows, start=1):
            u = self._serialize_user(r)
            u["rank"] = idx
            out.append(u)
        return out

    def get_speedrun_leaderboard(self, difficulty: str = "all", limit: int = 50) -> list[dict[str, Any]]:
        """Fastest 75R clear time per player (optionally filtered by difficulty)."""
        valid_diff = difficulty if difficulty in ("normal", "classic", "hell") else "all"
        with self._connect() as conn:
            if valid_diff == "all":
                rows = conn.execute(
                    """
                    SELECT sr.*, u.mmr AS user_mmr
                    FROM speedrun_records sr
                    JOIN users u ON u.id = sr.user_id
                    WHERE sr.id = (
                        SELECT s2.id FROM speedrun_records s2
                        WHERE s2.user_id = sr.user_id
                        ORDER BY s2.clear_time_sec ASC, s2.lives_left DESC, s2.id ASC
                        LIMIT 1
                    )
                    ORDER BY sr.clear_time_sec ASC, sr.lives_left DESC, sr.id ASC
                    LIMIT ?
                    """,
                    (max(1, min(100, limit)),),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT sr.*, u.mmr AS user_mmr
                    FROM speedrun_records sr
                    JOIN users u ON u.id = sr.user_id
                    WHERE sr.difficulty = ? AND sr.id = (
                        SELECT s2.id FROM speedrun_records s2
                        WHERE s2.user_id = sr.user_id AND s2.difficulty = sr.difficulty
                        ORDER BY s2.clear_time_sec ASC, s2.lives_left DESC, s2.id ASC
                        LIMIT 1
                    )
                    ORDER BY sr.clear_time_sec ASC, sr.lives_left DESC, sr.id ASC
                    LIMIT ?
                    """,
                    (valid_diff, max(1, min(100, limit))),
                ).fetchall()

        out = []
        for idx, r in enumerate(rows, start=1):
            t_sec = round(float(r["clear_time_sec"]), 2)
            out.append({
                "rank": idx,
                "user_id": int(r["user_id"]),
                "display_name": r["display_name"],
                "tier": tier_for_mmr(int(r["user_mmr"])),
                "builder_id": r["builder_id"],
                "builder_name": r["builder_name"],
                "builder_icon": r["builder_icon"],
                "difficulty": r["difficulty"],
                "player_count": int(r["player_count"]),
                "clear_time_sec": t_sec,
                "clear_time_label": format_duration_mmss(t_sec),
                "lives_left": int(r["lives_left"]),
                "first_clears": int(r["first_clears"]),
                "total_kills": int(r["total_kills"]),
                "recorded_at": r["recorded_at"],
            })
        return out
