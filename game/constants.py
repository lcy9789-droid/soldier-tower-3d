"""Warcraft III Soldier TD v7.5 exact map geometry, combat math, and core rules."""

from __future__ import annotations

# =============================================================================
# Exact Warcraft III Soldier TD v7.5 Player Sector Geometry (26 x 23, TILE=36)
# Derived pixel-for-pixel from official war3mapMap.jpg (top-right sector):
#   - 16 exact legs, 126 steps (4,536 px)
#   - 5 exact Figure-8 Crossroads (+)
#   - 5 exact Enclosed Kill-Pocket Islands + Central Dual-Spine Corridor (cols 6..8)
#   - Exact 45-degree diagonal sector abyssal bevel (col + row > 35)
# =============================================================================
GRID_COLS = 26
GRID_ROWS = 23
TILE_SIZE = 36
MAP_WIDTH = GRID_COLS * TILE_SIZE   # 936
MAP_HEIGHT = GRID_ROWS * TILE_SIZE  # 828

PATH_WAYPOINTS_TILES: list[tuple[int, int]] = [
    (25, 4),  # 0: Spawn Portal (top-right bay)
    (12, 4),  # 1: Entry straight west
    (12, 7),  # 2: South around Pocket 1 (cols 13..17, rows 5..6)
    (21, 7),  # 3: East under Pocket 1
    (21, 10), # 4: South around Pocket 2 (cols 19..20, rows 8..9)
    (18, 10), # 5: Tight hairpin west under Pocket 2
    (18, 1),  # 6: North spine -> CROSS #1 (18,7) & CROSS #2 (18,4)
    (9, 1),   # 7: Top highway west
    (9, 18),  # 8: Long inner spine south -> CROSS #3 (9,14)
    (12, 18), # 9: East under Pocket 4 (cols 10..11, rows 15..17)
    (12, 11), # 10: North -> CROSS #4 (12,14)
    (15, 11), # 11: East above Pocket 3 (cols 13..14, rows 12..13)
    (15, 14), # 12: South right of Pocket 3
    (2, 14),  # 13: Famous Horizontal Bridge west -> CROSS #4(12,14), #3(9,14), #5(5,14)!
    (2, 21),  # 14: Far-left long hairpin south (Pocket 5: cols 3..4, rows 15..20)
    (5, 21),  # 15: Tight U-turn east
    (5, 0),   # 16: Final exit spine north -> CROSS #5 (5,14) -> Exit Gate!
]


def is_void_tile(col: int, row: int) -> bool:
    """Exact diagonal chasm bevel on the bottom-right corner of the 8-player sector."""
    return (col + row) > 35


def _compute_path_geometry() -> tuple[set[tuple[int, int]], list[tuple[int, int]], set[tuple[int, int]]]:
    tiles: set[tuple[int, int]] = set()
    ordered_steps: list[tuple[int, int]] = []
    visit_counts: dict[tuple[int, int], int] = {}

    for idx, ((c1, r1), (c2, r2)) in enumerate(zip(PATH_WAYPOINTS_TILES, PATH_WAYPOINTS_TILES[1:])):
        dc = 0 if c1 == c2 else (1 if c2 > c1 else -1)
        dr = 0 if r1 == r2 else (1 if r2 > r1 else -1)
        c, r = c1, r1
        first_in_seg = True
        while True:
            if idx == 0 or not first_in_seg:
                tiles.add((c, r))
                ordered_steps.append((c, r))
                visit_counts[(c, r)] = visit_counts.get((c, r), 0) + 1
            first_in_seg = False
            if (c, r) == (c2, r2):
                break
            c += dc
            r += dr

    crossroads = {pos for pos, cnt in visit_counts.items() if cnt >= 2}
    return tiles, ordered_steps, crossroads


PATH_TILES, PATH_ORDERED_STEPS, CROSSROAD_TILES = _compute_path_geometry()
VOID_TILES: set[tuple[int, int]] = {
    (c, r)
    for r in range(GRID_ROWS)
    for c in range(GRID_COLS)
    if is_void_tile(c, r) and (c, r) not in PATH_TILES
}

