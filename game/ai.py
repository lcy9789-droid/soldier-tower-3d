"""Veteran Tactical AI Bot Players for Soldier Tower Multiplayer.

AI bots play strictly by the exact same rules, resources, and tower trees as humans:
  - Range-aware & Crossroad-aware Kill-Pocket placement (separating Shared Slow / Armor-Shred
    totems across Front & Bridge crossroads for full-track debuff uptime, clustering DPS inside
    aura rings and Terran bunkers, and keeping long-range snipers in second-row pockets).
  - Disciplined Soldier TD economy ladder (10G -> 30G -> 90G -> 270G -> 810G -> 1,810G+2L)
    without early panic-spamming obsolete tiers or stalling at late-game board caps.
  - Continuous endgame remodeling (selling obsolete T1->T4 towers at standard 80%/95% refund
    to upgrade prime tiles into T5/T6 Ultimates, while preserving 6-hero set resonance).
  - Clear 4-tier skill ladder: Easy < Normal < Hard < Pro.
"""

from __future__ import annotations

import math
import random
from typing import TYPE_CHECKING

from .builders import SHARED_TOWER_BY_ID, TowerBlueprint
from .constants import (
    CROSSROAD_TILES,
    DAMAGE_MATRIX,
    GRID_COLS,
    GRID_ROWS,
    LUMBER_UPGRADES,
    PATH_ORDERED_STEPS,
    PATH_TOTAL_LENGTH,
    TILE_SIZE,
    is_buildable_tile,
)
from .waves import get_wave

if TYPE_CHECKING:
    from .engine import PlayerState, SoldierTDEngine


STEP_PTS: list[tuple[float, float, float]] = [
    (
        c * TILE_SIZE + TILE_SIZE * 0.5,
        r * TILE_SIZE + TILE_SIZE * 0.5,
        1.65 if (c, r) in CROSSROAD_TILES else 1.0,
    )
    for (c, r) in PATH_ORDERED_STEPS
]


def _precompute_tile_metrics() -> dict[tuple[int, int], dict[str, float]]:
    """Precompute multi-range path coverage & Figure-8 Crossroad weights for every buildable tile."""
    r_short2 = 138.0 * 138.0
    r_mid2 = 172.0 * 172.0
    r_long2 = 215.0 * 215.0

    meta: dict[tuple[int, int], dict[str, float]] = {}
    for col in range(GRID_COLS):
        for row in range(GRID_ROWS):
            if not is_buildable_tile(col, row):
                continue
            tx = col * TILE_SIZE + TILE_SIZE * 0.5
            ty = row * TILE_SIZE + TILE_SIZE * 0.5
            s_cov = 0.0
            m_cov = 0.0
            l_cov = 0.0
            for px, py, w_cross in STEP_PTS:
                d2 = (tx - px) ** 2 + (ty - py) ** 2
                if d2 <= r_short2:
                    s_cov += 1.35 * w_cross
                if d2 <= r_mid2:
                    m_cov += 1.10 * w_cross
                if d2 <= r_long2:
                    l_cov += 0.90 * w_cross
            meta[(col, row)] = {
                "x": tx,
                "y": ty,
                "short": s_cov,
                "mid": m_cov,
                "long": l_cov,
                "base": s_cov * 0.55 + m_cov * 0.35 + l_cov * 0.10,
            }
    return meta


TILE_META = _precompute_tile_metrics()
ALL_BUILDABLE_TILES = sorted(TILE_META.keys(), key=lambda rc: TILE_META[rc]["base"], reverse=True)


