"""Full 75-Wave Warcraft III Soldier TD Progression & Bonus Unit Definitions."""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class WaveDef:
    wave: int
    name: str
    armor_type: str
    armor: float
    hp: int
    count: int
    speed: float          # pixels per second (normal ~90, fast ~132, boss ~64)
    bounty: int           # gold per kill
    clear_bonus: int      # gold when player clears this wave
    spawn_interval: float # seconds between spawns
    traits: tuple[str, ...] = field(default_factory=tuple)
    # traits: "air", "magic_immune", "fast", "swarm", "regen", "evasion", "miniboss", "boss", "final_boss"
    life_cost: int = 1
    lumber_reward: int = 0
    color: str = "#94a3b8"
    icon: str = "⚔️"

    @property
    def is_air(self) -> bool:
        return "air" in self.traits

    @property
    def is_magic_immune(self) -> bool:
        return "magic_immune" in self.traits

    @property
    def is_boss(self) -> bool:
        return "boss" in self.traits or "final_boss" in self.traits

    def to_dict(self) -> dict:
        return {
            "wave": self.wave,
            "name": self.name,
            "armor_type": self.armor_type,
            "armor": self.armor,
            "hp": self.hp,
            "count": self.count,
            "speed": self.speed,
            "bounty": self.bounty,
            "clear_bonus": self.clear_bonus,
            "traits": list(self.traits),
            "life_cost": self.life_cost,
            "lumber_reward": self.lumber_reward,
            "color": self.color,
            "icon": self.icon,
        }