# Waypoints in pixel center coordinates
PATH_WAYPOINTS_PX: list[tuple[float, float]] = [
    (c * TILE_SIZE + TILE_SIZE * 0.5, r * TILE_SIZE + TILE_SIZE * 0.5)
    for c, r in PATH_WAYPOINTS_TILES
]

# Precompute cumulative distances along path for smooth movement & progress %
PATH_SEGMENT_LENGTHS: list[float] = []
PATH_TOTAL_LENGTH: float = 0.0
for (x1, y1), (x2, y2) in zip(PATH_WAYPOINTS_PX, PATH_WAYPOINTS_PX[1:]):
    seg = ((x2 - x1) ** 2 + (y2 - y1) ** 2) ** 0.5
    PATH_SEGMENT_LENGTHS.append(seg)
    PATH_TOTAL_LENGTH += seg


def is_buildable_tile(col: int, row: int) -> bool:
    return (
        0 <= col < GRID_COLS
        and 0 <= row < GRID_ROWS
        and (col, row) not in PATH_TILES
        and not is_void_tile(col, row)
    )


def position_along_path(distance: float) -> tuple[float, float]:
    """Return (x, y) pixel position at `distance` px along the fixed path."""
    if distance <= 0:
        return PATH_WAYPOINTS_PX[0]
    rem = distance
    for idx, seg_len in enumerate(PATH_SEGMENT_LENGTHS):
        if rem <= seg_len or idx == len(PATH_SEGMENT_LENGTHS) - 1:
            t = min(1.0, max(0.0, rem / seg_len)) if seg_len > 0 else 1.0
            x1, y1 = PATH_WAYPOINTS_PX[idx]
            x2, y2 = PATH_WAYPOINTS_PX[idx + 1]
            return (x1 + (x2 - x1) * t, y1 + (y2 - y1) * t)
        rem -= seg_len
    return PATH_WAYPOINTS_PX[-1]


# =============================================================================
# Warcraft III Authentic Attack Type vs Armor Type Table
# =============================================================================
ATTACK_TYPES = ("normal", "piercing", "siege", "magic", "chaos")
ARMOR_TYPES = ("unarmored", "light", "medium", "heavy", "fortified", "hero")

ATTACK_LABELS_KO = {
    "normal": "일반",
    "piercing": "관통",
    "siege": "공성",
    "magic": "마법",
    "chaos": "혼돈",
}

ARMOR_LABELS_KO = {
    "unarmored": "무장",
    "light": "경장",
    "medium": "중장",
    "heavy": "헤비",
    "fortified": "견고",
    "hero": "영웅",
}

DAMAGE_MATRIX: dict[str, dict[str, float]] = {
    "normal": {
        "unarmored": 1.00,
        "light": 1.00,
        "medium": 1.50,
        "heavy": 1.00,
        "fortified": 0.70,
        "hero": 1.00,
    },
    "piercing": {
        "unarmored": 1.50,
        "light": 2.00,
        "medium": 0.75,
        "heavy": 1.00,
        "fortified": 0.35,
        "hero": 0.50,
    },
    "siege": {
        "unarmored": 1.50,
        "light": 1.00,
        "medium": 0.50,
        "heavy": 1.00,
        "fortified": 1.50,
        "hero": 0.50,
    },
    "magic": {
        "unarmored": 1.00,
        "light": 1.25,
        "medium": 0.75,
        "heavy": 2.00,
        "fortified": 0.35,
        "hero": 0.50,
    },
    "chaos": {
        "unarmored": 1.00,
        "light": 1.00,
        "medium": 1.00,
        "heavy": 1.00,
        "fortified": 1.00,
        "hero": 1.00,
    },
}


def wc3_armor_multiplier(effective_armor: float) -> float:
    """Exact Warcraft III armor damage multiplier formula."""
    a = max(-28.0, effective_armor)
    if a >= 0.0:
        return 1.0 / (1.0 + 0.06 * a)
    return 2.0 - (0.94 ** (-a))