DIFFICULTY_PROFILES = {
    "easy": {
        "decision_interval": 1.65,
        "efficiency": 0.56,
        "top_k": 32,
        "use_bonus": False,
        "bonus_min_combat_gold": 99999,
        "remodel_max_victim_slot": 0,
        "max_ults": 0,
        "max_slot": 3,
        "board_cap": 18,
        "desired_slow": (0, 1, 1),
        "desired_shred": (0, 0, 1),
        "synergy_aware": False,
        "smart_modes": False,
    },
    "normal": {
        "decision_interval": 0.90,
        "efficiency": 0.84,
        "top_k": 12,
        "use_bonus": True,
        "bonus_min_combat_gold": 850,
        "remodel_max_victim_slot": 2,
        "max_ults": 2,
        "max_slot": 5,
        "board_cap": 30,
        "desired_slow": (1, 2, 2),
        "desired_shred": (1, 2, 2),
        "synergy_aware": False,
        "smart_modes": False,
    },
    "hard": {
        "decision_interval": 0.38,
        "efficiency": 0.97,
        "top_k": 4,
        "use_bonus": True,
        "bonus_min_combat_gold": 480,
        "remodel_max_victim_slot": 3,
        "max_ults": 8,
        "max_slot": 6,
        "board_cap": 42,
        "desired_slow": (1, 2, 3),
        "desired_shred": (1, 2, 3),
        "synergy_aware": True,
        "smart_modes": True,
    },
    "pro": {
        "decision_interval": 0.18,
        "efficiency": 1.00,
        "top_k": 1,
        "use_bonus": True,
        "bonus_min_combat_gold": 440,
        "remodel_max_victim_slot": 4,
        "max_ults": 16,
        "max_slot": 6,
        "board_cap": 46,
        "desired_slow": (1, 2, 3),
        "desired_shred": (1, 2, 3),
        "synergy_aware": True,
        "smart_modes": True,
    },
}