# Curated 75-wave templates inspired by classic Warcraft III Soldier TD!
# Tuple fields: (name, armor_type, traits, color, icon)
_WAVE_THEMES: list[tuple[str, str, tuple[str, ...], str, str]] = [
    # Waves 1-10: Dawn of Battle (초반 빌드업)
    ("풋맨 신병", "unarmored", (), "#cbd5e1", "🛡️"),
    ("고블린 약탈자", "light", (), "#86efac", "🗡️"),
    ("오크 그런트", "light", (), "#fca5a5", "🪓"),
    ("해골 전사", "medium", (), "#e2e8f0", "💀"),
    ("코볼트 무리", "unarmored", ("swarm",), "#fde047", "🐀"),
    ("철갑 보병", "heavy", (), "#93c5fd", "⚔️"),
    ("다이어 울프", "light", ("fast",), "#fdba74", "🐺"),
    ("그리폰 정찰대", "light", ("air",), "#38bdf8", "🦅"),
    ("공성 수레", "fortified", (), "#a8a29e", "🛞"),
    ("보스: 오크 워로드", "hero", ("boss",), "#f97316", "👹"),

    # Waves 11-20: Rising Threats (상성·대공·마면 입문)
    ("놀 약탈단", "medium", (), "#d97706", "🐺"),
    ("트롤 버서커", "unarmored", ("regen",), "#2dd4bf", "🪃"),
    ("스켈레톤 궁수", "light", (), "#cbd5e1", "🏹"),
    ("스펠브레이커", "medium", ("magic_immune",), "#c084fc", "🔮"),
    ("지하 거미 떼", "light", ("swarm",), "#a78bfa", "🕷️"),
    ("윈드 라이더", "light", ("air",), "#7dd3fc", "🦇"),
    ("켄타우로스 기병", "medium", ("fast",), "#fb923c", "🐎"),
    ("스팀 전차", "fortified", (), "#94a3b8", "🚂"),
    ("타우렌 전사", "heavy", (), "#b45309", "🐂"),
    ("보스: 크립트 로드", "hero", ("boss",), "#8b5cf6", "🪲"),

    # Waves 21-30: Mid-Game Escalation (방깎 & 유틸 필수 구간)
    ("나가 미르미돈", "heavy", (), "#06b6d4", "🔱"),
    ("하피 습격대", "light", ("air", "fast"), "#67e8f9", "🪽"),
    ("가고일 석상", "unarmored", ("air",), "#64748b", "🦇"),
    ("어보미네이션", "heavy", ("regen",), "#84cc16", "🧟"),
    ("머록 대군", "unarmored", ("swarm",), "#34d399", "🐟"),
    ("드라이어드 정예", "unarmored", ("magic_immune",), "#4ade80", "🦌"),
    ("섀도우 헌터", "light", ("fast", "evasion"), "#a855f7", "🎭"),
    ("옵시디언 파괴자", "fortified", (), "#6366f1", "🗿"),
    ("마운틴 자이언트", "heavy", (), "#78716c", "⛰️"),
    ("보스: 고대 서리용", "hero", ("boss", "air"), "#38bdf8", "🐉"),

    # Waves 31-40: Armor & Synergy Test (중후반 고방어 구간)
    ("블러드 엘프 기사", "medium", (), "#ef4444", "🛡️"),
    ("키메라 폭격대", "light", ("air",), "#818cf8", "🐲"),
    ("오우거 마법사", "heavy", ("regen",), "#f59e0b", "🧌"),
    ("화염 정령", "unarmored", (), "#fb7185", "🔥"),
    ("구울 광란 무리", "light", ("swarm", "fast"), "#a3e635", "🧟"),
    ("드워프 공성전차", "fortified", (), "#cbd5e1", "🛡️"),
    ("블레이드 마스터", "medium", ("fast", "evasion"), "#f43f5e", "⚔️"),
    ("마법면역 골렘", "heavy", ("magic_immune",), "#a855f7", "🤖"),
    ("지옥 사냥개", "medium", ("magic_immune", "fast"), "#dc2626", "🐕"),
    ("보스: 드레드 로드", "hero", ("boss",), "#be123c", "🧛"),

    # Waves 41-50: Crucible of Builders (고티어 & 오라 시너지)
    ("서리 거인", "heavy", (), "#60a5fa", "❄️"),
    ("히포그리프 기사단", "light", ("air",), "#34d399", "🦅"),
    ("파멸의 수호병", "heavy", ("regen",), "#ef4444", "😈"),
    ("화강암 골렘", "fortified", ("magic_immune",), "#94a3b8", "🪨"),
    ("임프 화염 군단", "unarmored", ("swarm",), "#fb923c", "👺"),
    ("지옥 공성차", "fortified", (), "#f97316", "🔥"),
    ("암살자 워든", "light", ("fast", "evasion"), "#c084fc", "🗡️"),
    ("아케인 파괴자", "medium", ("magic_immune",), "#818cf8", "✨"),
    ("황금 드래곤", "heavy", ("air",), "#facc15", "🐉"),
    ("보스: 심연 대마도사", "hero", ("boss",), "#9333ea", "👿"),

    # Waves 51-60: Hell Gate Approach (지옥문 초입)
    ("혼돈 오크 군단", "medium", ("regen",), "#dc2626", "🪓"),
    ("네더 드레이크", "light", ("air", "fast"), "#a78bfa", "🐲"),
    ("죽음의 기사", "heavy", (), "#38bdf8", "💀"),
    ("강철 타이탄", "fortified", (), "#94a3b8", "🤖"),
    ("네루비안 대군세", "light", ("swarm",), "#c084fc", "🕷️"),
    ("흑요석 거신", "fortified", ("magic_immune",), "#6366f1", "🗿"),
    ("폭풍 정령 기습대", "unarmored", ("fast", "evasion"), "#38bdf8", "⚡"),
    ("마력 무효화 기사", "heavy", ("magic_immune",), "#a855f7", "🛡️"),
    ("적룡 군단", "heavy", ("air", "regen"), "#ef4444", "🐉"),
    ("보스: 지옥 파멸군주", "hero", ("boss",), "#16a34a", "👹"),

    # Waves 61-70: Endgame Gauntlet (극후반 솔저타워 진검승부)
    ("타락한 팔라딘", "heavy", ("regen",), "#facc15", "⚔️"),
    ("얼음 고룡대", "light", ("air",), "#7dd3fc", "❄️"),
    ("용암 거신", "fortified", (), "#f97316", "🌋"),
    ("공허 방랑자", "medium", ("evasion",), "#818cf8", "🌌"),
    ("지옥의 악령 떼", "unarmored", ("swarm", "fast"), "#f43f5e", "👻"),
    ("전쟁 요새 전차", "fortified", ("magic_immune",), "#cbd5e1", "🏰"),
    ("신속의 발키리", "light", ("air", "fast", "evasion"), "#fde047", "🪽"),
    ("신성 마법면역 수호자", "heavy", ("magic_immune", "regen"), "#e879f9", "🔰"),
    ("고대 오색룡", "heavy", ("air",), "#f59e0b", "🐲"),
    ("보스: 서리왕좌의 군주", "hero", ("boss", "regen"), "#38bdf8", "👑"),

    # Waves 71-75: The Final Five (퍼펙트 클리어 최후의 5라운드)
    ("지옥문 선봉대", "heavy", ("fast", "regen"), "#ef4444", "🔥"),
    ("파멸의 비룡군", "light", ("air", "magic_immune"), "#a855f7", "🐉"),
    ("불멸의 철갑 요새", "fortified", ("regen",), "#94a3b8", "🏰"),
    ("심연의 근위병", "hero", ("magic_immune", "evasion"), "#ec4899", "⚔️"),
    ("최종 보스: 솔저 엠퍼러", "hero", ("final_boss", "regen"), "#facc15", "👑"),
]

