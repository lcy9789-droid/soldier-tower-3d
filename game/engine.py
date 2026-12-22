"""Authoritative Real-Time Multiplayer Warcraft III Soldier TD Engine.

Core signature rule:
  All surviving players fight the same global wave simultaneously on identical tracks.
  The instant ANY player clears the current global wave first (선클리어), a short
  countdown triggers and the NEXT wave spawns for ALL players — stacking directly
  on top of remaining creeps for any slower players (웨이브 중첩)!
"""

from __future__ import annotations

import math
import random
from dataclasses import dataclass, field

from .builders import (
    BUILDERS,
    HIDDEN_BUILDERS,
    REGULAR_BUILDERS,
    BuilderDef,
    TowerBlueprint,
    get_builder,
    get_tower_blueprint,
)
from .constants import (
    DEFAULT_LIVES,
    DEFAULT_TRIGGER_DELAY,
    DIFFICULTY_MODS,
    FIRST_CLEAR_BONUS_RATE,
    GRID_COLS,
    GRID_ROWS,
    HIDDEN_BUILDER_CHANCE,
    LUMBER_UPGRADES,
    MAP_HEIGHT,
    MAP_WIDTH,
    PATH_TOTAL_LENGTH,
    PLAYER_COLORS,
    PREP_PHASE_SECONDS,
    RANDOM_BONUS_GOLD,
    SELL_REFUND_RATE,
    SIM_DT,
    STALL_FALLBACK_SECONDS,
    STARTING_GOLD,
    TILE_SIZE,
    compute_wc3_damage,
    is_buildable_tile,
    position_along_path,
)
from .waves import WAVES, WaveDef, get_wave, make_bonus_unit_stats


@dataclass
class GameConfig:
    max_waves: int = 75
    starting_lives: int = DEFAULT_LIVES
    trigger_delay: float = DEFAULT_TRIGGER_DELAY
    allow_hidden: bool = True
    prep_seconds: float = PREP_PHASE_SECONDS
    difficulty: str = "classic"      # normal, classic (원작 솔타), hell (지옥문)

    def to_dict(self) -> dict:
        return {
            "max_waves": self.max_waves,
            "starting_lives": self.starting_lives,
            "trigger_delay": self.trigger_delay,
            "allow_hidden": self.allow_hidden,
            "prep_seconds": self.prep_seconds,
            "difficulty": self.difficulty,
        }


@dataclass
class WaveSpawner:
    wave_num: int
    remaining: int
    spawn_interval: float
    timer: float = 0.0


@dataclass
class Creep:
    id: int
    wave_num: int            # 0 = Bonus Unit (황금 고블린)
    name: str
    armor_type: str
    base_armor: float
    max_hp: float
    hp: float
    base_speed: float
    bounty: int
    lumber_bounty: int
    life_cost: int
    traits: tuple[str, ...]
    color: str
    icon: str
    dist: float = 0.0
    x: float = 0.0
    y: float = 0.0

    # Debuff states
    slow_pct: float = 0.0
    slow_timer: float = 0.0
    domain_slow: float = 0.0
    stun_timer: float = 0.0
    armor_shred: float = 0.0
    armor_shred_timer: float = 0.0
    aura_armor_shred: float = 0.0
    burn_dps: float = 0.0
    burn_timer: float = 0.0
    burn_source_tower_id: int = 0
    burn_attack_type: str = "magic"

    alive: bool = True

    @property
    def is_air(self) -> bool:
        return "air" in self.traits

    @property
    def is_magic_immune(self) -> bool:
        return "magic_immune" in self.traits

    @property
    def is_boss(self) -> bool:
        return "boss" in self.traits or "final_boss" in self.traits

    @property
    def is_bonus(self) -> bool:
        return self.wave_num == 0

    @property
    def effective_armor(self) -> float:
        return max(-28.0, self.base_armor - self.armor_shred - self.aura_armor_shred)

    @property
    def effective_speed(self) -> float:
        if self.stun_timer > 0.0:
            return 0.0
        combined_slow = max(self.slow_pct, self.domain_slow) + (
            min(self.slow_pct, self.domain_slow) * 0.5
        )
        slow = min(0.45 if self.is_boss else 0.68, combined_slow)
        return self.base_speed * (1.0 - slow)


@dataclass
class Tower:
    id: int
    blueprint_id: str
    col: int
    row: int
    x: float
    y: float
    invested_gold: int = 0
    cooldown: float = 0.0
    angle: float = 0.0
    target_mode: str = "first"   # first, strong, weak, boss
    kills: int = 0
    total_damage: float = 0.0

    # Cached aura & racial synergy bonuses
    aura_dmg_bonus: float = 0.0
    aura_spd_bonus: float = 0.0
    trait_dmg_bonus: float = 0.0
    last_target_id: int = 0
    ramp_stacks: int = 0


@dataclass
class PlayerState:
    id: str
    name: str
    slot_idx: int
    color: str
    is_ai: bool = False
    ai_difficulty: str = "normal"
    ai_personality: str = "balanced"
    builder_id: str = "soldier"
    picked_random: bool = False
    ready: bool = False

    # Optional logged-in account rank badge metadata
    account_id: int | None = None
    mmr: int = 0
    tier_id: str = ""
    tier_name: str = ""
    tier_icon: str = ""
    tier_color: str = ""

    gold: int = STARTING_GOLD
    lumber: int = 0
    lives: int = DEFAULT_LIVES
    max_lives: int = DEFAULT_LIVES
    alive: bool = True
    eliminated_at: float = 0.0
    eliminated_wave: int = 0
    finished_game: bool = False
    finish_time: float = 0.0

    towers: list[Tower] = field(default_factory=list)
    creeps: list[Creep] = field(default_factory=list)
    spawners: list[WaveSpawner] = field(default_factory=list)
    cleared_waves: set[int] = field(default_factory=set)
    highest_cleared_wave: int = 0
    focus_creep_id: int | None = None

    lumber_upgrades: dict[str, int] = field(
        default_factory=lambda: {"attack": 0, "speed": 0, "range": 0, "heal": 0}
    )
    bonus_next_wave: int = 5     # Official 8-tier Bonus Units starting Wave 5, then +8 waves
    gold_fraction: float = 0.0   # Accumulates fractional kill_gold_mult bonuses on 1G-5G Soldier TD mobs

    # Score & telemetry
    total_kills: int = 0
    total_damage: float = 0.0
    first_clears: int = 0
    total_gold_earned: int = STARTING_GOLD
    leaks: int = 0

    # Per-snapshot transient visual FX queue (cleared after broadcast)
    fx_events: list[dict] = field(default_factory=list)
    towers_rev: int = 1
    _dirty_tower_ids: set[int] = field(default_factory=set)
    _last_burst_state: bool = False
    next_tower_id: int = 1
    next_creep_id: int = 1

    @property
    def builder(self) -> BuilderDef:
        return get_builder(self.builder_id)

    def get_tower(self, tower_id: int) -> Tower | None:
        for t in self.towers:
            if t.id == tower_id:
                return t
        return None

    def tower_at(self, col: int, row: int) -> Tower | None:
        for t in self.towers:
            if t.col == col and t.row == row:
                return t
        return None

    def active_wave_numbers(self) -> set[int]:
        nums = {c.wave_num for c in self.creeps if c.alive and c.wave_num > 0}
        nums.update(s.wave_num for s in self.spawners if s.remaining > 0)
        return nums

    def stacked_wave_count(self) -> int:
        return len(self.active_wave_numbers())

    def global_range_mult(self) -> float:
        return 1.0 + self.lumber_upgrades.get("range", 0) * 0.05

    def sell_refund_rate(self) -> float:
        tr = self.builder.trait.sell_refund_rate
        return tr if tr > 0.0 else SELL_REFUND_RATE

    def is_full_burst_active(self, game_time: float = 0.0) -> bool:
        tr = self.builder.trait
        if tr.burst_cycle_sec <= 0.0 or tr.burst_dur_sec <= 0.0 or game_time <= 0.0:
            return False
        # Burst starts on the last burst_dur_sec of every cycle (or first 4s after 4s warmup: phase >= cycle - dur)
        phase = game_time % tr.burst_cycle_sec
        return phase >= (tr.burst_cycle_sec - tr.burst_dur_sec)

    def global_dmg_mult(self, current_wave: int = 0, game_time: float = 0.0) -> float:
        tr = self.builder.trait
        wave_bonus = tr.wave_dmg_scaling * max(0, current_wave) if tr.wave_dmg_scaling > 0 else 0.0
        burst_bonus = tr.burst_dmg_bonus if self.is_full_burst_active(game_time) else 0.0
        atk_step = LUMBER_UPGRADES["attack"]["bonus_per_level"]
        return 1.0 + self.lumber_upgrades["attack"] * atk_step + wave_bonus + burst_bonus

    def global_spd_mult(self, game_time: float = 0.0) -> float:
        tr = self.builder.trait
        rage = tr.rage_spd_bonus if (tr.rage_spd_bonus > 0 and self.lives < self.max_lives) else 0.0
        burst_spd = tr.burst_spd_bonus if self.is_full_burst_active(game_time) else 0.0
        spd_step = LUMBER_UPGRADES["speed"]["bonus_per_level"]
        return 1.0 + self.lumber_upgrades["speed"] * spd_step + rage + burst_spd


