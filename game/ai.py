"""Smart AI Bot Players for Soldier Tower Multiplayer.

AI bots play strictly by the exact same rules, resources, and tower trees as humans.
They precompute track-coverage tile heatmaps so they build on Soldier TD's prime
multi-pass inner islands, spend gold actively on towers/upgrades, build slow/armor-shred + AOE +
anti-air + aura clusters, summon Bonus Units, and scale all the way to Wave 75!
"""

from __future__ import annotations

import random
from typing import TYPE_CHECKING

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
    Crossroads & Kill-Pockets! Tiles inside enclosed pockets cover 25-27 path steps
    (3x-4x more firing time than outer edges!).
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
            # Count multi-pass coverage across BOTH short range (135px) and standard range (165px)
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


DIFFICULTY_PROFILES = {
    "easy": {
        "decision_interval": 2.1,
        "efficiency": 0.50,
        "max_mastery": 0,
        "use_bonus": False,
        "lumber_priority": ("attack", "speed"),
    },
    "normal": {
        "decision_interval": 0.95,
        "efficiency": 0.80,
        "max_mastery": 3,
        "use_bonus": True,
        "lumber_priority": ("attack", "speed", "range"),
    },
    "hard": {
        "decision_interval": 0.55,
        "efficiency": 0.94,
        "max_mastery": 5,
        "use_bonus": True,
        "lumber_priority": ("range", "attack", "speed"),
    },
    "pro": {
        "decision_interval": 0.35,
        "efficiency": 1.0,
        "max_mastery": 6,
        "use_bonus": True,
        "lumber_priority": ("range", "attack", "speed"),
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

        # Easy AI sometimes pauses spending to mimic casual players
        if self.rng.random() > self.profile["efficiency"]:
            return

        w = max(1, engine.global_wave)
        builder = p.builder
        towers_bp = {bp.slot: bp for bp in builder.towers}

        # 1. Focus-fire Boss or Bonus Unit!
        self._update_focus(engine, p)

        # 2. Summon Bonus Unit when safe (not stacked waves)
        if (
            self.profile["use_bonus"]
            and engine.global_wave >= p.bonus_next_wave
            and p.stacked_wave_count() <= 1
            and len(p.towers) >= 3
            and not any(c.is_bonus for c in p.creeps)
        ):
            engine.summon_bonus_unit(p.id)

        # 3. Spend Lumber smartly (keep 2 Lumber for Ultimate after Wave 22!)
        self._spend_lumber(engine, p, w, towers_bp)

        # 4. Spend gold actively on towers & upgrades (pure Soldier TD — no bank interest hoarding!)
        in_danger = p.stacked_wave_count() >= 2 or len(p.creeps) >= 18 or p.lives <= p.max_lives * 0.55
        spendable = p.gold

        # 5. Execute up to 2 build/upgrade actions per decision tick
        for _ in range(2):
            if not self._take_economy_action(engine, p, w, spendable, towers_bp, in_danger):
                break
            spendable = p.gold

    def _update_focus(self, engine: SoldierTDEngine, p: PlayerState) -> None:
        if not p.creeps:
            return
        # Prioritize bonus goblin or boss near the front
        specials = [c for c in p.creeps if c.alive and (c.is_boss or c.is_bonus)]
        if specials:
            specials.sort(key=lambda c: c.dist, reverse=True)
            p.focus_creep_id = specials[0].id

    def _spend_lumber(self, engine: SoldierTDEngine, p: PlayerState, w: int, towers_bp: dict) -> None:
        if p.lumber <= 0:
            return

        # Heal if low lives
        if p.lives <= 8 and p.lumber >= 2 and p.lumber_upgrades["heal"] < LUMBER_UPGRADES["heal"]["max_level"]:
            engine.buy_lumber_upgrade(p.id, "heal")
            return

        # Save 2 lumber for Ultimate tower starting around Wave 32 if we don't have one yet
        ult_count = sum(1 for t in p.towers if t.blueprint_id == towers_bp[6].id)
        desired_ults = 1 if w < 52 else (2 if w < 64 else 3)
        if w >= 32 and ult_count < desired_ults and p.lumber <= 2:
            return

        # Invest in Range upgrade (+5%/lv) to expand Kill-Pocket coverage onto extra lanes!
        if (
            "range" in self.profile["lumber_priority"]
            and p.lumber_upgrades.get("range", 0) < (4 if self.difficulty in ("hard", "pro") else 2)
            and p.lumber_upgrades["attack"] >= p.lumber_upgrades.get("range", 0)
        ):
            engine.buy_lumber_upgrade(p.id, "range")
            return

        # Otherwise alternate attack & speed global upgrades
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
            # Prefer prime Soldier TD v7.5 central pockets & dual-spine corridor (cols 6..20, rows 2..17)
            central = [x for x in pool if 2 <= x[1] <= 17 and 6 <= x[0] <= 20]
            if central:
                pool = central
        # Pro/Hard AI claims the exact highest-coverage Kill-Pocket spots; Easy places looser!
        top_k = min(len(pool), 3 if self.difficulty == "pro" else (6 if self.difficulty == "hard" else (14 if self.difficulty == "normal" else 35)))
        col, row, _ = self.rng.choice(pool[:top_k])
        return (col, row)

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
        for t in p.towers:
            bp = p.builder.get_tower(t.blueprint_id)
            if bp:
                counts[bp.slot] += 1

        tr = p.builder.trait
        # Priority A: Build Ultimate Apex Tower (1,810G + 2 Lumber) as soon as affordable in late-mid game!
        ult_bp = towers_bp[6]
        ult_cost = ult_bp.effective_build_cost(tr)
        desired_ults = 0 if w < 35 else (1 if w < 52 else (2 if w < 64 else 3))
        if counts[6] < desired_ults and p.gold >= ult_cost and p.lumber >= ult_bp.lumber_cost:
            tile = self._pick_best_tile(p, prefer_central=True)
            if tile:
                res = engine.build_tower(p.id, ult_bp.id, tile[0], tile[1])
                if res["ok"]:
                    return True

        # Priority B: Core Soldier TD 10/30/90/270/810 composition checklist
        desired_slots: list[tuple[int, int]] = [
            (1, 2 if w < 5 else 3),
            (2, 1 if w < 8 else 2),
            (3, 0 if w < 5 else (1 if w < 15 else 2)),
            (4, 0 if w < 14 else (1 if w < 26 else 2)),
            (5, 0 if w < 26 else (1 if w < 44 else 2)),
        ]
        if self.personality == "rush":
            desired_slots[0] = (1, 3)
            desired_slots[3] = (4, 2 if w >= 18 else (1 if w >= 12 else 0))
        elif self.personality == "utility":
            desired_slots[2] = (3, 2 if w >= 10 else (1 if w >= 5 else 0))

        for slot, target_cnt in desired_slots:
            if counts[slot] < target_cnt:
                bp = towers_bp[slot]
                b_cost = bp.effective_build_cost(tr)
                if spendable >= b_cost and p.lumber >= bp.lumber_cost:
                    tile = self._pick_best_tile(p, prefer_central=(slot >= 3))
                    if tile:
                        res = engine.build_tower(p.id, bp.id, tile[0], tile[1])
                        if res["ok"]:
                            return True
                elif slot <= 3 and w >= 4 and b_cost <= spendable * 1.8:
                    return False

        # Priority C: Upgrade existing towers!
        upgrade_candidates = []
        max_m = self.profile["max_mastery"]
        for t in p.towers:
            bp = p.builder.get_tower(t.blueprint_id)
            if not bp:
                continue
            up = bp.upgrade_cost(t.tier, t.mastery, tr)
            if up is None:
                continue
            g_cost, l_cost = up
            if t.tier == 3 and t.mastery >= max_m:
                continue
            if g_cost <= spendable and l_cost <= p.lumber:
                score = bp.slot * 20
                if bp.is_ultimate:
                    score += 80
                if t.tier == 1:
                    score += 45
                elif t.tier == 2:
                    score += 30
                else:
                    score -= t.mastery * 12
                if bp.ability.armor_shred > 0 or bp.ability.slow_pct > 0 or bp.ability.aura_dmg_pct > 0:
                    score += 22
                upgrade_candidates.append((score, g_cost, t))

        if upgrade_candidates:
            upgrade_candidates.sort(key=lambda item: (item[0], -item[1]), reverse=True)
            chosen_tower = upgrade_candidates[0][2]
            res = engine.upgrade_tower(p.id, chosen_tower.id)
            if res["ok"]:
                return True

        # Priority D: If we have lots of spare gold (or danger), add more high-slot towers!
        max_towers = min(48, 7 + w // 2)
        if len(p.towers) < max_towers:
            preferred = [5, 4, 3, 2, 1] if w >= 26 else ([4, 3, 2, 1] if w >= 12 else [3, 2, 1])
            for slot in preferred:
                bp = towers_bp[slot]
                b_cost = bp.effective_build_cost(tr)
                if spendable >= b_cost * 1.15 or (in_danger and p.gold >= b_cost):
                    tile = self._pick_best_tile(p, prefer_central=(slot >= 3))
                    if tile:
                        res = engine.build_tower(p.id, bp.id, tile[0], tile[1])
                        if res["ok"]:
                            return True

        return False