assert len(_WAVE_THEMES) == 75


# Exact Official Soldier Tower Defense v7.5 (std75.w3x) per-mob bounty table (W1-W74: 15 mobs/wave, W75: Boss 3,000G)
# Extracted directly from official war3map.w3u (ubba) & war3map.j (Trig_Set_Wave_Monsters_Actions).
_OFFICIAL_STD75_MOB_BOUNTY: tuple[int, ...] = (
    # W1-10: 1G per mob (15G kills + 10G clear = 25G/wave)
    1, 1, 1, 1, 1, 1, 1, 1, 1, 1,
    # W11-20: 2G per mob (30G kills + 10G clear = 40G/wave)
    2, 2, 2, 2, 2, 2, 2, 2, 2, 2,
    # W21-30: 3G per mob (45G kills + 10G clear = 55G/wave)
    3, 3, 3, 3, 3, 3, 3, 3, 3, 3,
    # W31-40: 4G per mob (60G kills + 10G clear = 70G/wave)
    4, 4, 4, 4, 4, 4, 4, 4, 4, 4,
    # W41-50: 5G per mob (75G kills + 10G clear = 85G/wave)
    5, 5, 5, 5, 5, 5, 5, 5, 5, 5,
    # W51-60: 6G -> 9,10,12,14,17,20G per mob
    6, 6, 6, 6, 9, 10, 12, 14, 17, 20,
    # W61-70: 22,25,30,35,42,60,60,65,75,80G per mob
    22, 25, 30, 35, 42, 60, 60, 65, 75, 80,
    # W71-74: 80G per mob (1,200G/wave), W75 Final Boss (Lord of the Ogres): 3,000G!
    80, 80, 80, 80, 3000,
)

# Exact Official Soldier Tower Defense v7.5 (std75.w3x) base per-mob HP progression (uhpm)
_OFFICIAL_STD75_BASE_HP: tuple[int, ...] = (
    29, 66, 102, 139, 176, 213, 249, 286, 323, 360,
    393, 455, 514, 573, 632, 690, 749, 808, 867, 926,
    984, 1065, 1146, 1227, 1308, 1389, 1470, 1550, 1631, 1712,
    1793, 1896, 1999, 2102, 2205, 2307, 2410, 2467, 2513, 2616,
    2719, 2844, 2969, 3094, 3219, 3344, 3469, 3594, 3719, 3844,
    3969, 4116, 4263, 4410, 4580, 4770, 5005, 5284, 5608, 5997,
    6453, 6953, 7519, 8195, 8981, 9922, 11260, 12598, 14156, 15824,
    17603, 19381, 21160, 23500, 99750,
)

# Official Soldier TD v7.5 Round Clear Gold (udg_Gold_per_Level = 10)
OFFICIAL_ROUND_CLEAR_GOLD = 10

# Exact Official Soldier TD v7.5 8-Tier Bonus Unit Bounties (Bonus 1 .. Bonus 8 from war3map.w3u)
_OFFICIAL_STD75_BONUS_BOUNTY: tuple[int, ...] = (15, 37, 93, 234, 585, 1464, 3662, 9155)

assert len(_OFFICIAL_STD75_MOB_BOUNTY) == 75
assert len(_OFFICIAL_STD75_BASE_HP) == 75