class SoldierTDAI:
    """Autonomous Soldier TD rival with veteran positioning, remodeling, and wave-counter tactics."""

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
        self.timer = self.rng.uniform(0.08, 0.35)

    def update(self, engine: SoldierTDEngine, p: PlayerState, dt: float) -> None:
        self.timer -= dt
        if self.timer > 0.0:
            return
        self.timer = self.profile["decision_interval"] * self.rng.uniform(0.88, 1.12)

        if self.rng.random() > self.profile["efficiency"]:
            return

        w = max(1, engine.global_wave)
        builder = p.builder
        towers_bp = {bp.slot: bp for bp in builder.towers}

        # 1. Focus-fire dangerous runners, bosses, or safe Bonus Goblins!
        self._update_focus(p)

        # 2. Summon Bonus Golden Goblin ONLY between waves / end of wave once real midgame DPS (>=380G) is online!
        combat_gold_now = sum(t.invested_gold for t in p.towers if not t.blueprint_id.startswith("common_"))
        spawning_rem = sum(sp.remaining for sp in p.spawners)
        non_bonus_cnt = sum(1 for c in p.creeps if c.alive and not c.is_bonus)
        if (
            self.profile["use_bonus"]
            and engine.global_wave >= p.bonus_next_wave
            and combat_gold_now >= self.profile["bonus_min_combat_gold"]
            and p.stacked_wave_count() <= 1
            and spawning_rem == 0
            and non_bonus_cnt <= 3
            and not any(c.is_bonus for c in p.creeps)
        ):
            if engine.summon_bonus_unit(p.id).get("ok"):
                self._update_focus(p)

        # 3. Spend Lumber smartly (Heal at <=14 HP, reserve 2L for T6 Ultimate when ready, invest all surplus!)
        self._spend_lumber(engine, p, w, towers_bp)

        # 4. Build & Remodel up to 3 actions per tick so rich late-game turns spend cleanly
        max_acts = 3 if self.difficulty in ("hard", "pro") else 2
        for _ in range(max_acts):
            if not self._take_economy_action(engine, p, w, towers_bp):
                break

        # 5. Configure veteran target modes (weak execute finishers, boss/strong heavy hitters)
        if self.profile["smart_modes"]:
            self._assign_target_modes(engine, p, towers_bp)

    # -------------------------------------------------------------------------
    # Focus Fire & Target Mode Micro
    # -------------------------------------------------------------------------
    def _update_focus(self, p: PlayerState) -> None:
        if not p.creeps:
            return
        alive_creeps = [c for c in p.creeps if c.alive]
        if not alive_creeps:
            return

        regular_creeps = [c for c in alive_creeps if not c.is_bonus]

        # Priority 1: Near-leak emergency runner past 68% of the maze!
        if regular_creeps:
            danger_dist = PATH_TOTAL_LENGTH * 0.68
            runners = [c for c in regular_creeps if c.dist >= danger_dist]
            if runners:
                runners.sort(key=lambda c: c.dist, reverse=True)
                p.focus_creep_id = runners[0].id
                return

        # Priority 2: Boss units (lethal life cost if ignored!)
        bosses = [c for c in regular_creeps if c.is_boss]
        if bosses:
            bosses.sort(key=lambda c: c.dist, reverse=True)
            p.focus_creep_id = bosses[0].id
            return

        # Priority 3: Bonus Golden Goblin ONLY when regular wave is sparse (never ignore a live wave!)
        goblins = [c for c in alive_creeps if c.is_bonus]
        if goblins and len(regular_creeps) <= 4:
            goblins.sort(key=lambda c: c.dist, reverse=True)
            p.focus_creep_id = goblins[0].id
            return

        # Otherwise clear any stale goblin focus so towers focus frontline wave creeps normally!
        if p.focus_creep_id is not None and any(c.id == p.focus_creep_id and c.is_bonus for c in goblins):
            p.focus_creep_id = None

    def _assign_target_modes(self, engine: SoldierTDEngine, p: PlayerState, towers_bp: dict[int, TowerBlueprint]) -> None:
        tr = p.builder.trait
        has_execute = tr.execute_threshold > 0.0
        for idx, t in enumerate(p.towers):
            bp = p.builder.get_tower(t.blueprint_id)
            if not bp or bp.is_shared:
                continue
            desired = "first"
            if has_execute and bp.slot >= 3 and (t.id % 3 == 0):
                desired = "weak"
            elif bp.slot >= 5 and bp.ability.splash_radius <= 0.0 and (t.id % 3 == 1):
                desired = "boss" if any(c.is_boss for c in p.creeps) else "strong"
            if t.target_mode != desired:
                engine.set_tower_target_mode(p.id, t.id, desired)

    # -------------------------------------------------------------------------
    # Smart Lumber Allocation
    # -------------------------------------------------------------------------
    def _spend_lumber(
        self,
        engine: SoldierTDEngine,
        p: PlayerState,
        w: int,
        towers_bp: dict[int, TowerBlueprint],
    ) -> None:
        while p.lumber > 0:
            heal_spec = LUMBER_UPGRADES["heal"]
            heal_thresh = 9 if self.difficulty == "easy" else 14
            if (
                p.lives <= heal_thresh
                and p.lumber >= heal_spec["cost"]
                and p.lumber_upgrades["heal"] < heal_spec["max_level"]
            ):
                if engine.buy_lumber_upgrade(p.id, "heal").get("ok"):
                    continue
                break

            ult_bp = towers_bp[6]
            ult_cost = ult_bp.effective_build_cost(p.builder.trait)
            ult_count = sum(1 for t in p.towers if t.blueprint_id == ult_bp.id)
            wave_ult_goal = 0 if w < 25 else (1 if w < 38 else (2 if w < 48 else (4 if w < 60 else self.profile["max_ults"])))
            want_ult = min(self.profile["max_ults"], wave_ult_goal)

            # Hold 2 Lumber ONLY when we are actively approaching our next Ultimate purchase;
            # any Lumber above 2 (or after reaching ult cap) goes immediately into global stats!
            near_ult_gold = (p.gold >= ult_cost * 0.42) or (w >= 42 and ult_count < want_ult)
            reserve = 2 if (w >= 25 and ult_count < want_ult and near_ult_gold) else 0
            if p.lumber <= reserve:
                break

            # Priority: Range (up to Lv5 = +25% Kill-Pocket coverage!) -> Attack (+9%) -> Speed (+7%)
            rng_lvl = p.lumber_upgrades.get("range", 0)
            atk_lvl = p.lumber_upgrades.get("attack", 0)
            spd_lvl = p.lumber_upgrades.get("speed", 0)
            rng_cap = 5 if self.difficulty in ("hard", "pro") else (3 if self.difficulty == "normal" else 1)

            picked = None
            if rng_lvl < rng_cap and (atk_lvl >= rng_lvl or self.difficulty in ("hard", "pro")):
                picked = "range"
            elif atk_lvl <= spd_lvl + 2 and atk_lvl < LUMBER_UPGRADES["attack"]["max_level"]:
                picked = "attack"
            elif spd_lvl < LUMBER_UPGRADES["speed"]["max_level"]:
                picked = "speed"
            elif atk_lvl < LUMBER_UPGRADES["attack"]["max_level"]:
                picked = "attack"

            if not picked or not engine.buy_lumber_upgrade(p.id, picked).get("ok"):
                break

    # -------------------------------------------------------------------------
    # Range-Aware & Synergy-Aware Strategic Tile Picker
    # -------------------------------------------------------------------------
    def _pick_strategic_tile(self, p: PlayerState, bp: TowerBlueprint) -> tuple[int, int] | None:
        occupied = {(t.col, t.row) for t in p.towers}
        free_tiles = [rc for rc in ALL_BUILDABLE_TILES if rc not in occupied]
        if not free_tiles:
            return None

        if not self.profile["synergy_aware"]:
            top_k = min(len(free_tiles), self.profile["top_k"])
            return self.rng.choice(free_tiles[:top_k])

        tr = p.builder.trait
        st = bp.effective_stats(tr)
        ab = st["ability"]
        eff_rng = st["range"] * p.global_range_mult()

        same_towers = [(t.x, t.y) for t in p.towers if t.blueprint_id == bp.id]
        aura_sources: list[tuple[float, float, float]] = []
        high_dps_towers: list[tuple[float, float]] = []
        all_coords = {(t.col, t.row) for t in p.towers}

        for t in p.towers:
            t_bp = p.builder.get_tower(t.blueprint_id)
            if not t_bp:
                continue
            t_ab = t_bp.effective_stats(tr)["ability"]
            if t_ab.aura_range > 0 and (t_ab.aura_dmg_pct > 0 or t_ab.aura_spd_pct > 0):
                aura_sources.append((t.x, t.y, t_ab.aura_range * t_ab.aura_range))
            if not t_bp.is_shared and t_bp.slot >= 4:
                high_dps_towers.append((t.x, t.y))

        is_aura_buffer = ab.aura_range > 0 and (ab.aura_dmg_pct > 0 or ab.aura_spd_pct > 0)
        aura_r2 = ab.aura_range * ab.aura_range if is_aura_buffer else 0.0
        eff_r2 = max(125.0, eff_rng) ** 2

        scored: list[tuple[float, int, int]] = []
        for col, row in free_tiles:
            m = TILE_META[(col, row)]
            tx, ty = m["x"], m["y"]

            # Exact path-time & crossroad coverage at THIS tower's true effective range!
            exact_cov = 0.0
            for px, py, w_cross in STEP_PTS:
                if (tx - px) ** 2 + (ty - py) ** 2 <= eff_r2:
                    exact_cov += w_cross
            score = exact_cov * 1.45
            if eff_rng >= 190.0 and not bp.is_shared and not is_aura_buffer:
                # Mild tie-breaker: long-range snipers leave ultra-tight inner crossroads open for short/aura totems
                score -= m["short"] * 0.07

            # Spread shared Slow, shared Armor-Shred, and duplicate Aura towers across separate Kill-Pockets!
            if (bp.is_shared or is_aura_buffer) and same_towers:
                for sx, sy in same_towers:
                    d2 = (tx - sx) ** 2 + (ty - sy) ** 2
                    if d2 < 150.0 * 150.0:
                        score -= 36.0
                    elif d2 < 210.0 * 210.0:
                        score -= 12.0

            # Terran Bunker adjacency bonus (+8% per adjacent tower up to 4)
            if not bp.is_shared and tr.adjacent_dmg_per_tower > 0.0:
                adj = 0
                for dc in (-1, 0, 1):
                    for dr in (-1, 0, 1):
                        if (dc or dr) and (col + dc, row + dr) in all_coords:
                            adj += 1
                score += min(4, adj) * 5.2

            # Group high-tier DPS towers inside active friendly buff auras
            if not bp.is_shared and bp.slot >= 3 and aura_sources:
                for ax, ay, ar2 in aura_sources:
                    if (tx - ax) ** 2 + (ty - ay) ** 2 <= ar2:
                        score += 9.5
                        break

            # Place new Aura buffer towers where they buff existing T4/T5/T6 carries
            if is_aura_buffer and high_dps_towers:
                covered = sum(1 for hx, hy in high_dps_towers if (tx - hx) ** 2 + (ty - hy) ** 2 <= aura_r2)
                score += min(5, covered) * 4.2

            scored.append((score, col, row))

        scored.sort(key=lambda item: item[0], reverse=True)
        top_k = min(len(scored), self.profile["top_k"])
        _, c_pick, r_pick = self.rng.choice(scored[:top_k])
        return (c_pick, r_pick)

    # -------------------------------------------------------------------------
    # Wave-Counter & Remodeling Economy Engine
    # -------------------------------------------------------------------------
    def _upcoming_wave_profile(self, w: int) -> tuple[bool, bool, list[str]]:
        """Check current + next 3 waves for Air, Magic Immune, and armor types."""
        air_soon = False
        immune_soon = False
        armors: list[str] = []
        for wn in range(max(1, w), min(75, w + 3) + 1):
            wd = get_wave(wn)
            if wd.is_air:
                air_soon = True
            if wd.is_magic_immune:
                immune_soon = True
            armors.append(wd.armor_type)
        return air_soon, immune_soon, armors

    def _anti_air_gold_share(self, p: PlayerState) -> float:
        tot = 0
        air_g = 0
        for t in p.towers:
            bp = p.builder.get_tower(t.blueprint_id)
            if not bp or bp.is_shared:
                continue
            tot += t.invested_gold
            if bp.can_hit_air:
                air_g += t.invested_gold
        return 1.0 if tot == 0 else (air_g / float(tot))

    def _remodel_victim_for(
        self,
        engine: SoldierTDEngine,
        p: PlayerState,
        target_slot: int,
        target_cost: int,
        counts: dict[int, int],
        force_space: bool = False,
    ) -> bool:
        """Sell an obsolete lower-tier tower (protecting 6-hero set resonance!) to fund or make space for a higher tier."""
        max_victim = self.profile["remodel_max_victim_slot"]
        if max_victim <= 0 or target_slot <= 3:
            return False

        preserve_unique = p.builder.trait.unique_tower_dmg_bonus > 0.0
        refund_rate = p.sell_refund_rate()
        allowed_max_slot = min(max_victim, target_slot - 1)
        # Only remodel T4 (270G) once board is reasonably populated or upgrading into T6 Ultimate
        if allowed_max_slot >= 4 and len(p.towers) < 28 and target_slot < 6:
            allowed_max_slot = 3

        candidates = []
        for t in p.towers:
            bp = p.builder.get_tower(t.blueprint_id)
            if not bp or bp.is_shared or bp.slot > allowed_max_slot:
                continue
            if preserve_unique and counts.get(bp.slot, 0) <= 1:
                continue
            # Avoid selling dedicated aura buffers (slot 3/4) until board is tight unless replacing with T6
            has_buff_aura = bp.ability.aura_dmg_pct > 0 or bp.ability.aura_spd_pct > 0
            if has_buff_aura and counts.get(bp.slot, 0) <= 2 and len(p.towers) < self.profile["board_cap"] - 2:
                continue
            m = TILE_META.get((t.col, t.row))
            tile_val = m["base"] if m else 10.0
            refund = int(round(t.invested_gold * refund_rate))
            # Prefer vacating prime central tiles occupied by the cheapest slot first!
            priority = (5 - bp.slot) * 25.0 + (tile_val * 0.35 if force_space else -tile_val * 0.1)
            candidates.append((priority, refund, t, bp.slot))

        if not candidates:
            return False
        candidates.sort(key=lambda x: x[0], reverse=True)
        _, best_refund, victim, v_slot = candidates[0]
        if force_space or (p.gold + best_refund >= target_cost):
            if engine.sell_tower(p.id, victim.id).get("ok"):
                counts[v_slot] = max(0, counts.get(v_slot, 1) - 1)
                return True
        return False

    def _try_build(self, engine: SoldierTDEngine, p: PlayerState, bp: TowerBlueprint) -> bool:
        cost = bp.effective_build_cost(p.builder.trait)
        if p.gold < cost or p.lumber < bp.lumber_cost:
            return False
        tile = self._pick_strategic_tile(p, bp)
        if not tile:
            return False
        return bool(engine.build_tower(p.id, bp.id, tile[0], tile[1]).get("ok"))

    def _pick_best_combat_slot(
        self,
        p: PlayerState,
        w: int,
        combat_gold: int,
        towers_bp: dict[int, TowerBlueprint],
        counts: dict[int, int],
        emergency: bool,
    ) -> int:
        tr = p.builder.trait
        max_slot = self.profile["max_slot"]
        air_soon, immune_soon, upcoming_armors = self._upcoming_wave_profile(w)
        air_share = self._anti_air_gold_share(p)
        air_gold = sum(
            t.invested_gold
            for t in p.towers
            if (bp0 := p.builder.get_tower(t.blueprint_id)) and not bp0.is_shared and bp0.can_hit_air
        )
        need_air = (air_soon and air_share < 0.50 and air_gold < 520) or (air_share < 0.40)

        # Hidden Heroes (+10% global dmg per distinct hero 1..6): complete missing set pieces as soon as affordable!
        if self.profile["synergy_aware"] and tr.unique_tower_dmg_bonus > 0.0:
            for s, req_cg in ((1, 0), (2, 20), (3, 95), (4, 480), (5, 1400)):
                if s <= max_slot and counts[s] == 0 and combat_gold >= req_cg:
                    if not (need_air and not towers_bp[s].can_hit_air):
                        return s

        # Maintain 1-2 faction Aura support towers (e.g., T3/T4 speed or damage aura) once baseline DPS exists
        if self.profile["synergy_aware"] and combat_gold >= 160:
            for s in (3, 4):
                if s <= max_slot and combat_gold >= (160 if s == 3 else 620):
                    ab = towers_bp[s].ability
                    if (ab.aura_dmg_pct > 0 or ab.aura_spd_pct > 0) and counts[s] < (1 if combat_gold < 1300 else 2):
                        if not (need_air and not towers_bp[s].can_hit_air):
                            return s

        # Invested-combat-gold driven tier progression (smoothly scales through 3-4x T3 before saving 270G in 8P PvP!)
        t3_ab = towers_bp[3].ability
        t3_is_aura = t3_ab.aura_dmg_pct > 0 or t3_ab.aura_spd_pct > 0
        t3_phase_cap = 410 if (t3_is_aura and counts[3] >= 3) else 490

        if combat_gold < 35:
            candidates = [2] if (counts[1] >= 3 or p.gold >= towers_bp[2].effective_build_cost(tr)) else [1]
        elif combat_gold < 120:
            candidates = [2] if (counts[1] >= 3 or p.gold >= 22) else [1, 2]
        elif combat_gold < t3_phase_cap:
            candidates = [3]
        elif combat_gold < 1550:
            candidates = [4]
        else:
            candidates = [5] if max_slot >= 5 else [max_slot]

        # PvP wave-stacking response: if currently wave-stacked (>=2 active waves) and short of saving 270G/810G,
        # deploy an immediate T3/T4 reinforcement so we keep clearing overlaps!
        stacked_now = p.stacked_wave_count() >= 2
        if (stacked_now and len(p.creeps) >= 14) or (emergency and p.lives <= 12):
            top_s = min(max_slot, candidates[0])
            top_cost = towers_bp[top_s].effective_build_cost(tr)
            if p.gold < top_cost * 0.72 and top_s >= 4:
                step_down = top_s - 1
                if not (step_down == 3 and t3_is_aura and counts[3] >= 4):
                    if p.gold >= towers_bp[step_down].effective_build_cost(tr):
                        candidates = [step_down]

        # Multi-type factions can also include adjacent counter-armor slot when rich enough
        if self.profile["synergy_aware"] and tr.is_multi_type and combat_gold >= 360:
            base_s = min(max_slot, candidates[0])
            if base_s == 4 and counts[3] < 4:
                candidates = [4, 3]
            elif base_s == 5 and counts[4] < 5 and p.gold < towers_bp[5].effective_build_cost(tr):
                pass

        candidates = [min(max_slot, s) for s in candidates]

        best_slot = candidates[0]
        best_val = -1e9
        for s in candidates:
            bp = towers_bp[s]
            if need_air and not bp.can_hit_air:
                continue
            val = s * 12.0
            if self.profile["synergy_aware"] and tr.is_multi_type and upcoming_armors:
                mult_sum = 0.0
                for arm in upcoming_armors:
                    m = DAMAGE_MATRIX.get(bp.attack_type, DAMAGE_MATRIX["normal"]).get(arm, 1.0)
                    if immune_soon and bp.attack_type == "magic" and tr.magic_pierce <= 0.0:
                        m *= 0.35
                    mult_sum += m
                val += (mult_sum / len(upcoming_armors)) * 15.0
            if val > best_val:
                best_val = val
                best_slot = s

        # Fallback if the chosen slot is ground-only right before/during an air wave!
        if need_air and not towers_bp[best_slot].can_hit_air:
            # Once we already have >= 450G of anti-air towers (e.g. 4x T3 + T1/T2), allow building T4 ground carries
            # or save straight for T5 (810G) once combat_gold >= 850!
            air_gold = sum(
                t.invested_gold
                for t in p.towers
                if (bp0 := p.builder.get_tower(t.blueprint_id)) and not bp0.is_shared and bp0.can_hit_air
            )
            if air_gold >= 480 and combat_gold >= 780 and max_slot >= 5:
                return 5
            for s in (3, 4, 5, 2, 1):
                if 1 <= s <= max_slot and towers_bp[s].can_hit_air:
                    if s == 5 and combat_gold < 780:
                        continue
                    return s
        return best_slot

    def _take_economy_action(
        self,
        engine: SoldierTDEngine,
        p: PlayerState,
        w: int,
        towers_bp: dict[int, TowerBlueprint],
    ) -> bool:
        counts = {slot: 0 for slot in range(1, 7)}
        slow_cnt = 0
        shred_cnt = 0
        combat_gold = 0
        for t in p.towers:
            if t.blueprint_id == "common_slow":
                slow_cnt += 1
            elif t.blueprint_id == "common_shred":
                shred_cnt += 1
            else:
                combat_gold += t.invested_gold
                bp = p.builder.get_tower(t.blueprint_id)
                if bp and bp.slot in counts:
                    counts[bp.slot] += 1

        tr = p.builder.trait
        combat_towers = sum(counts.values())
        # Detect genuine leak danger (creeps pushing past 68% of maze OR multiple stacked waves with low lives)
        deepest = max((c.dist for c in p.creeps if c.alive and not c.is_bonus), default=0.0)
        emergency = (
            (deepest >= PATH_TOTAL_LENGTH * 0.68 and len(p.creeps) >= 6)
            or (p.lives <= 12 and p.stacked_wave_count() >= 2)
            or combat_towers == 0
        )

        # 1. Early Combat Baseline: secure >= 100G of combat towers BEFORE diverting gold to utility totems!
        if combat_gold < 100:
            s_early = self._pick_best_combat_slot(p, w, combat_gold, towers_bp, counts, emergency)
            return self._try_build(engine, p, towers_bp[s_early])

        # 2. Shared Utility Units gated by actual combat_gold so utilities never starve early W8-14 DPS!
        slow_bp = SHARED_TOWER_BY_ID["common_slow"]
        shred_bp = SHARED_TOWER_BY_ID["common_shred"]
        d_slow_cfg = self.profile["desired_slow"]
        d_shred_cfg = self.profile["desired_shred"]
        want_slow = 0 if combat_gold < 165 else (d_slow_cfg[0] if combat_gold < 950 else (d_slow_cfg[1] if combat_gold < 3200 else d_slow_cfg[2]))
        want_shred = 0 if combat_gold < 440 else (d_shred_cfg[0] if combat_gold < 1250 else (d_shred_cfg[1] if combat_gold < 3600 else d_shred_cfg[2]))

        if slow_cnt < want_slow:
            if p.gold >= slow_bp.cost:
                return self._try_build(engine, p, slow_bp)
            if not emergency and p.stacked_wave_count() <= 1:
                return False

        if shred_cnt < want_shred:
            if p.gold >= shred_bp.cost:
                return self._try_build(engine, p, shred_bp)
            if not emergency and p.stacked_wave_count() <= 1 and p.gold >= 40:
                return False

        # 3. Ultimate Tower (Slot 6: 1,810G + 2 Lumber) — save past 810G T5 once >=2 T5 carries are online!
        ult_bp = towers_bp[6]
        ult_cost = ult_bp.effective_build_cost(tr)
        if (
            self.profile["max_ults"] > counts[6]
            and combat_gold >= 1500
            and p.lumber >= ult_bp.lumber_cost
        ):
            if len(p.towers) >= self.profile["board_cap"] and p.gold >= ult_cost * 0.78:
                self._remodel_victim_for(engine, p, 6, ult_cost, counts, force_space=True)
            elif p.gold < ult_cost and p.gold >= ult_cost * 0.74:
                self._remodel_victim_for(engine, p, 6, ult_cost, counts, force_space=False)

            if p.gold >= ult_cost:
                return self._try_build(engine, p, ult_bp)
            # Key fix: once we already own >=2 T5 carries (or p.gold >= 52% of ult_cost) and board is safe,
            # save gold up to 1,810G instead of draining 810G into another T5!
            if not emergency and p.stacked_wave_count() <= 1 and (counts[5] >= 2 or p.gold >= ult_cost * 0.52):
                return False

        # 4. Main Combat Tower Progression & Endgame Remodeling (T1 -> T2 -> T3 -> T4 -> T5)
        target_slot = self._pick_best_combat_slot(p, w, combat_gold, towers_bp, counts, emergency)
        target_bp = towers_bp[target_slot]
        target_cost = target_bp.effective_build_cost(tr)

        at_cap = len(p.towers) >= self.profile["board_cap"]
        if at_cap:
            if target_slot >= 4 and p.gold >= target_cost * 0.72:
                if self._remodel_victim_for(engine, p, target_slot, target_cost, counts, force_space=True):
                    return self._try_build(engine, p, target_bp)
            return False

        # Use 80%/95% sell-remodeling to bridge the final 38% of T4 (270G) or T5 (810G) without freezing in PvP!
        if p.gold < target_cost and target_slot >= 4 and p.gold >= target_cost * 0.60:
            self._remodel_victim_for(engine, p, target_slot, target_cost, counts, force_space=False)

        if p.gold >= target_cost:
            if w >= 28 and len(p.towers) >= 30 and target_slot >= 5:
                self._remodel_victim_for(engine, p, target_slot, target_cost, counts, force_space=True)
            return self._try_build(engine, p, target_bp)

        return False