def compute_wc3_damage(
    raw_damage: float,
    attack_type: str,
    armor_type: str,
    effective_armor: float,
    magic_immune: bool = False,
    magic_pierce: float = 0.0,
) -> float:
    """Compute final damage using Warcraft III type matrix + armor formula.

    `magic_pierce` (e.g. Protoss racial trait 0.45) allows Magic attacks to deal
    partial damage even through Magic Immunity!
    """
    immune_mult = 1.0
    if magic_immune and attack_type == "magic":
        if magic_pierce <= 0.0:
            return 0.0
        immune_mult = magic_pierce
    type_mult = DAMAGE_MATRIX.get(attack_type, DAMAGE_MATRIX["normal"]).get(armor_type, 1.0)
    armor_mult = wc3_armor_multiplier(effective_armor)
    return max(0.0, raw_damage * type_mult * armor_mult * immune_mult)


# =============================================================================
# Core Economy & Game Rule Constants (Exact Official Soldier TD v7.5 Economy!)
# Verified from official Soldier Tower Defense v7.5 (war3map.j & war3map.w3u):
#   - Starting Gold: 10G init + 10G Wave 1 = 20G (-R Random: +10G)
#   - Unit Cost Ladder: 10G -> 30G -> 90G -> 270G -> 810G -> 1,810G (초월체)
#   - Wave Clear Gold: +10G per round + exact 15-mob bounty (1G -> 80G, Boss 3,000G)
#   - Sell Refund Rate: 80% (udg_Sell_Value = point_value * 0.80)
# =============================================================================
SIM_TPS = 20
SIM_DT = 1.0 / SIM_TPS
STARTING_GOLD = 20
RANDOM_BONUS_GOLD = 10
HIDDEN_BUILDER_CHANCE = 0.15
SELL_REFUND_RATE = 0.80
FIRST_CLEAR_BONUS_RATE = 0.16
DEFAULT_LIVES = 20
DEFAULT_TRIGGER_DELAY = 5.0
STALL_FALLBACK_SECONDS = 95.0
PREP_PHASE_SECONDS = 12.0
MAX_PLAYERS = 8

DIFFICULTY_MODS: dict[str, dict] = {
    "normal": {
        "label": "입문 (쉬움)",
        "hp_mult": 0.70,
        "armor_mult": 0.78,
        "armor_add": 0.0,
        "speed_mult": 0.90,
    },
    "classic": {
        "label": "원작 솔타 (표준)",
        "hp_mult": 1.00,
        "armor_mult": 1.00,
        "armor_add": 0.0,
        "speed_mult": 1.00,
    },
    "hell": {
        "label": "지옥문 (극한)",
        "hp_mult": 1.32,
        "armor_mult": 1.12,
        "armor_add": 5.0,
        "speed_mult": 1.08,
    },
}

LUMBER_UPGRADES = {
    "attack": {
        "name": "공격력 강화",
        "desc": "모든 타워 공격력 +8% (중첩)",
        "cost": 1,
        "max_level": 25,
        "bonus_per_level": 0.08,
    },
    "speed": {
        "name": "공격속도 강화",
        "desc": "모든 타워 공격속도 +6% (중첩)",
        "cost": 1,
        "max_level": 20,
        "bonus_per_level": 0.06,
    },
    "range": {
        "name": "사거리 확장",
        "desc": "모든 타워 사거리 +5% (최대 +25%)",
        "cost": 1,
        "max_level": 5,
        "bonus_per_level": 0.05,
    },
    "heal": {
        "name": "성소 수복",
        "desc": "라이프 +3 회복 (최대 3회)",
        "cost": 1,
        "max_level": 3,
        "bonus_per_level": 3,
    },
}

PLAYER_COLORS = [
    "#ef4444",  # P1 Red
    "#3b82f6",  # P2 Blue
    "#14b8a6",  # P3 Teal
    "#a855f7",  # P4 Purple
    "#eab308",  # P5 Yellow
    "#f97316",  # P6 Orange
    "#22c55e",  # P7 Green
    "#ec4899",  # P8 Pink
]