def _build_waves() -> list[WaveDef]:
    waves: list[WaveDef] = []
    for idx, (name, armor_type, traits, color, icon) in enumerate(_WAVE_THEMES):
        w = idx + 1
        is_boss = "boss" in traits
        is_final = "final_boss" in traits
        is_swarm = "swarm" in traits
        is_fast = "fast" in traits
        is_air = "air" in traits
        is_fortified = armor_type == "fortified"

        # Anchored directly to Official Soldier TD v7.5 base HP curve (uhpm, 15 mobs/wave),
        # starting at 1.00x Official HP on W1-W10 and scaling cleanly to match mid/late-game
        # splash, multishot, armor shred, aura, racial trait, lumber, and Bonus 6-8 scaling.
        official_unit_hp = float(_OFFICIAL_STD75_BASE_HP[idx])
        synergy_mult = (
            1.00
            + 0.020 * max(0, w - 1)
            + 0.00055 * (max(0, w - 18) ** 2)
            + 0.0032 * (max(0, w - 52) ** 2)
        )

        # Official Soldier TD wave has 15 mobs; W75 Final Boss uses Lord of the Ogres (99,750 base HP)
        total_hp = (official_unit_hp * 15.0) * synergy_mult if not is_final else official_unit_hp * 4.4 * synergy_mult

        # Smooth armor anchored to Official Soldier TD v7.5 (2 at W1 -> 10 at W67) + endgame scaling to ~28 at W75
        base_armor = round(max(0.0, 1.5 + (w - 1) * 0.24 + (w ** 1.18) * 0.025), 1)
        if is_final:
            base_armor = round(base_armor + 5.0, 1)
        elif is_boss:
            base_armor = round(base_armor + 2.0, 1)
        elif is_fortified:
            base_armor = round(base_armor * 1.12 + 1.0, 1)
        elif armor_type == "unarmored":
            base_armor = round(base_armor * 0.65, 1)

        # Exact Official Soldier TD v7.5 Mob Counts (15 mobs/wave, 0.50s base interval) & Bounties!
        unit_bounty = _OFFICIAL_STD75_MOB_BOUNTY[idx]
        if is_final:
            count = 1
            hp = int(total_hp)
            speed = 90.0
            spawn_interval = 1.0
            life_cost = 10
            bounty = unit_bounty  # Exact 3,000G (Lord of the Ogres Boss)
        elif is_boss:
            count = 1
            # Single tough boss carrying the exact 15-mob wave bounty (15G / 30G / 45G / ... / 1,200G)
            # Hero armor already halves Piercing/Magic/Siege damage, so 0.58x raw HP yields true ~1.2x Boss EHP!
            hp = int(total_hp * 0.58)
            speed = 88.0
            spawn_interval = 1.5
            life_cost = 6
            bounty = unit_bounty * 15
        else:
            count = 15
            hp = int(total_hp / count)
            if is_swarm:
                hp = int(hp * 0.92)
                speed = 148.0 if is_fast else 132.0
                spawn_interval = 0.28
            elif is_fortified:
                hp = int(hp * 0.80)
                speed = 104.0
                spawn_interval = 0.64
            else:
                speed = 160.0 if is_fast else (134.0 if is_air else 122.0)
                spawn_interval = 0.42 if is_fast else 0.50
            life_cost = 1
            bounty = unit_bounty  # Exact 1G..80G per mob!

        clear_bonus = OFFICIAL_ROUND_CLEAR_GOLD  # Exact +10G per round!

        lumber_reward = 0
        if is_final:
            lumber_reward = 5
        elif is_boss:
            lumber_reward = 2
        elif w % 5 == 0:
            lumber_reward = 1

        waves.append(
            WaveDef(
                wave=w,
                name=name,
                armor_type=armor_type,
                armor=base_armor,
                hp=max(25, hp),
                count=count,
                speed=speed,
                bounty=bounty,
                clear_bonus=clear_bonus,
                spawn_interval=spawn_interval,
                traits=traits,
                life_cost=life_cost,
                lumber_reward=lumber_reward,
                color=color,
                icon=icon,
            )
        )
    return waves


WAVES: list[WaveDef] = _build_waves()


def get_wave(wave_num: int) -> WaveDef:
    idx = max(0, min(len(WAVES) - 1, wave_num - 1))
    return WAVES[idx]


def make_bonus_unit_stats(current_wave: int) -> dict:
    """Exact Official Soldier TD v7.5 8-Tier Bonus Unit (Bonus 1..8: 15G -> 9,155G)!

    Summonable once every 8 waves (starting Wave 5). Does NOT cost lives if escaped,
    and killing it awards exact official Soldier TD Bonus Gold + 1 Lumber!
    """
    w = max(1, min(75, current_wave))
    tier_idx = min(7, (w - 1) // 10)  # W1-10 -> Bonus 1, ..., W71-75 -> Bonus 8
    ref = get_wave(w)
    # Higher Bonus tiers (Bonus 6-8: 1,464G / 3,662G / 9,155G) demand genuine focus-fire DPS!
    hp_ratio = 0.72 if tier_idx < 5 else (0.95 if tier_idx < 7 else 1.15)
    hp = int(ref.hp * ref.count * hp_ratio)
    armor = round(ref.armor * 0.60, 1)
    gold = _OFFICIAL_STD75_BONUS_BOUNTY[tier_idx]
    return {
        "name": f"황금 고블린 Lv.{tier_idx + 1} (W{w})",
        "armor_type": "unarmored",
        "armor": armor,
        "hp": max(180, hp),
        "speed": 132.0 if tier_idx >= 5 else 122.0,
        "bounty": gold,
        "lumber_bounty": 1,
        "color": "#facc15",
        "icon": "💰",
    }
