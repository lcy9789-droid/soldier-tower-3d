"""Smart AI Bot Players for Soldier Tower Multiplayer.

AI bots play strictly by the exact same rules, resources, and tower trees as humans:
  - Build shared Slow & Armor-Reduction Aura units at prime Kill-Pockets.
  - Scale from 10G/30G/90G into 270G/810G/1,810G Ultimates, selling cheap early towers
    (at the same 80% / 95% refund rate) when replacing prime pocket tiles!
  - Spend Lumber smartly on Attack/Speed/Range upgrades, Heal (1 Lumber), and Ultimates.
"""

from __future__ import annotations

import random
from typing import TYPE_CHECKING

from .builders import SHARED_TOWER_BY_ID
from .constants import (
    GRID_COLS,
    GRID_ROWS,
    LUMBER_UPGRADES,
    PATH_ORDERED_STEPS,
    TILE_SIZE,
    is_buildable_tile,
)

if TYPE_CHECKING:
    from .engine import PlayerState, SoldierTDEngine


def _precompute_ranked_tiles() -> list[tuple[int, int, float]]:
    """Score every buildable tile by weighted path-step coverage across the Soldier TD
    Crossroads & Kill-Pockets!
    """
    step_centers = [
        (c * TILE_SIZE + TILE_SIZE * 0.5, r * TILE_SIZE + TILE_SIZE * 0.5)
        for (c, r) in PATH_ORDERED_STEPS
    ]
    scored: list[tuple[int, int, float]] = []
    for col in range(GRID_COLS):
        for row in range(GRID_ROWS):
            if not is_buildable_tile(col, row):
                continue
            tx = col * TILE_SIZE + TILE_SIZE * 0.5
            ty = row * TILE_SIZE + TILE_SIZE * 0.5
            cov = 0.0
            for px, py in step_centers:
                d2 = (tx - px) ** 2 + (ty - py) ** 2
                if d2 <= 135.0 * 135.0:
                    cov += 1.35
                elif d2 <= 170.0 * 170.0:
                    cov += 0.75
            scored.append((col, row, cov))
    scored.sort(key=lambda item: item[2], reverse=True)
    return scored


RANKED_TILES = _precompute_ranked_tiles()
TILE_SCORE_MAP = {(c, r): s for c, r, s in RANKED_TILES}


DIFFICULTY_PROFILES = {
    "easy": {
        "decision_interval": 2.1,
        "efficiency": 0.50,
        "use_bonus": False,
        "lumber_priority": ("attack", "speed"),
        "remodel": False,
    },
    "normal": {
        "decision_interval": 0.95,
        "efficiency": 0.82,
        "use_bonus": True,
        "lumber_priority": ("attack", "speed", "range"),
        "remodel": True,
    },
    "hard": {
        "decision_interval": 0.55,
        "efficiency": 0.95,
        "use_bonus": True,
        "lumber_priority": ("range", "attack", "speed"),
        "remodel": True,
    },
    "pro": {
        "decision_interval": 0.35,
        "efficiency": 1.0,
        "use_bonus": True,
        "lumber_priority": ("range", "attack", "speed"),
        "remodel": True,
    },
}