class SoldierTDEngine:
    """Authoritative multi-player Soldier Tower simulation."""

    def __init__(self, config: GameConfig | None = None, seed: int | None = None):
        self.config = config or GameConfig()
        self.rng = random.Random(seed)
        self.players: dict[str, PlayerState] = {}
        self.player_order: list[str] = []

        self.status: str = "lobby"   # lobby, playing, finished
        self.game_time: float = 0.0
        self.speed: float = 1.0      # 1.0, 2.0, 3.0, 4.0
        self.paused: bool = False

        self.global_wave: int = 0
        self.prep_timer: float = 0.0
        self.wave_triggered_next: bool = False
        self.first_clear_player_id: str | None = None
        self.first_clear_player_name: str = ""
        self.next_wave_countdown: float = 0.0
        self.wave_elapsed: float = 0.0

        self.winner_id: str | None = None
        self.win_reason: str = ""
        self.global_events: list[dict] = []  # Announcements/alerts flushed every broadcast
        self._event_seq: int = 0
        self._ai_controllers: dict[str, object] = {}

    # =========================================================================
    # Player & Lobby Management
    # =========================================================================
    def add_player(
        self,
        player_id: str,
        name: str,
        is_ai: bool = False,
        ai_difficulty: str = "normal",
        ai_personality: str = "balanced",
        builder_id: str = "soldier",
    ) -> PlayerState:
        slot = len(self.player_order)
        color = PLAYER_COLORS[slot % len(PLAYER_COLORS)]
        p = PlayerState(
            id=player_id,
            name=name[:18],
            slot_idx=slot,
            color=color,
            is_ai=is_ai,
            ai_difficulty=ai_difficulty,
            ai_personality=ai_personality,
            builder_id=builder_id,
            lives=self.config.starting_lives,
            max_lives=self.config.starting_lives,
            ready=is_ai,
        )
        self.players[player_id] = p
        self.player_order.append(player_id)
        return p

    def remove_player(self, player_id: str) -> None:
        if player_id in self.players:
            del self.players[player_id]
        if player_id in self.player_order:
            self.player_order.remove(player_id)
        self._ai_controllers.pop(player_id, None)
        # Re-index slot colors in lobby
        if self.status == "lobby":
            for i, pid in enumerate(self.player_order):
                self.players[pid].slot_idx = i
                self.players[pid].color = PLAYER_COLORS[i % len(PLAYER_COLORS)]

    def select_builder(self, player_id: str, builder_id: str) -> dict:
        p = self.players.get(player_id)
        if not p or self.status != "lobby":
            return {"ok": False, "error": "로비에서만 건설자를 변경할 수 있습니다."}
        if builder_id == "random":
            p.picked_random = True
            p.builder_id = "random"
            return {"ok": True, "builder_id": "random"}
        b = get_builder(builder_id)
        if b.hidden:
            return {"ok": False, "error": "히든 건설자는 -R 랜덤으로만 등장합니다."}
        p.picked_random = False
        p.builder_id = b.id
        return {"ok": True, "builder_id": b.id}

    def start_match(self) -> dict:
        if self.status != "lobby":
            return {"ok": False, "error": "이미 게임이 진행 중입니다."}
        if len(self.players) < 1:
            return {"ok": False, "error": "최소 1명의 플레이어가 필요합니다."}

        # Import AI lazily to avoid circular import
        from .ai import SoldierTDAI

        self.status = "playing"
        self.game_time = 0.0
        self.global_wave = 0
        self.prep_timer = self.config.prep_seconds
        self.wave_triggered_next = False
        self.first_clear_player_id = None
        self.first_clear_player_name = ""
        self.next_wave_countdown = 0.0
        self.wave_elapsed = 0.0
        self.winner_id = None
        self.win_reason = ""
        self.global_events.clear()
        self._ai_controllers.clear()

        for pid in self.player_order:
            p = self.players[pid]
            p.lives = self.config.starting_lives
            p.max_lives = self.config.starting_lives
            p.alive = True
            p.eliminated_at = 0.0
            p.eliminated_wave = 0
            p.finished_game = False
            p.finish_time = 0.0
            p.towers.clear()
            p.creeps.clear()
            p.spawners.clear()
            p.cleared_waves.clear()
            p.highest_cleared_wave = 0
            p.focus_creep_id = None
            p.lumber = 0
            p.lumber_upgrades = {"attack": 0, "speed": 0, "range": 0, "heal": 0}
            p.bonus_next_wave = 5
            p.gold_fraction = 0.0
            p.total_kills = 0
            p.total_damage = 0.0
            p.first_clears = 0
            p.leaks = 0
            p.fx_events.clear()
            p.next_tower_id = 1
            p.next_creep_id = 1

            # Resolve -R random builders (with hidden chance + bonus gold!)
            if p.picked_random or p.builder_id == "random":
                p.picked_random = True
                roll_hidden = self.config.allow_hidden and (self.rng.random() < HIDDEN_BUILDER_CHANCE)
                chosen = self.rng.choice(HIDDEN_BUILDERS if roll_hidden else REGULAR_BUILDERS)
                p.builder_id = chosen.id
                p.gold = STARTING_GOLD + RANDOM_BONUS_GOLD
                p.total_gold_earned = p.gold
                if roll_hidden:
                    self._push_global_event(
                        "hidden_roll",
                        f"✨ {p.name} 님이 -R 랜덤으로 히든 건설자 [{chosen.name}] 획득! (+{RANDOM_BONUS_GOLD}G)",
                        player_id=p.id,
                    )
            else:
                p.gold = STARTING_GOLD
                p.total_gold_earned = p.gold

            if p.is_ai:
                self._ai_controllers[pid] = SoldierTDAI(
                    player_id=pid,
                    difficulty=p.ai_difficulty,
                    personality=p.ai_personality,
                    rng=random.Random(self.rng.randint(1, 999999)),
                )

        diff_label = DIFFICULTY_MODS.get(self.config.difficulty, DIFFICULTY_MODS["classic"])["label"]
        self._push_global_event(
            "match_start",
            f"⚔️ 솔저타워 대전 시작! ({len(self.players)}인 · {self.config.max_waves}R · {diff_label}) — {int(self.prep_timer)}초 후 Wave 1 출발!",
        )
        return {"ok": True}

    def _push_global_event(self, kind: str, message: str, **extra) -> None:
        self._event_seq += 1
        ev = {"seq": self._event_seq, "kind": kind, "message": message, "t": round(self.game_time, 2)}
        ev.update(extra)
        self.global_events.append(ev)

    # =========================================================================
    # Player Actions (Build, Sell, Focus Fire, Lumber Shop, Bonus)
    # =========================================================================
    def build_tower(self, player_id: str, tower_bp_id: str, col: int, row: int) -> dict:
        if self.status != "playing":
            return {"ok": False, "error": "게임 진행 중이 아닙니다."}
        p = self.players.get(player_id)
        if not p or not p.alive:
            return {"ok": False, "error": "탈락한 플레이어입니다."}
        if not is_buildable_tile(col, row):
            return {"ok": False, "error": "건설할 수 없는 타일입니다."}
        if p.tower_at(col, row) is not None:
            return {"ok": False, "error": "이미 타워가 배치된 자리입니다."}

        bp = get_tower_blueprint(p.builder, tower_bp_id)
        if bp is None:
            return {"ok": False, "error": "건설할 수 없는 타워입니다."}
        build_cost = bp.effective_build_cost(p.builder.trait)
        if p.gold < build_cost:
            return {"ok": False, "error": f"골드가 부족합니다 ({build_cost}G 필요)."}
        if p.lumber < bp.lumber_cost:
            return {"ok": False, "error": f"나무가 부족합니다 ({bp.lumber_cost} 나무 필요)."}

        p.gold -= build_cost
        p.lumber -= bp.lumber_cost
        cx = col * TILE_SIZE + TILE_SIZE * 0.5
        cy = row * TILE_SIZE + TILE_SIZE * 0.5
        tower = Tower(
            id=p.next_tower_id,
            blueprint_id=bp.id,
            col=col,
            row=row,
            x=cx,
            y=cy,
            invested_gold=build_cost,
        )
        p.next_tower_id += 1
        p.towers.append(tower)
        self._recompute_auras(p)
        p.towers_rev += 1

        if bp.is_ultimate:
            self._push_global_event(
                "ultimate_built",
                f"👑 {p.name} 님이 궁극 타워 [{bp.name}] 건설!",
                player_id=p.id,
            )
        return {"ok": True, "tower_id": tower.id}

    def sell_tower(self, player_id: str, tower_id: int) -> dict:
        if self.status != "playing":
            return {"ok": False, "error": "게임 진행 중이 아닙니다."}
        p = self.players.get(player_id)
        if not p or not p.alive:
            return {"ok": False, "error": "탈락한 플레이어입니다."}
        tower = p.get_tower(tower_id)
        if not tower:
            return {"ok": False, "error": "타워를 찾을 수 없습니다."}
        refund = int(round(tower.invested_gold * p.sell_refund_rate()))
        p.gold += refund
        p.towers.remove(tower)
        self._recompute_auras(p)
        p.towers_rev += 1
        p.fx_events.append({
            "kind": "text",
            "x": round(tower.x),
            "y": round(tower.y - 10),
            "text": f"+{refund}G",
            "color": "#facc15",
        })
        return {"ok": True, "refund": refund}

    def set_tower_target_mode(self, player_id: str, tower_id: int, mode: str) -> dict:
        if mode not in ("first", "strong", "weak", "boss"):
            return {"ok": False, "error": "잘못된 타겟 모드입니다."}
        p = self.players.get(player_id)
        if not p or not p.alive:
            return {"ok": False, "error": "권한이 없습니다."}
        tower = p.get_tower(tower_id)
        if not tower:
            return {"ok": False, "error": "타워가 없습니다."}
        tower.target_mode = mode
        p.towers_rev += 1
        return {"ok": True}

    def set_focus_creep(self, player_id: str, creep_id: int | None) -> dict:
        p = self.players.get(player_id)
        if not p or not p.alive:
            return {"ok": False, "error": "권한이 없습니다."}
        if creep_id is None:
            p.focus_creep_id = None
            return {"ok": True}
        for c in p.creeps:
            if c.id == creep_id and c.alive:
                p.focus_creep_id = creep_id
                return {"ok": True, "creep_id": creep_id}
        p.focus_creep_id = None
        return {"ok": False, "error": "대상이 존재하지 않습니다."}

    def buy_lumber_upgrade(self, player_id: str, key: str) -> dict:
        if self.status != "playing":
            return {"ok": False, "error": "게임 중이 아닙니다."}
        p = self.players.get(player_id)
        if not p or not p.alive:
            return {"ok": False, "error": "탈락 상태입니다."}
        spec = LUMBER_UPGRADES.get(key)
        if not spec:
            return {"ok": False, "error": "알 수 없는 업그레이드입니다."}
        lvl = p.lumber_upgrades.get(key, 0)
        if lvl >= spec["max_level"]:
            return {"ok": False, "error": "이미 최대 레벨입니다."}
        cost = spec["cost"]
        if p.lumber < cost:
            return {"ok": False, "error": f"나무가 부족합니다 ({cost} 필요)."}

        p.lumber -= cost
        p.lumber_upgrades[key] = lvl + 1
        if key == "heal":
            p.lives = min(p.max_lives, p.lives + spec["bonus_per_level"])
        else:
            p.towers_rev += 1
        return {"ok": True, "level": lvl + 1}

    def summon_bonus_unit(self, player_id: str) -> dict:
        if self.status != "playing":
            return {"ok": False, "error": "게임 중이 아닙니다."}
        p = self.players.get(player_id)
        if not p or not p.alive:
            return {"ok": False, "error": "탈락 상태입니다."}
        if self.global_wave < p.bonus_next_wave:
            return {"ok": False, "error": f"Wave {p.bonus_next_wave}부터 보너스 유닛 소환 가능합니다."}
        if any(c.alive and c.is_bonus for c in p.creeps):
            return {"ok": False, "error": "이미 보너스 유닛이 이동 중입니다."}

        stats = make_bonus_unit_stats(self.global_wave)
        x0, y0 = position_along_path(0.0)
        creep = Creep(
            id=p.next_creep_id,
            wave_num=0,
            name=stats["name"],
            armor_type=stats["armor_type"],
            base_armor=stats["armor"],
            max_hp=float(stats["hp"]),
            hp=float(stats["hp"]),
            base_speed=stats["speed"],
            bounty=stats["bounty"],
            lumber_bounty=stats["lumber_bounty"],
            life_cost=0,
            traits=(),
            color=stats["color"],
            icon=stats["icon"],
            dist=0.0,
            x=x0,
            y=y0,
        )
        p.next_creep_id += 1
        p.creeps.append(creep)
        p.bonus_next_wave = self.global_wave + 8
        p.fx_events.append({
            "kind": "text",
            "x": round(x0 + 20),
            "y": round(y0 - 10),
            "text": "💰 황금 고블린 등장!",
            "color": "#facc15",
        })
        return {"ok": True, "creep_id": creep.id}

    def set_speed(self, speed: float) -> None:
        if speed in (1.0, 1.5, 2.0, 3.0, 4.0):
            self.speed = speed

    def skip_prep(self) -> None:
        if self.status == "playing" and self.global_wave == 0 and self.prep_timer > 1.0:
            self.prep_timer = 0.5

    # =========================================================================
    # Aura & Racial Synergy Computation
    # =========================================================================
    def _recompute_auras(self, p: PlayerState) -> None:
        tr = p.builder.trait
        # Reset aura & positional racial bonuses
        for t in p.towers:
            t.aura_dmg_bonus = 0.0
            t.aura_spd_bonus = 0.0
            t.trait_dmg_bonus = 0.0

        # Unique tower set resonance (e.g., Hidden Avengers +10% per distinct faction hero!)
        unique_bonus = 0.0
        if tr.unique_tower_dmg_bonus > 0.0:
            distinct_bps = {
                t.blueprint_id
                for t in p.towers
                if (bp0 := p.builder.get_tower(t.blueprint_id)) is not None and not bp0.is_shared
            }
            unique_bonus = len(distinct_bps) * tr.unique_tower_dmg_bonus

        # Collect aura providers
        providers: list[tuple[Tower, float, float, float]] = []
        for t in p.towers:
            bp = p.builder.get_tower(t.blueprint_id)
            if not bp:
                continue
            st = bp.effective_stats(tr)
            ab = st["ability"]
            if ab.aura_range > 0 and (ab.aura_dmg_pct > 0 or ab.aura_spd_pct > 0):
                providers.append((t, ab.aura_range, ab.aura_dmg_pct, ab.aura_spd_pct))

        for target in p.towers:
            best_dmg = 0.0
            best_spd = 0.0
            for src, rng, dmg_pct, spd_pct in providers:
                dx = target.x - src.x
                dy = target.y - src.y
                if dx * dx + dy * dy <= rng * rng:
                    if dmg_pct > best_dmg:
                        best_dmg = dmg_pct
                    if spd_pct > best_spd:
                        best_spd = spd_pct
            target.aura_dmg_bonus = best_dmg
            target.aura_spd_bonus = best_spd

            # Adjacency bunker synergy (Terran +7% per adjacent tower, max 4 = +28%!)
            adj_bonus = 0.0
            if tr.adjacent_dmg_per_tower > 0.0:
                adj_cnt = sum(
                    1
                    for other in p.towers
                    if other.id != target.id
                    and abs(other.col - target.col) <= 1
                    and abs(other.row - target.row) <= 1
                )
                adj_bonus = min(4, adj_cnt) * tr.adjacent_dmg_per_tower

            target.trait_dmg_bonus = unique_bonus + adj_bonus

    # =========================================================================
    # Authoritative Simulation Tick (20Hz * speed)
    # =========================================================================
    def step(self, dt: float = SIM_DT) -> None:
        if self.status != "playing" or self.paused:
            return

        self.game_time += dt

        # Run AI decisions periodically (~4 times per simulated second)
        for pid, ai in list(self._ai_controllers.items()):
            p = self.players.get(pid)
            if p and p.alive:
                ai.update(self, p, dt)

        # Prep phase before Wave 1
        if self.global_wave == 0:
            self.prep_timer -= dt
            if self.prep_timer <= 0.0:
                self._launch_next_wave()
            return

        self.wave_elapsed += dt

        # Check wave advance countdown (triggered by First Clear OR stall failsafe!)
        if self.global_wave < self.config.max_waves:
            if self.wave_triggered_next:
                self.next_wave_countdown -= dt
                if self.next_wave_countdown <= 0.0:
                    self._launch_next_wave()
            elif self.wave_elapsed >= STALL_FALLBACK_SECONDS:
                self._push_global_event(
                    "stall_advance",
                    f"⏰ 제한시간 경과! 전 플레이어 Wave {self.global_wave + 1} 강제 진입!",
                )
                self._launch_next_wave()

        # Simulate each surviving player's lane independently
        for pid in self.player_order:
            p = self.players[pid]
            if not p.alive:
                continue
            self._step_player_lane(p, dt)

        # Check overall victory / defeat conditions
        self._check_match_end()

    def _launch_next_wave(self) -> None:
        self.global_wave += 1
        self.wave_triggered_next = False
        self.first_clear_player_id = None
        self.first_clear_player_name = ""
        self.next_wave_countdown = 0.0
        self.wave_elapsed = 0.0

        wdef = get_wave(self.global_wave)
        stacked_players = 0

        for pid in self.player_order:
            p = self.players[pid]
            if not p.alive:
                continue
            # Check if this player STILL had unfinished waves!
            had_active = len(p.active_wave_numbers()) > 0
            if had_active:
                stacked_players += 1
            if p.builder.trait.wave_dmg_scaling > 0:
                p.towers_rev += 1
            p.spawners.append(
                WaveSpawner(
                    wave_num=self.global_wave,
                    remaining=wdef.count,
                    spawn_interval=wdef.spawn_interval,
                    timer=0.05,
                )
            )

        trait_labels = []
        if wdef.is_boss:
            trait_labels.append("보스")
        if wdef.is_air:
            trait_labels.append("공중")
        if wdef.is_magic_immune:
            trait_labels.append("마법면역")
        if "fast" in wdef.traits:
            trait_labels.append("신속")
        if "swarm" in wdef.traits:
            trait_labels.append("물량")
        if "regen" in wdef.traits:
            trait_labels.append("재생")
        if "evasion" in wdef.traits:
            trait_labels.append("회피")
        tag_str = f" [{'·'.join(trait_labels)}]" if trait_labels else ""
        stack_note = f" (⚠️ {stacked_players}명 웨이브 중첩!)" if stacked_players > 0 else ""

        self._push_global_event(
            "boss_wave" if wdef.is_boss else "wave_start",
            f"{wdef.icon} Wave {self.global_wave}/{self.config.max_waves}: {wdef.name}{tag_str}{stack_note}",
            wave=self.global_wave,
            is_boss=wdef.is_boss,
        )

    def _step_player_lane(self, p: PlayerState, dt: float) -> None:
        # 1. Process all active wave spawners (supports stacked/overlapping waves!)
        finished_spawners: list[WaveSpawner] = []
        for sp in p.spawners:
            sp.timer -= dt
            while sp.timer <= 0.0 and sp.remaining > 0:
                self._spawn_creep(p, get_wave(sp.wave_num))
                sp.remaining -= 1
                sp.timer += sp.spawn_interval
            if sp.remaining <= 0:
                finished_spawners.append(sp)
        for sp in finished_spawners:
            p.spawners.remove(sp)

        tr = p.builder.trait
        burst_now = p.is_full_burst_active(self.game_time)
        if burst_now != p._last_burst_state:
            p._last_burst_state = burst_now
            p.towers_rev += 1

        # 2. Compute passive armor-shred auras on creeps (from shared Common Armor-Shred Aura towers)
        shred_auras: list[tuple[float, float, float, float]] = []
        for t in p.towers:
            bp = p.builder.get_tower(t.blueprint_id)
            if not bp:
                continue
            ab = bp.effective_stats(tr)["ability"]
            if ab.aura_armor_shred > 0 and ab.aura_range > 0:
                shred_auras.append((t.x, t.y, ab.aura_range * ab.aura_range, ab.aura_armor_shred))

        # 3. Update creeps (debuffs, burn DoT, regen, movement, leaks)
        for c in p.creeps:
            if not c.alive:
                continue

            c.domain_slow = 0.0

            # Passive Armor Reduction Aura (takes strongest active aura in range)
            aura_shred = 0.0
            for ax, ay, r2, val in shred_auras:
                dx = c.x - ax
                dy = c.y - ay
                if dx * dx + dy * dy <= r2 and val > aura_shred:
                    aura_shred = val
            c.aura_armor_shred = aura_shred

            # Debuff timers
            if c.slow_timer > 0.0:
                c.slow_timer -= dt
                if c.slow_timer <= 0.0:
                    c.slow_pct = 0.0
                    c.slow_timer = 0.0
            if c.stun_timer > 0.0:
                c.stun_timer = max(0.0, c.stun_timer - dt)
            if c.armor_shred_timer > 0.0:
                c.armor_shred_timer -= dt
                if c.armor_shred_timer <= 0.0:
                    c.armor_shred = 0.0
                    c.armor_shred_timer = 0.0

            # Burn / Poison DoT (boosted by racial dot_mult!)
            if c.burn_timer > 0.0:
                c.burn_timer -= dt
                dot_dmg = compute_wc3_damage(
                    c.burn_dps * tr.dot_mult * dt,
                    c.burn_attack_type,
                    c.armor_type,
                    c.effective_armor,
                    c.is_magic_immune,
                    magic_pierce=tr.magic_pierce,
                )
                if dot_dmg > 0.0:
                    c.hp -= dot_dmg
                    p.total_damage += dot_dmg
                    src_t = p.get_tower(c.burn_source_tower_id)
                    if src_t:
                        src_t.total_damage += dot_dmg
                        p._dirty_tower_ids.add(src_t.id)
                    if c.hp <= 0.0:
                        self._kill_creep(p, c, src_t)
                        continue
                if c.burn_timer <= 0.0:
                    c.burn_dps = 0.0
                    c.burn_timer = 0.0

            # Creep HP regeneration trait
            if "regen" in c.traits and c.hp < c.max_hp:
                rate = 0.011 if c.is_boss else 0.018
                c.hp = min(c.max_hp, c.hp + c.max_hp * rate * dt)

            # Move along fixed track
            spd = c.effective_speed
            if spd > 0.0:
                c.dist += spd * dt
                if c.dist >= PATH_TOTAL_LENGTH:
                    self._leak_creep(p, c)
                    continue
                c.x, c.y = position_along_path(c.dist)

        # 4. Update towers & firing
        g_dmg = p.global_dmg_mult(self.global_wave, self.game_time)
        g_spd = p.global_spd_mult(self.game_time)

        for t in p.towers:
            bp = p.builder.get_tower(t.blueprint_id)
            if not bp:
                continue
            if t.cooldown > 0.0:
                t.cooldown -= dt
            if t.cooldown > 0.0:
                continue

            st = bp.effective_stats(tr)
            ab = st["ability"]
            eff_range = st["range"] * p.global_range_mult()
            prefer_unslowed = bp.is_shared and ab.slow_pct > 0.0
            targets = self._acquire_targets(
                p, t, eff_range, st["can_hit_air"], st["attack_type"], ab.multishot, prefer_unslowed=prefer_unslowed
            )
            if not targets:
                continue

            eff_spd = st["attack_speed"] * (1.0 + t.aura_spd_bonus) * g_spd
            t.cooldown = 1.0 / max(0.15, eff_spd)

            # Soul stack kill scaling (Shadow Monarch: +2.2% per 10 kills, max +66%!)
            soul_bonus = (
                min(0.66, (t.kills // 10) * tr.soul_stack_per_10kills)
                if tr.soul_stack_per_10kills > 0 and not bp.is_shared
                else 0.0
            )
            raw_dmg = st["damage"] * (1.0 + t.aura_dmg_bonus + t.trait_dmg_bonus + soul_bonus) * g_dmg

            primary = targets[0]
            t.angle = math.atan2(primary.y - t.y, primary.x - t.x)

            # Consecutive target ramp (LoL Lethal Tempo: +6% per consecutive hit up to +42%!)
            if tr.ramp_per_hit > 0.0:
                if primary.id == t.last_target_id:
                    t.ramp_stacks += 1
                else:
                    t.last_target_id = primary.id
                    t.ramp_stacks = 0
                ramp_mult = 1.0 + min(tr.ramp_max, t.ramp_stacks * tr.ramp_per_hit)
                raw_dmg *= ramp_mult

            p._dirty_tower_ids.add(t.id)
            for tgt in targets:
                self._fire_at_target(p, t, bp, st, ab, tgt, raw_dmg)

        # 5. Cleanup dead creeps & update focus target
        p.creeps = [c for c in p.creeps if c.alive]
        if p.focus_creep_id is not None and not any(c.id == p.focus_creep_id for c in p.creeps):
            p.focus_creep_id = None

        # 6. Check newly cleared waves for this player!
        self._check_player_wave_clears(p)

    def _spawn_creep(self, p: PlayerState, wdef: WaveDef) -> None:
        dmod = DIFFICULTY_MODS.get(self.config.difficulty, DIFFICULTY_MODS["classic"])
        x0, y0 = position_along_path(0.0)
        hp = max(35.0, float(round(wdef.hp * dmod["hp_mult"])))
        armor = round(max(0.0, wdef.armor * dmod["armor_mult"] + dmod["armor_add"]), 1)
        speed = round(wdef.speed * dmod["speed_mult"], 1)
        c = Creep(
            id=p.next_creep_id,
            wave_num=wdef.wave,
            name=wdef.name,
            armor_type=wdef.armor_type,
            base_armor=armor,
            max_hp=hp,
            hp=hp,
            base_speed=speed,
            bounty=wdef.bounty,
            lumber_bounty=0,
            life_cost=wdef.life_cost,
            traits=wdef.traits,
            color=wdef.color,
            icon=wdef.icon,
            dist=0.0,
            x=x0,
            y=y0,
        )
        p.next_creep_id += 1
        p.creeps.append(c)

    def _acquire_targets(
        self,
        p: PlayerState,
        t: Tower,
        rng: float,
        can_hit_air: bool,
        attack_type: str,
        count: int,
        prefer_unslowed: bool = False,
    ) -> list[Creep]:
        r2 = rng * rng
        candidates: list[Creep] = []
        focus_target: Creep | None = None

        for c in p.creeps:
            if not c.alive:
                continue
            if c.is_air and not can_hit_air:
                continue
            # Smart WC3 behavior: pure magic towers skip magic immune units UNLESS racial magic_pierce!
            if attack_type == "magic" and c.is_magic_immune and p.builder.trait.magic_pierce <= 0.0:
                continue
            dx = c.x - t.x
            dy = c.y - t.y
            if dx * dx + dy * dy <= r2:
                if p.focus_creep_id is not None and c.id == p.focus_creep_id:
                    focus_target = c
                candidates.append(c)

        if not candidates:
            return []

        if prefer_unslowed:
            # Spread Slow debuff cleanly across pack rather than hitting one slowed creep repeatedly
            candidates.sort(key=lambda c: (1 if c.slow_timer <= 0.35 else 0, c.dist), reverse=True)
        elif t.target_mode == "strong":
            candidates.sort(key=lambda c: (c.hp, c.dist), reverse=True)
        elif t.target_mode == "weak":
            candidates.sort(key=lambda c: (c.hp, -c.dist))
        elif t.target_mode == "boss":
            candidates.sort(key=lambda c: (1 if (c.is_boss or c.is_bonus) else 0, c.dist), reverse=True)
        else:  # "first" (classic TD furthest along path)
            candidates.sort(key=lambda c: c.dist, reverse=True)

        if focus_target is not None:
            candidates.remove(focus_target)
            candidates.insert(0, focus_target)

        return candidates[: max(1, count)]

    def _fire_at_target(
        self,
        p: PlayerState,
        t: Tower,
        bp: TowerBlueprint,
        st: dict,
        ab,
        target: Creep,
        raw_dmg: float,
    ) -> None:
        # Crit roll (boosted during Full Burst!)
        tr = p.builder.trait
        burst_on = p.is_full_burst_active(self.game_time)
        eff_crit_chance = min(0.85, ab.crit_chance + (tr.burst_crit_add if burst_on else 0.0))
        eff_crit_mult = ab.crit_mult if ab.crit_chance > 0.0 else 2.0
        is_crit = eff_crit_chance > 0.0 and self.rng.random() < eff_crit_chance
        hit_raw = raw_dmg * eff_crit_mult if is_crit else raw_dmg

        # Emit projectile FX (include target_id so 3D client triggers crisp white hit-flash!)
        if len(p.fx_events) < 42:
            p.fx_events.append({
                "kind": "proj",
                "tid": t.id,
                "cid": target.id,
                "x1": round(t.x),
                "y1": round(t.y),
                "x2": round(target.x),
                "y2": round(target.y),
                "style": bp.projectile_style,
                "color": bp.color,
                "splash": round(ab.splash_radius) if ab.splash_radius > 0 else 0,
                "crit": is_crit,
            })

        # Apply direct hit + optional splash / chain lightning
        attack_type = st["attack_type"]
        if ab.splash_radius > 0.0:
            self._apply_splash_damage(p, t, ab, target, hit_raw, attack_type, is_crit)
        else:
            self._apply_single_hit(p, t, ab, target, hit_raw, attack_type, is_crit, allow_evasion=True)

        if ab.chain_count > 0:
            self._apply_chain_bounce(p, t, bp, ab, target, hit_raw, attack_type)

    def _apply_single_hit(
        self,
        p: PlayerState,
        t: Tower,
        ab,
        c: Creep,
        raw_dmg: float,
        attack_type: str,
        is_crit: bool,
        allow_evasion: bool = True,
        apply_effects: bool = True,
    ) -> None:
        if not c.alive:
            return

        tr = p.builder.trait
        # Evasion check (non-Chaos, direct non-splash attacks; ignored by Warden True Strike!)
        if allow_evasion and "evasion" in c.traits and attack_type != "chaos" and not tr.ignore_evasion:
            if self.rng.random() < 0.18:
                if len(p.fx_events) < 48:
                    p.fx_events.append({
                        "kind": "text",
                        "x": round(c.x),
                        "y": round(c.y - 12),
                        "text": "회피",
                        "color": "#94a3b8",
                    })
                return

        # Apply armor shred on hit
        if apply_effects and ab.armor_shred > 0.0:
            if ab.armor_shred >= c.armor_shred:
                c.armor_shred = ab.armor_shred
                c.armor_shred_timer = max(c.armor_shred_timer, ab.armor_shred_dur)
            else:
                c.armor_shred_timer = max(c.armor_shred_timer, ab.armor_shred_dur * 0.6)

        # Racial situational multipliers!
        situational = 1.0
        if tr.boss_dmg_bonus > 0.0 and c.is_boss:
            situational += tr.boss_dmg_bonus
        if tr.vs_slowed_bonus > 0.0 and (c.slow_timer > 0.0 or c.domain_slow > 0.0):
            situational += tr.vs_slowed_bonus
        if tr.vs_stunned_bonus > 0.0 and c.stun_timer > 0.0:
            situational += tr.vs_stunned_bonus
        if tr.execute_threshold > 0.0 and (c.hp / max(1.0, c.max_hp)) <= tr.execute_threshold:
            situational += (tr.execute_bonus * 0.47 if c.is_boss else tr.execute_bonus)
        if tr.sniper_dist_bonus > 0.0:
            st_rng = p.builder.get_tower(t.blueprint_id).effective_stats(tr)["range"]
            dist_ratio = min(1.0, math.hypot(c.x - t.x, c.y - t.y) / max(1.0, st_rng))
            situational += tr.sniper_dist_bonus * dist_ratio

        dmg = compute_wc3_damage(
            raw_dmg * situational,
            attack_type,
            c.armor_type,
            c.effective_armor,
            c.is_magic_immune,
            magic_pierce=tr.magic_pierce,
        )

        # %HP bonus damage (capped on bosses so bosses remain epic)
        if apply_effects and ab.hp_pct_dmg > 0.0 and dmg > 0.0:
            pct = min(0.012, ab.hp_pct_dmg * 0.5) if c.is_boss else ab.hp_pct_dmg
            bonus_hp_dmg = c.hp * pct
            # Also slightly reduced by armor
            dmg += compute_wc3_damage(bonus_hp_dmg, "chaos", c.armor_type, max(0.0, c.effective_armor * 0.5), False)

        if dmg <= 0.0:
            if c.is_magic_immune and attack_type == "magic" and len(p.fx_events) < 48:
                p.fx_events.append({
                    "kind": "text",
                    "x": round(c.x),
                    "y": round(c.y - 12),
                    "text": "면역",
                    "color": "#c084fc",
                })
            return

        c.hp -= dmg
        t.total_damage += dmg
        p.total_damage += dmg

        # Slow / Stun / Burn effects
        if apply_effects and c.hp > 0.0:
            if ab.slow_pct > 0.0:
                if ab.slow_pct >= c.slow_pct:
                    c.slow_pct = ab.slow_pct
                    c.slow_timer = max(c.slow_timer, ab.slow_dur)
                else:
                    c.slow_timer = max(c.slow_timer, ab.slow_dur * 0.5)

            if ab.stun_chance > 0.0 and self.rng.random() < ab.stun_chance:
                dur = ab.stun_dur * (0.45 if c.is_boss else 1.0)
                c.stun_timer = max(c.stun_timer, dur)

            # Black Flash Crit Stun (Hidden JJK!)
            if is_crit and tr.crit_black_flash_stun > 0.0:
                bf_dur = tr.crit_black_flash_stun * (0.45 if c.is_boss else 1.0)
                c.stun_timer = max(c.stun_timer, bf_dur)

            if ab.burn_dps_ratio > 0.0:
                new_dps = raw_dmg * ab.burn_dps_ratio
                if new_dps >= c.burn_dps:
                    c.burn_dps = new_dps
                    c.burn_timer = max(c.burn_timer, ab.burn_dur)
                    c.burn_source_tower_id = t.id
                    c.burn_attack_type = "chaos" if attack_type == "chaos" else ("normal" if attack_type in ("normal", "piercing", "siege") else "magic")

        if is_crit and len(p.fx_events) < 48:
            p.fx_events.append({
                "kind": "crit",
                "x": round(c.x),
                "y": round(c.y - 14),
                "text": f"흑섬 {int(dmg)}!" if tr.crit_black_flash_stun > 0 else f"{int(dmg)}!",
                "color": "#ef4444" if tr.crit_black_flash_stun > 0 else "#facc15",
            })

        if c.hp <= 0.0:
            self._kill_creep(p, c, t)

    def _apply_splash_damage(
        self,
        p: PlayerState,
        t: Tower,
        ab,
        primary: Creep,
        raw_dmg: float,
        attack_type: str,
        is_crit: bool,
    ) -> None:
        r = ab.splash_radius
        r2 = r * r
        inner_r2 = (r * 0.52) ** 2
        px, py = primary.x, primary.y

        # Primary always takes 100%
        self._apply_single_hit(p, t, ab, primary, raw_dmg, attack_type, is_crit, allow_evasion=False)

        bp = p.builder.get_tower(t.blueprint_id)
        can_air = bp.can_hit_air if bp else True
        for other in p.creeps:
            if not other.alive or other.id == primary.id:
                continue
            if other.is_air and not can_air:
                continue
            dx = other.x - px
            dy = other.y - py
            d2 = dx * dx + dy * dy
            if d2 <= r2:
                mult = 1.0 if d2 <= inner_r2 else 0.58
                self._apply_single_hit(
                    p, t, ab, other, raw_dmg * mult, attack_type, False, allow_evasion=False, apply_effects=True
                )

    def _apply_chain_bounce(
        self,
        p: PlayerState,
        t: Tower,
        bp: TowerBlueprint,
        ab,
        first_target: Creep,
        raw_dmg: float,
        attack_type: str,
    ) -> None:
        visited = {first_target.id}
        curr = first_target
        dmg = raw_dmg
        bounce_r2 = 145.0 * 145.0
        pts = [[round(curr.x), round(curr.y)]]

        for _ in range(ab.chain_count):
            dmg *= ab.chain_decay
            best: Creep | None = None
            best_d2 = bounce_r2
            for cand in p.creeps:
                if not cand.alive or cand.id in visited:
                    continue
                if cand.is_air and not bp.can_hit_air:
                    continue
                if attack_type == "magic" and cand.is_magic_immune:
                    continue
                dx = cand.x - curr.x
                dy = cand.y - curr.y
                d2 = dx * dx + dy * dy
                if d2 <= best_d2:
                    best_d2 = d2
                    best = cand
            if best is None:
                break
            visited.add(best.id)
            pts.append([round(best.x), round(best.y)])
            self._apply_single_hit(p, t, ab, best, dmg, attack_type, False, allow_evasion=False, apply_effects=True)
            curr = best

        if len(pts) >= 2 and len(p.fx_events) < 48:
            p.fx_events.append({
                "kind": "chain",
                "points": pts,
                "color": bp.color,
            })

    def _kill_creep(self, p: PlayerState, c: Creep, killer: Tower | None) -> None:
        if not c.alive:
            return
        c.alive = False
        c.hp = 0.0
        p.total_kills += 1
        tr = p.builder.trait
        exact_bounty = c.bounty * tr.kill_gold_mult
        total_bounty = exact_bounty + p.gold_fraction
        bounty = max(1, int(math.floor(total_bounty + 1e-9)))
        p.gold_fraction = max(0.0, total_bounty - bounty)
        p.gold += bounty
        p.total_gold_earned += bounty
        if killer:
            killer.kills += 1
            p._dirty_tower_ids.add(killer.id)
            if tr.soul_stack_per_10kills > 0 and killer.kills % 10 == 0:
                p.towers_rev += 1

        lumber_gain = c.lumber_bounty + (tr.boss_extra_lumber if c.is_boss else 0)
        if lumber_gain > 0:
            p.lumber += lumber_gain

        if len(p.fx_events) < 52:
            txt = f"+{bounty}G +{lumber_gain}🪵" if lumber_gain > 0 else f"+{bounty}G"
            p.fx_events.append({
                "kind": "gold",
                "x": round(c.x),
                "y": round(c.y),
                "text": txt,
                "color": "#fde047",
            })

        if c.is_bonus:
            self._push_global_event(
                "bonus_kill",
                f"💰 {p.name} 님이 황금 고블린 처치! (+{bounty}G, +{lumber_gain} 나무)",
                player_id=p.id,
            )

    def _leak_creep(self, p: PlayerState, c: Creep) -> None:
        c.alive = False
        if c.is_bonus:
            # Bonus unit escaping costs 0 lives
            p.fx_events.append({
                "kind": "text",
                "x": round(c.x + 25),
                "y": round(c.y - 10),
                "text": "황금 고블린 도주!",
                "color": "#94a3b8",
            })
            return

        p.leaks += c.life_cost
        was_full_hp = p.lives >= p.max_lives
        p.lives = max(0, p.lives - c.life_cost)
        if was_full_hp and p.lives < p.max_lives and p.builder.trait.rage_spd_bonus > 0:
            p.towers_rev += 1
        p.fx_events.append({
            "kind": "leak",
            "x": round(c.x + 25),
            "y": round(c.y - 10),
            "text": f"-{c.life_cost}❤️",
            "color": "#ef4444",
        })

        if p.lives <= 0 and p.alive:
            p.alive = False
            p.eliminated_at = self.game_time
            p.eliminated_wave = self.global_wave
            p.creeps.clear()
            p.spawners.clear()
            self._push_global_event(
                "eliminated",
                f"💀 {p.name} 님이 Wave {self.global_wave}에서 탈락했습니다!",
                player_id=p.id,
            )

    def _check_player_wave_clears(self, p: PlayerState) -> None:
        if not p.alive or self.global_wave <= 0:
            return

        active_waves = p.active_wave_numbers()
        # Check every wave up to self.global_wave that hasn't been marked cleared yet
        for w in range(p.highest_cleared_wave + 1, self.global_wave + 1):
            if w in p.cleared_waves:
                continue
            if w not in active_waves:
                p.cleared_waves.add(w)
                if w > p.highest_cleared_wave:
                    p.highest_cleared_wave = w
                self._award_wave_clear(p, w)

    def _award_wave_clear(self, p: PlayerState, w: int) -> None:
        wdef = get_wave(w)
        tr = p.builder.trait
        # 1. Wave clear bonus (+ Wave-5 funding if applicable! Pure Soldier TD — NO bank interest!)
        bonus_gold = wdef.clear_bonus
        if tr.wave5_bonus_gold > 0 and w % 5 == 0:
            bonus_gold += tr.wave5_bonus_gold * (w // 5)
        p.gold += bonus_gold
        p.total_gold_earned += bonus_gold

        # 3. Lumber reward
        if wdef.lumber_reward > 0:
            p.lumber += wdef.lumber_reward

        # 4. FIRST CLEAR CHECK for the current global wave!
        if w == self.global_wave and not self.wave_triggered_next:
            self.wave_triggered_next = True
            self.first_clear_player_id = p.id
            self.first_clear_player_name = p.name
            p.first_clears += 1

            # Speed-clear gold bonus (Zerg gets 2x First-Clear bonus!)
            speed_bonus = max(
                2,
                int(round((wdef.clear_bonus + wdef.bounty * wdef.count) * FIRST_CLEAR_BONUS_RATE * tr.first_clear_mult)),
            )
            p.gold += speed_bonus
            p.total_gold_earned += speed_bonus

            if self.global_wave < self.config.max_waves:
                self.next_wave_countdown = self.config.trigger_delay
                # Count how many OTHER alive players are still fighting!
                lagging = [
                    other.name
                    for pid2, other in self.players.items()
                    if pid2 != p.id and other.alive and len(other.active_wave_numbers()) > 0
                ]
                if lagging:
                    msg = (
                        f"⚡ {p.name} 님이 Wave {w} 선클리어! (+{speed_bonus}G) — "
                        f"{self.config.trigger_delay:.0f}초 후 Wave {w + 1} 합류! (미정리 {len(lagging)}명)"
                    )
                else:
                    msg = f"⚡ {p.name} 님이 Wave {w} 선클리어! (+{speed_bonus}G) — {self.config.trigger_delay:.0f}초 후 Wave {w + 1} 출발!"
                self._push_global_event("first_clear", msg, player_id=p.id, wave=w, speed_bonus=speed_bonus)
            else:
                # Cleared the FINAL wave (75)!
                p.finished_game = True
                p.finish_time = self.game_time
                self._push_global_event(
                    "final_clear",
                    f"🏆 {p.name} 님이 최종 Wave {self.config.max_waves}을 가장 먼저 클리어했습니다!",
                    player_id=p.id,
                    wave=w,
                )

    def _check_match_end(self) -> None:
        if self.status != "playing":
            return

        total_players = len(self.players)
        survivors = [p for p in self.players.values() if p.alive]

        # 1. Someone cleared final wave (75)!
        finishers = [p for p in survivors if p.finished_game]
        if finishers:
            finishers.sort(key=lambda x: (x.finish_time, -x.lives, -x.total_kills))
            winner = finishers[0]
            self.status = "finished"
            self.winner_id = winner.id
            self.win_reason = f"Wave {self.config.max_waves} 최속 클리어 승리!"
            self._push_global_event("match_end", f"🏆 최종 우승: {winner.name} ({self.win_reason})", winner_id=winner.id)
            return

        # 2. All players eliminated!
        if len(survivors) == 0:
            ranked = sorted(
                self.players.values(),
                key=lambda x: (x.eliminated_wave, x.eliminated_at, x.total_kills),
                reverse=True,
            )
            winner = ranked[0] if ranked else None
            self.status = "finished"
            self.winner_id = winner.id if winner else None
            self.win_reason = f"전원 탈락 — 최장 생존 (Wave {winner.eliminated_wave})" if winner else "게임 종료"
            if winner:
                self._push_global_event("match_end", f"💀 전원 탈락! 최장 생존 우승: {winner.name}", winner_id=winner.id)
            return

        # 3. Multiplayer Last Survivor Standing!
        if total_players >= 2 and len(survivors) == 1:
            winner = survivors[0]
            self.status = "finished"
            self.winner_id = winner.id
            self.win_reason = f"최후의 생존자! (Wave {self.global_wave} · 라이프 {winner.lives})"
            self._push_global_event("match_end", f"🏆 최후의 생존자 우승: {winner.name}!", winner_id=winner.id)

    # =========================================================================
    # State Serialization for Network Clients
    # =========================================================================
    def get_standings(self, compact: bool = False) -> list[dict]:
        def sort_key(p: PlayerState):
            return (
                1 if p.finished_game else 0,
                1 if p.alive else 0,
                p.highest_cleared_wave,
                p.lives,
                -len(p.creeps),
                p.total_kills,
            )

        ordered = sorted(self.players.values(), key=sort_key, reverse=True)
        out = []
        for rank, p in enumerate(ordered, start=1):
            active_nums = sorted(p.active_wave_numbers())
            if compact:
                row: dict = {
                    "rank": rank,
                    "id": p.id,
                    "is_ai": p.is_ai,
                    "creep_count": len(p.creeps),
                    "spawning_count": sum(s.remaining for s in p.spawners),
                    "total_kills": p.total_kills,
                    "total_damage": int(p.total_damage),
                    "first_clears": p.first_clears,
                }
                if p.is_ai:
                    row["ai_difficulty"] = p.ai_difficulty
                elif p.tier_id:
                    row["mmr"] = p.mmr
                    row["tier_name"] = p.tier_name
                    row["tier_icon"] = p.tier_icon
                    row["tier_color"] = p.tier_color
                if p.eliminated_wave:
                    row["eliminated_wave"] = p.eliminated_wave
                if p.finished_game:
                    row["finished_game"] = True
                    row["finish_time"] = round(p.finish_time, 2)
                out.append(row)
                continue

            row = {
                "rank": rank,
                "id": p.id,
                "name": p.name,
                "color": p.color,
                "is_ai": p.is_ai,
                "ai_difficulty": p.ai_difficulty,
                "builder_id": p.builder_id,
                "builder_name": p.builder.name if p.builder_id != "random" else "🎲 -R 랜덤",
                "builder_icon": p.builder.icon if p.builder_id != "random" else "🎲",
                "builder_hidden": p.builder.hidden if p.builder_id != "random" else False,
                "picked_random": p.picked_random,
                "ready": p.ready,
                "alive": p.alive,
                "lives": p.lives,
                "max_lives": p.max_lives,
                "gold": p.gold,
                "lumber": p.lumber,
                "tower_count": len(p.towers),
                "creep_count": len(p.creeps),
                "spawning_count": sum(s.remaining for s in p.spawners),
                "active_waves": active_nums,
                "stacked_waves": len(active_nums),
                "highest_cleared_wave": p.highest_cleared_wave,
                "total_kills": p.total_kills,
                "total_damage": int(p.total_damage),
                "first_clears": p.first_clears,
                "leaks": p.leaks,
                "eliminated_wave": p.eliminated_wave,
                "finished_game": p.finished_game,
                "finish_time": round(p.finish_time, 2) if p.finished_game else 0.0,
                "account_id": p.account_id,
                "mmr": p.mmr,
                "tier_id": p.tier_id,
                "tier_name": p.tier_name,
                "tier_icon": p.tier_icon,
                "tier_color": p.tier_color,
            }
            mini_creeps = []
            step_n = max(1, len(p.creeps) // 28) if len(p.creeps) > 28 else 1
            for c in p.creeps[::step_n]:
                mini_creeps.append([
                    round(c.x / float(MAP_WIDTH), 3),
                    round(c.y / float(MAP_HEIGHT), 3),
                    1 if c.is_boss else (2 if c.is_bonus else 0),
                ])
            mini_towers = [
                [t.col, t.row, (bp.slot if (bp := p.builder.get_tower(t.blueprint_id)) else 1)]
                for t in p.towers
            ]
            row["mini_creeps"] = mini_creeps
            row["mini_towers"] = mini_towers
            out.append(row)
        return out

    def serialize_player_lane(
        self,
        player_id: str,
        include_builder: bool = True,
        max_fx: int = 48,
        compact: bool = False,
        include_towers: bool = True,
    ) -> dict | None:
        p = self.players.get(player_id)
        if not p:
            return None

        tr = p.builder.trait
        g_dmg = p.global_dmg_mult(self.global_wave, self.game_time)
        g_spd = p.global_spd_mult(self.game_time)
        g_rng = p.global_range_mult()

        fx_slice = list(p.fx_events[-max_fx:]) if max_fx > 0 else []
        out: dict = {
            "player_id": p.id,
            "slot_idx": p.slot_idx,
            "name": p.name,
            "color": p.color,
            "builder_id": p.builder_id,
            "alive": p.alive,
            "lives": p.lives,
            "max_lives": p.max_lives,
            "gold": p.gold,
            "lumber": p.lumber,
            "sell_refund_pct": int(round(p.sell_refund_rate() * 100)),
            "lumber_upgrades": dict(p.lumber_upgrades),
            "bonus_ready": self.global_wave >= p.bonus_next_wave and not any(c.is_bonus for c in p.creeps),
            "bonus_next_wave": p.bonus_next_wave,
            "focus_creep_id": p.focus_creep_id,
            "stacked_waves": p.stacked_wave_count(),
            "active_waves": sorted(p.active_wave_numbers()),
            "full_burst": p.is_full_burst_active(self.game_time),
            "towers_rev": p.towers_rev,
        }

        if compact:
            if include_towers:
                t_rows = []
                for t in p.towers:
                    bp = p.builder.get_tower(t.blueprint_id)
                    if not bp:
                        continue
                    st = bp.effective_stats(tr)
                    soul_bonus = (
                        min(0.66, (t.kills // 10) * tr.soul_stack_per_10kills)
                        if tr.soul_stack_per_10kills > 0 and not bp.is_shared
                        else 0.0
                    )
                    total_dmg_bonus = t.aura_dmg_bonus + (0.0 if bp.is_shared else t.trait_dmg_bonus) + soul_bonus
                    t_rows.append([
                        t.id,
                        t.blueprint_id,
                        t.col,
                        t.row,
                        round(st["damage"] * (1.0 + total_dmg_bonus) * g_dmg, 1),
                        round(st["attack_speed"] * (1.0 + t.aura_spd_bonus) * g_spd, 2),
                        round(st["range"] * g_rng, 1),
                        round(t.angle, 2),
                        t.target_mode,
                        t.kills,
                        int(t.total_damage),
                        int(round(t.invested_gold * p.sell_refund_rate())),
                        round(total_dmg_bonus, 2),
                        round(t.aura_spd_bonus, 2),
                    ])
                out["t_rows"] = t_rows
            elif p._dirty_tower_ids:
                t_dyn = [
                    [t.id, round(t.angle, 2), t.kills, int(t.total_damage)]
                    for t in p.towers
                    if t.id in p._dirty_tower_ids
                ]
                if t_dyn:
                    out["t_dyn"] = t_dyn

            if p.creeps:
                out["c_rows"] = [
                    [
                        c.id,
                        c.wave_num,
                        int(math.ceil(c.hp)),
                        int(c.max_hp),
                        round(c.dist, 1),
                        round(c.effective_speed, 1),
                        round(c.base_armor, 1),
                        round(c.effective_armor, 1),
                        (1 if (c.slow_timer > 0.0 or c.domain_slow > 0.0) else 0)
                        | (2 if c.stun_timer > 0.0 else 0)
                        | (4 if (c.armor_shred + c.aura_armor_shred) > 0.1 else 0)
                        | (8 if c.burn_timer > 0.0 else 0)
                        | (16 if c.is_bonus else 0),
                    ]
                    for c in p.creeps
                    if c.alive
                ]
            if fx_slice:
                out["fx"] = fx_slice
        else:
            towers_data = []
            for t in p.towers:
                bp = p.builder.get_tower(t.blueprint_id)
                if not bp:
                    continue
                st = bp.effective_stats(tr)
                soul_bonus = (
                    min(0.66, (t.kills // 10) * tr.soul_stack_per_10kills)
                    if tr.soul_stack_per_10kills > 0 and not bp.is_shared
                    else 0.0
                )
                total_dmg_bonus = t.aura_dmg_bonus + (0.0 if bp.is_shared else t.trait_dmg_bonus) + soul_bonus
                towers_data.append({
                    "id": t.id,
                    "bp_id": t.blueprint_id,
                    "name": st["name"],
                    "icon": bp.icon,
                    "style": bp.projectile_style,
                    "theme": p.builder.visual_theme,
                    "slot": bp.slot,
                    "color": bp.color,
                    "col": t.col,
                    "row": t.row,
                    "x": t.x,
                    "y": t.y,
                    "is_ultimate": bp.is_ultimate,
                    "is_shared": bp.is_shared,
                    "attack_type": st["attack_type"],
                    "damage": round(st["damage"] * (1.0 + total_dmg_bonus) * g_dmg, 1),
                    "base_damage": st["damage"],
                    "attack_speed": round(st["attack_speed"] * (1.0 + t.aura_spd_bonus) * g_spd, 2),
                    "range": round(st["range"] * g_rng, 1),
                    "can_hit_air": st["can_hit_air"],
                    "angle": round(t.angle, 2),
                    "target_mode": t.target_mode,
                    "kills": t.kills,
                    "total_damage": int(t.total_damage),
                    "sell_value": int(round(t.invested_gold * p.sell_refund_rate())),
                    "aura_dmg_bonus": round(total_dmg_bonus, 2),
                    "aura_spd_bonus": round(t.aura_spd_bonus, 2),
                    "ability": st["ability"].to_dict(),
                })

            creeps_data = [
                {
                    "id": c.id,
                    "w": c.wave_num,
                    "name": c.name,
                    "armor_type": c.armor_type,
                    "base_armor": c.base_armor,
                    "eff_armor": round(c.effective_armor, 1),
                    "hp": int(math.ceil(c.hp)),
                    "max_hp": int(c.max_hp),
                    "dist": round(c.dist, 1),
                    "spd": round(c.effective_speed, 1),
                    "x": round(c.x, 1),
                    "y": round(c.y, 1),
                    "color": c.color,
                    "icon": c.icon,
                    "traits": list(c.traits),
                    "slow": c.slow_timer > 0.0 or c.domain_slow > 0.0,
                    "stun": c.stun_timer > 0.0,
                    "shred": (c.armor_shred + c.aura_armor_shred) > 0.1,
                    "burn": c.burn_timer > 0.0,
                    "bonus": c.is_bonus,
                }
                for c in p.creeps
                if c.alive
            ]
            out["towers"] = towers_data
            out["creeps"] = creeps_data
            out["fx"] = fx_slice
            if include_builder:
                out["builder"] = p.builder.to_dict()
        return out

    def serialize_players_static(self) -> list[list]:
        """Serialize immutable per-match player metadata once per match."""
        out: list[list] = []
        for pid in self.player_order:
            p = self.players.get(pid)
            if not p:
                continue
            out.append([
                p.id,
                p.slot_idx,
                p.name,
                p.color,
                p.builder_id,
                p.max_lives,
                int(round(p.sell_refund_rate() * 100)),
                1 if p.is_ai else 0,
                p.ai_difficulty if p.is_ai else "",
                p.mmr,
                p.tier_name,
                p.tier_icon,
                p.tier_color,
                1 if p.picked_random else 0,
            ])
        return out

    def serialize_standings_rows(self) -> list[list]:
        """Serialize ultra-compact 1Hz standings rows (9 scalars per player)."""
        def sort_key(p: PlayerState):
            return (
                1 if p.finished_game else 0,
                1 if p.alive else 0,
                p.highest_cleared_wave,
                p.lives,
                -len(p.creeps),
                p.total_kills,
            )

        ordered = sorted(self.players.values(), key=sort_key, reverse=True)
        out: list[list] = []
        for rank, p in enumerate(ordered, start=1):
            out.append([
                rank,
                p.id,
                len(p.creeps),
                sum(s.remaining for s in p.spawners),
                p.total_kills,
                int(p.total_damage),
                p.first_clears,
                p.eliminated_wave,
                round(p.finish_time, 2) if p.finished_game else 0,
            ])
        return out

    def _serialize_player_compact_blocks(
        self,
        p: PlayerState,
        max_fx: int = 20,
        include_1hz: bool = False,
    ) -> dict:
        """Precompute compact wire building blocks for one player lane once per broadcast tick."""
        tr = p.builder.trait
        g_dmg = p.global_dmg_mult(self.global_wave, self.game_time)
        g_spd = p.global_spd_mult(self.game_time)
        g_rng = p.global_range_mult()

        m_row = [
            p.id,
            1 if p.alive else 0,
            p.lives,
            p.gold,
            p.lumber,
            p.stacked_wave_count(),
            1 if p.is_full_burst_active(self.game_time) else 0,
            p.towers_rev,
        ]

        me_ext = None
        if not p.is_ai:
            lu = p.lumber_upgrades
            bonus_ready = 1 if (self.global_wave >= p.bonus_next_wave and not any(c.is_bonus for c in p.creeps)) else 0
            me_ext = [
                lu.get("attack", 0),
                lu.get("speed", 0),
                lu.get("range", 0),
                lu.get("heal", 0),
                bonus_ready,
                p.bonus_next_wave,
                p.focus_creep_id,
            ]

        t_rows: list[list] = []
        for t in p.towers:
            bp = p.builder.get_tower(t.blueprint_id)
            if not bp:
                continue
            st = bp.effective_stats(tr)
            soul_bonus = (
                min(0.66, (t.kills // 10) * tr.soul_stack_per_10kills)
                if tr.soul_stack_per_10kills > 0 and not bp.is_shared
                else 0.0
            )
            total_dmg_bonus = t.aura_dmg_bonus + (0.0 if bp.is_shared else t.trait_dmg_bonus) + soul_bonus
            t_rows.append([
                t.id,
                t.blueprint_id,
                t.col,
                t.row,
                round(st["damage"] * (1.0 + total_dmg_bonus) * g_dmg, 1),
                round(st["attack_speed"] * (1.0 + t.aura_spd_bonus) * g_spd, 2),
                round(st["range"] * g_rng, 1),
                round(t.angle, 2),
                t.target_mode,
                t.kills,
                int(t.total_damage),
                int(round(t.invested_gold * p.sell_refund_rate())),
                round(total_dmg_bonus, 2),
                round(t.aura_spd_bonus, 2),
            ])

        t_dyn: list[list] = []
        if p._dirty_tower_ids:
            t_dyn = [
                [t.id, round(t.angle, 2), t.kills, int(t.total_damage)]
                for t in p.towers
                if t.id in p._dirty_tower_ids
            ]

        c_rows: list[list] = []
        if p.creeps:
            c_rows = [
                [
                    c.id,
                    c.wave_num,
                    int(math.ceil(c.hp)),
                    int(c.max_hp),
                    round(c.dist, 1),
                    round(c.effective_speed, 1),
                    round(c.base_armor, 1),
                    round(c.effective_armor, 1),
                    (1 if (c.slow_timer > 0.0 or c.domain_slow > 0.0) else 0)
                    | (2 if c.stun_timer > 0.0 else 0)
                    | (4 if (c.armor_shred + c.aura_armor_shred) > 0.1 else 0)
                    | (8 if c.burn_timer > 0.0 else 0)
                    | (16 if c.is_bonus else 0),
                ]
                for c in p.creeps
                if c.alive
            ]

        c_mini: list[list] | None = None
        if include_1hz:
            if p.creeps:
                step_n = max(1, len(p.creeps) // 24) if len(p.creeps) > 24 else 1
                c_mini = [
                    [
                        round(c.x / float(MAP_WIDTH), 3),
                        round(c.y / float(MAP_HEIGHT), 3),
                        1 if c.is_boss else (2 if c.is_bonus else 0),
                    ]
                    for c in p.creeps[::step_n]
                    if c.alive
                ]
            else:
                c_mini = []

        p_fx: list[list] = []
        other_fx: list[dict] = []
        leak_fx: list[dict] = []
        if max_fx > 0 and p.fx_events:
            for ev in p.fx_events[-max_fx:]:
                kind = ev.get("kind")
                if kind == "proj":
                    p_fx.append([
                        ev["tid"],
                        ev["cid"],
                        ev["x2"],
                        ev["y2"],
                        1 if ev.get("crit") else 0,
                    ])
                else:
                    other_fx.append(ev)
                    if kind == "leak":
                        leak_fx.append(ev)

        return {
            "m": m_row,
            "me_ext": me_ext,
            "t_rows": t_rows,
            "t_dyn": t_dyn,
            "c_rows": c_rows,
            "c_mini": c_mini,
            "p_fx": p_fx,
            "fx": other_fx,
            "leak_fx": leak_fx,
        }

    def serialize_all_lanes_cache(
        self,
        compact: bool = False,
        include_1hz: bool = True,
    ) -> dict | tuple[dict[str, dict], dict[str, dict]]:
        """Precompute lane snapshots & standings once per broadcast tick."""
        if compact:
            blocks_by_pid: dict[str, dict] = {}
            fx_cap = 14 if len(self.player_order) >= 5 else 24
            for pid in self.player_order:
                p = self.players.get(pid)
                if p is not None:
                    blocks_by_pid[pid] = self._serialize_player_compact_blocks(
                        p, max_fx=fx_cap, include_1hz=include_1hz
                    )
            return {
                "compact": True,
                "blocks": blocks_by_pid,
                "include_1hz": include_1hz,
                "s_rows": self.serialize_standings_rows() if include_1hz else None,
                "p_static": self.serialize_players_static(),
            }

        compact_by_pid: dict[str, dict] = {}
        full_by_pid_std: dict[str, dict] = {}
        fx_cap = 16 if len(self.player_order) >= 5 else 26
        for pid in self.player_order:
            lane_c = self.serialize_player_lane(pid, include_builder=False, max_fx=fx_cap)
            if lane_c is not None:
                compact_by_pid[pid] = lane_c
            p = self.players.get(pid)
            if p and not p.is_ai:
                lane_f = self.serialize_player_lane(pid, include_builder=True, max_fx=48)
                if lane_f is not None:
                    full_by_pid_std[pid] = lane_f
        return compact_by_pid, full_by_pid_std

    def flush_fx(self) -> list[dict]:
        """Flush transient global events & per-player FX/dirty queues after a broadcast cycle."""
        evs = list(self.global_events)
        self.global_events.clear()
        for p in self.players.values():
            p.fx_events.clear()
            p._dirty_tower_ids.clear()
        return evs

    def serialize_snapshot(
        self,
        view_player_id: str,
        self_player_id: str | None = None,
        lanes_cache: dict | tuple[dict[str, dict], dict[str, dict]] | None = None,
        compact: bool = False,
        known_tower_revs: dict[str, int] | None = None,
        aoi_pids: set[str] | None = None,
        include_static: bool = True,
        include_standings: bool = True,
    ) -> dict:
        if compact:
            if not isinstance(lanes_cache, dict) or not lanes_cache.get("compact"):
                lanes_cache = self.serialize_all_lanes_cache(compact=True, include_1hz=include_standings)
            blocks_by_pid: dict[str, dict] = lanes_cache["blocks"]
            all_lanes: list[dict] = []
            for pid in self.player_order:
                p = self.players.get(pid)
                blk = blocks_by_pid.get(pid)
                if not p or not blk:
                    continue
                in_aoi = True if aoi_pids is None else (pid in aoi_pids)
                need_towers = known_tower_revs is None or known_tower_revs.get(pid) != p.towers_rev

                lane_pkt: dict = {"m": blk["m"]}
                if pid == self_player_id and blk["me_ext"] is not None:
                    lane_pkt["me_ext"] = blk["me_ext"]

                if need_towers:
                    lane_pkt["t_rows"] = blk["t_rows"]
                    if known_tower_revs is not None:
                        known_tower_revs[pid] = p.towers_rev
                elif in_aoi and blk["t_dyn"]:
                    lane_pkt["t_dyn"] = blk["t_dyn"]

                if in_aoi:
                    if blk["c_rows"]:
                        lane_pkt["c_rows"] = blk["c_rows"]
                    if blk["p_fx"]:
                        lane_pkt["p_fx"] = blk["p_fx"]
                    if blk["fx"]:
                        lane_pkt["fx"] = blk["fx"]
                else:
                    lane_pkt["o"] = 1
                    if include_standings and blk["c_mini"]:
                        lane_pkt["c_mini"] = blk["c_mini"]
                    if pid == self_player_id and blk["leak_fx"]:
                        lane_pkt["fx"] = blk["leak_fx"]

                all_lanes.append(lane_pkt)

            snap: dict = {
                "type": "state",
                "status": self.status,
                "game_time": round(self.game_time, 2),
                "speed": self.speed,
                "paused": self.paused,
                "global_wave": self.global_wave,
                "max_waves": self.config.max_waves,
                "prep_timer": round(max(0.0, self.prep_timer), 1),
                "wave_triggered_next": self.wave_triggered_next,
                "next_wave_countdown": round(max(0.0, self.next_wave_countdown), 1),
                "lanes": all_lanes,
            }
            if self.first_clear_player_id:
                snap["first_clear_player_id"] = self.first_clear_player_id
                snap["first_clear_player_name"] = self.first_clear_player_name
            if self.winner_id:
                snap["winner_id"] = self.winner_id
            if self.win_reason:
                snap["win_reason"] = self.win_reason
            if include_static:
                snap["config"] = self.config.to_dict()
                snap["p_static"] = lanes_cache["p_static"]
            if include_standings:
                s_rows = lanes_cache.get("s_rows")
                snap["s_rows"] = s_rows if s_rows is not None else self.serialize_standings_rows()
            if self.global_events:
                snap["events"] = list(self.global_events)
            return snap

        curr_wave_def = get_wave(self.global_wave).to_dict() if self.global_wave > 0 else None
        next_wave_def = (
            get_wave(self.global_wave + 1).to_dict()
            if self.global_wave < self.config.max_waves
            else None
        )
        me = self.players.get(self_player_id) if self_player_id else None
        if not isinstance(lanes_cache, tuple):
            lanes_cache = self.serialize_all_lanes_cache(compact=False)
        compact_by_pid, full_by_pid_std = lanes_cache

        all_lanes_std: list[dict] = []
        for pid in self.player_order:
            if pid == self_player_id and pid in full_by_pid_std:
                all_lanes_std.append(full_by_pid_std[pid])
            elif pid in compact_by_pid:
                all_lanes_std.append(compact_by_pid[pid])

        view_lane = full_by_pid_std.get(view_player_id)
        if view_lane is None:
            view_lane = self.serialize_player_lane(view_player_id, include_builder=True)

        return {
            "type": "state",
            "status": self.status,
            "game_time": round(self.game_time, 2),
            "speed": self.speed,
            "paused": self.paused,
            "config": self.config.to_dict(),
            "global_wave": self.global_wave,
            "max_waves": self.config.max_waves,
            "prep_timer": round(max(0.0, self.prep_timer), 1),
            "wave_triggered_next": self.wave_triggered_next,
            "first_clear_player_id": self.first_clear_player_id,
            "first_clear_player_name": self.first_clear_player_name,
            "next_wave_countdown": round(max(0.0, self.next_wave_countdown), 1),
            "current_wave_info": curr_wave_def,
            "next_wave_info": next_wave_def,
            "winner_id": self.winner_id,
            "win_reason": self.win_reason,
            "standings": self.get_standings(compact=False),
            "events": list(self.global_events),
            "self_meta": {
                "id": me.id,
                "gold": me.gold,
                "lumber": me.lumber,
                "lives": me.lives,
                "alive": me.alive,
                "builder_id": me.builder_id,
                "stacked_waves": me.stacked_wave_count(),
                "bonus_ready": self.global_wave >= me.bonus_next_wave and not any(c.is_bonus for c in me.creeps),
                "bonus_next_wave": me.bonus_next_wave,
                "lumber_upgrades": dict(me.lumber_upgrades),
            } if me else None,
            "view_lane": view_lane,
            "lanes": all_lanes_std,
        }