class SoldierTDAI:
    """Autonomous Soldier TD rival with distinct difficulty and playstyle."""

    def __init__(
        self,
        player_id: str,
        difficulty: str = "normal",
        personality: str = "balanced",
        rng: random.Random | None = None,
    ):
        self.player_id = player_id
        self.difficulty = difficulty if difficulty in DIFFICULTY_PROFILES else "normal"
        self.personality = personality  # rush, eco, utility, balanced
        self.rng = rng or random.Random()
        self.profile = DIFFICULTY_PROFILES[self.difficulty]
        self.timer = self.rng.uniform(0.2, 0.7)

    def update(self, engine: SoldierTDEngine, p: PlayerState, dt: float) -> None:
        self.timer -= dt
        if self.timer > 0.0:
            return
        self.timer = self.profile["decision_interval"] * self.rng.uniform(0.85, 1.15)

        if self.rng.random() > self.profile["efficiency"]:
            return

        w = max(1, engine.global_wave)
        builder = p.builder
        towers_bp = {bp.slot: bp for bp in builder.towers}

        # 1. Focus-fire Boss or Bonus Unit
        self._update_focus(p)

        # 2. Summon Bonus Unit when safe
        if (
            self.profile["use_bonus"]
            and engine.global_wave >= p.bonus_next_wave
            and p.stacked_wave_count() <= 1
            and len(p.towers) >= 3
            and not any(c.is_bonus for c in p.creeps)
        ):
            engine.summon_bonus_unit(p.id)

        # 3. Spend Lumber (save 2 Lumber for Ultimate around W28+; Heal now costs 1 Lumber!)
        self._spend_lumber(engine, p, w, towers_bp)

        # 4. Build / Remodel towers
        in_danger = p.stacked_wave_count() >= 2 or len(p.creeps) >= 18 or p.lives <= p.max_lives * 0.55
        for _ in range(2):
            if not self._take_economy_action(engine, p, w, p.gold, towers_bp, in_danger):
                break

    def _update_focus(self, p: PlayerState) -> None:
        if not p.creeps:
            return
        specials = [c for c in p.creeps if c.alive and (c.is_boss or c.is_bonus)]
        if specials:
            specials.sort(key=lambda c: c.dist, reverse=True)
            p.focus_creep_id = specials[0].id

    def _spend_lumber(self, engine: SoldierTDEngine, p: PlayerState, w: int, towers_bp: dict) -> None:
        if p.lumber <= 0:
            return

        heal_cost = LUMBER_UPGRADES["heal"]["cost"]
        if p.lives <= 10 and p.lumber >= heal_cost and p.lumber_upgrades["heal"] < LUMBER_UPGRADES["heal"]["max_level"]:
            engine.buy_lumber_upgrade(p.id, "heal")
            return

        # Keep 2 lumber for Ultimate tower starting around Wave 28
        ult_count = sum(1 for t in p.towers if t.blueprint_id == towers_bp[6].id)
        desired_ults = 1 if w < 46 else (2 if w < 58 else (3 if w < 67 else 5))
        if w >= 28 and ult_count < desired_ults and p.lumber <= 2:
            return

        if (
            "range" in self.profile["lumber_priority"]
            and p.lumber_upgrades.get("range", 0) < (4 if self.difficulty in ("hard", "pro") else 2)
            and p.lumber_upgrades["attack"] >= p.lumber_upgrades.get("range", 0)
        ):
            engine.buy_lumber_upgrade(p.id, "range")
            return

        if p.lumber_upgrades["attack"] <= p.lumber_upgrades["speed"] + 1:
            if p.lumber_upgrades["attack"] < LUMBER_UPGRADES["attack"]["max_level"]:
                engine.buy_lumber_upgrade(p.id, "attack")
                return
        if p.lumber_upgrades["speed"] < LUMBER_UPGRADES["speed"]["max_level"]:
            engine.buy_lumber_upgrade(p.id, "speed")

    def _pick_best_tile(self, p: PlayerState, prefer_central: bool = False) -> tuple[int, int] | None:
        occupied = {(t.col, t.row) for t in p.towers}
        pool = [item for item in RANKED_TILES if (item[0], item[1]) not in occupied]
        if not pool:
            return None
        if prefer_central:
            central = [x for x in pool if 2 <= x[1] <= 17 and 6 <= x[0] <= 20]
            if central:
                pool = central
        top_k = min(len(pool), 3 if self.difficulty == "pro" else (6 if self.difficulty == "hard" else (14 if self.difficulty == "normal" else 35)))
        col, row, _ = self.rng.choice(pool[:top_k])
        return (col, row)

    def _maybe_remodel_for_upgrade_slot(self, engine: SoldierTDEngine, p: PlayerState, target_slot: int, target_cost: int) -> bool:
        """Sell a cheap early tower on a high-value central tile so higher-cost towers fit cleanly."""
        if not self.profile["remodel"] or target_slot < 4:
            return False
        candidates = []
        refund_rate = p.sell_refund_rate()
        for t in p.towers:
            bp = p.builder.get_tower(t.blueprint_id)
            if not bp or bp.is_shared or bp.slot >= target_slot - 1:
                continue
            if bp.slot <= 2 or (target_slot >= 6 and bp.slot <= 3):
                tile_score = TILE_SCORE_MAP.get((t.col, t.row), 0.0)
                refund = int(round(t.invested_gold * refund_rate))
                candidates.append((tile_score - bp.slot * 8.0, refund, t))
        if not candidates:
            return False
        candidates.sort(key=lambda item: item[0], reverse=True)
        _, best_refund, victim = candidates[0]
        if p.gold + best_refund >= target_cost:
            res = engine.sell_tower(p.id, victim.id)
            return bool(res.get("ok"))
        return False

    def _take_economy_action(
        self,
        engine: SoldierTDEngine,
        p: PlayerState,
        w: int,
        spendable: int,
        towers_bp: dict,
        in_danger: bool,
    ) -> bool:
        counts = {slot: 0 for slot in range(1, 7)}
        slow_cnt = 0
        shred_cnt = 0
        for t in p.towers:
            if t.blueprint_id == "common_slow":
                slow_cnt += 1
            elif t.blueprint_id == "common_shred":
                shred_cnt += 1
            else:
                bp = p.builder.get_tower(t.blueprint_id)
                if bp and bp.slot in counts:
                    counts[bp.slot] += 1

        tr = p.builder.trait
        # Priority A: Shared Utility Units (Slow at W6+, Armor-Reduction Aura at W10+)
        slow_bp = SHARED_TOWER_BY_ID["common_slow"]
        shred_bp = SHARED_TOWER_BY_ID["common_shred"]
        desired_slow = 0 if w < 6 else (1 if w < 24 else 2)
        desired_shred = 0 if w < 10 else (1 if w < 26 else 2)
        if slow_cnt < desired_slow:
            if spendable >= slow_bp.cost:
                tile = self._pick_best_tile(p, prefer_central=True)
                if tile and engine.build_tower(p.id, slow_bp.id, tile[0], tile[1])["ok"]:
                    return True
            elif not in_danger and counts[1] + counts[2] >= 4:
                return False
        if shred_cnt < desired_shred:
            if spendable >= shred_bp.cost:
                tile = self._pick_best_tile(p, prefer_central=True)
                if tile and engine.build_tower(p.id, shred_bp.id, tile[0], tile[1])["ok"]:
                    return True
            elif not in_danger and counts[1] + counts[2] + counts[3] >= 5 and spendable >= shred_bp.cost * 0.55:
                return False

        # Priority B: Build Ultimate Tower (1,810G + 2 Lumber) as soon as affordable!
        ult_bp = towers_bp[6]
        ult_cost = ult_bp.effective_build_cost(tr)
        desired_ults = 0 if w < 30 else (1 if w < 46 else (2 if w < 56 else (4 if w < 66 else 8)))
        if counts[6] < desired_ults and p.lumber >= ult_bp.lumber_cost:
            if spendable < ult_cost and counts[1] + counts[2] >= 2:
                self._maybe_remodel_for_upgrade_slot(engine, p, 6, ult_cost)
                spendable = p.gold
            if spendable >= ult_cost:
                tile = self._pick_best_tile(p, prefer_central=True)
                if tile and engine.build_tower(p.id, ult_bp.id, tile[0], tile[1])["ok"]:
                    return True

        # Priority C: Core Soldier TD 10/30/90/270/810 composition checklist
        desired_slots: list[tuple[int, int]] = [
            (1, 2 if w < 4 else (4 if w < 22 else 0)),
            (2, 1 if w < 6 else (3 if w < 32 else 0)),
            (3, 0 if w < 5 else (3 if w < 44 else 0)),
            (4, 0 if w < 14 else (2 if w < 30 else 3)),
            (5, 0 if w < 24 else (2 if w < 46 else 4)),
        ]
        if self.personality == "rush":
            desired_slots[0] = (1, 4 if w < 20 else 0)
            desired_slots[3] = (4, 2 if w >= 14 else 0)
        elif self.personality == "utility":
            desired_slots[2] = (3, 3 if w >= 7 else 0)

        for slot, target_cnt in desired_slots:
            if counts[slot] < target_cnt:
                bp = towers_bp[slot]
                b_cost = bp.effective_build_cost(tr)
                if spendable < b_cost and slot >= 4:
                    self._maybe_remodel_for_upgrade_slot(engine, p, slot, b_cost)
                    spendable = p.gold
                if spendable >= b_cost and p.lumber >= bp.lumber_cost:
                    tile = self._pick_best_tile(p, prefer_central=(slot >= 3))
                    if tile and engine.build_tower(p.id, bp.id, tile[0], tile[1])["ok"]:
                        return True
                elif not in_danger and slot <= 3 and b_cost <= spendable * 1.45:
                    return False

        # Priority D: Spend surplus gold scaling upward (remodel 10G/30G mid-late!)
        if w >= 30 and counts[1] + counts[2] > 0 and spendable >= 180:
            self._maybe_remodel_for_upgrade_slot(engine, p, 5, towers_bp[5].effective_build_cost(tr))
            spendable = p.gold

        max_towers = 38
        if len(p.towers) < max_towers:
            preferred = [5, 4] if w >= 26 else ([4, 3, 2] if w >= 14 else ([3, 2] if w >= 8 else [3, 2, 1]))
            for slot in preferred:
                bp = towers_bp[slot]
                b_cost = bp.effective_build_cost(tr)
                if spendable >= b_cost * 1.10 or (in_danger and p.gold >= b_cost):
                    tile = self._pick_best_tile(p, prefer_central=(slot >= 3))
                    if tile and engine.build_tower(p.id, bp.id, tile[0], tile[1])["ok"]:
                        return True

        return False
