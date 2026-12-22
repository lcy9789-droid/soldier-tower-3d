"""17 IP-Safe Original Homage Builders (13 Regular + 4 Hidden) + 2 Shared Utility Towers.

Classic Warcraft III Soldier TD Design:
  - Most factions (13/17) specialize in ONE primary attack type across their roster;
    only dedicated Multi-Type trait factions (4/17) mix attack types.
  - Splash (AOE) damage is exclusively a racial trait for AOE-specialist factions (3/17).
  - Slow and Armor-Reduction Aura are NOT scattered inside faction trees; instead they are
    universal Shared Utility Units (공용 유닛) buildable by every player.
  - Direct unit upgrading (T1->T2->T3->Mastery) is removed; players scale by positioning,
    replacing early towers via Sell (80% refund), Lumber global upgrades, Ultimates, and utilities.
"""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class RacialTrait:
    name: str
    ip_tag: str
    summary: str
    atk_spd_mult: float = 1.0
    dmg_mult: float = 1.0
    range_mult: float = 1.0
    cost_mult: float = 1.0
    sell_refund_rate: float = 0.0
    kill_gold_mult: float = 1.0
    boss_extra_lumber: int = 0
    first_clear_mult: float = 1.0
    adjacent_dmg_per_tower: float = 0.0
    magic_pierce: float = 0.0
    dot_mult: float = 1.0
    crit_chance_add: float = 0.0
    crit_black_flash_stun: float = 0.0
    execute_threshold: float = 0.0
    execute_bonus: float = 0.0
    armor_shred_mult: float = 1.0
    vs_slowed_bonus: float = 0.0
    vs_stunned_bonus: float = 0.0
    stun_dur_mult: float = 1.0
    splash_mult: float = 1.0
    soul_stack_per_10kills: float = 0.0
    ramp_per_hit: float = 0.0
    ramp_max: float = 0.0
    boss_dmg_bonus: float = 0.0
    sniper_dist_bonus: float = 0.0
    ignore_evasion: bool = False
    wave_dmg_scaling: float = 0.0
    rage_spd_bonus: float = 0.0
    unique_tower_dmg_bonus: float = 0.0
    wave5_bonus_gold: int = 0
    burst_cycle_sec: float = 0.0
    burst_dur_sec: float = 0.0
    burst_dmg_bonus: float = 0.0
    burst_spd_bonus: float = 0.0
    burst_crit_add: float = 0.0
    is_multi_type: bool = False
    is_aoe_trait: bool = False

    def to_dict(self) -> dict:
        return {
            "name": self.name,
            "ip_tag": self.ip_tag,
            "summary": self.summary,
            "cost_mult": self.cost_mult,
            "sell_refund_rate": self.sell_refund_rate,
            "kill_gold_mult": self.kill_gold_mult,
            "burst_cycle_sec": self.burst_cycle_sec,
            "burst_dur_sec": self.burst_dur_sec,
            "is_multi_type": self.is_multi_type,
            "is_aoe_trait": self.is_aoe_trait,
        }


@dataclass(frozen=True)
class TowerAbility:
    splash_radius: float = 0.0
    multishot: int = 1
    chain_count: int = 0
    chain_decay: float = 0.78
    crit_chance: float = 0.0
    crit_mult: float = 2.0
    armor_shred: float = 0.0
    armor_shred_dur: float = 5.0
    slow_pct: float = 0.0
    slow_dur: float = 3.0
    stun_chance: float = 0.0
    stun_dur: float = 0.6
    burn_dps_ratio: float = 0.0
    burn_dur: float = 3.0
    hp_pct_dmg: float = 0.0
    aura_range: float = 0.0
    aura_dmg_pct: float = 0.0
    aura_spd_pct: float = 0.0
    aura_armor_shred: float = 0.0

    def to_dict(self) -> dict:
        d = {}
        for k, v in self.__dict__.items():
            if v and not (k == "multishot" and v == 1) and not (k == "crit_mult" and not self.crit_chance):
                d[k] = v
        return d


@dataclass(frozen=True)
class TowerBlueprint:
    id: str
    slot: int
    name: str
    attack_type: str
    cost: int
    lumber_cost: int
    damage: float
    attack_speed: float
    range_px: float
    can_hit_air: bool = True
    projectile_style: str = "bolt"  # bullet, arrow, cannon, frost, fire, lightning, poison, glaive, slash, beam, orb, ki
    color: str = "#60a5fa"
    icon: str = "🗼"
    role_tag: str = "딜러"
    ability: TowerAbility = field(default_factory=TowerAbility)
    is_ultimate: bool = False
    is_shared: bool = False

    def effective_build_cost(self, trait: RacialTrait | None = None) -> int:
        if self.is_shared:
            return self.cost
        cm = trait.cost_mult if trait else 1.0
        # Keep Slot 1 (10G) buildable in pairs with 20G starting gold even for +10% cost factions (Protoss)
        if self.slot == 1 and cm > 1.0:
            return self.cost
        return max(5, int(round(self.cost * cm)))

    def effective_stats(self, trait: RacialTrait | None = None) -> dict:
        dmg_trait = 1.0 if self.is_shared or not trait else trait.dmg_mult
        spd_trait = 1.0 if self.is_shared or not trait else trait.atk_spd_mult
        rng_trait = 1.0 if self.is_shared or not trait else trait.range_mult

        dmg = round(self.damage * dmg_trait, 1)
        spd = round(self.attack_speed * spd_trait, 2)
        rng = round(self.range_px * 0.72 * rng_trait, 1)

        ab_dict = dict(self.ability.__dict__)
        if self.ability.aura_range > 0:
            ab_dict["aura_range"] = round(self.ability.aura_range * 0.74, 1)
        if trait:
            if not self.is_shared and self.ability.splash_radius > 0 and trait.splash_mult != 1.0:
                ab_dict["splash_radius"] = round(self.ability.splash_radius * trait.splash_mult, 1)
            if self.ability.armor_shred > 0 and trait.armor_shred_mult != 1.0:
                ab_dict["armor_shred"] = round(self.ability.armor_shred * trait.armor_shred_mult, 1)
            if self.ability.aura_armor_shred > 0 and trait.armor_shred_mult != 1.0:
                ab_dict["aura_armor_shred"] = round(self.ability.aura_armor_shred * trait.armor_shred_mult, 1)
            if not self.is_shared and self.ability.stun_dur > 0 and trait.stun_dur_mult != 1.0:
                ab_dict["stun_dur"] = min(1.8, round(self.ability.stun_dur * trait.stun_dur_mult, 2))
            if not self.is_shared and trait.crit_chance_add > 0:
                ab_dict["crit_chance"] = min(0.75, round(self.ability.crit_chance + trait.crit_chance_add, 3))
                if self.ability.crit_chance == 0.0:
                    ab_dict["crit_mult"] = 2.0
            if not self.is_shared and trait.crit_black_flash_stun > 0 and ab_dict["crit_chance"] > 0:
                ab_dict["crit_mult"] = max(ab_dict["crit_mult"], 3.2)
        ab = TowerAbility(**ab_dict)

        return {
            "name": self.name,
            "attack_type": self.attack_type,
            "damage": dmg,
            "attack_speed": spd,
            "range": rng,
            "can_hit_air": self.can_hit_air,
            "ability": ab,
        }

    def to_dict(self, trait: RacialTrait | None = None) -> dict:
        st = self.effective_stats(trait)
        return {
            "id": self.id,
            "slot": self.slot,
            "name": self.name,
            "attack_type": self.attack_type,
            "cost": self.effective_build_cost(trait),
            "lumber_cost": self.lumber_cost,
            "damage": st["damage"],
            "attack_speed": st["attack_speed"],
            "range": st["range"],
            "can_hit_air": self.can_hit_air,
            "projectile_style": self.projectile_style,
            "color": self.color,
            "icon": self.icon,
            "role_tag": self.role_tag,
            "is_ultimate": self.is_ultimate,
            "is_shared": self.is_shared,
            "ability": st["ability"].to_dict(),
        }


@dataclass(frozen=True)
class BuilderDef:
    id: str
    name: str
    subtitle: str
    description: str
    icon: str
    color: str
    visual_theme: str      # Controls unique 3D architectural pedestal & ornaments!
    difficulty: str
    hidden: bool
    tags: tuple[str, ...]
    trait: RacialTrait
    towers: tuple[TowerBlueprint, ...]

    def get_tower(self, tower_id: str) -> TowerBlueprint | None:
        for t in self.towers:
            if t.id == tower_id:
                return t
        return SHARED_TOWER_BY_ID.get(tower_id)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "subtitle": self.subtitle,
            "description": self.description,
            "icon": self.icon,
            "color": self.color,
            "visual_theme": self.visual_theme,
            "difficulty": self.difficulty,
            "hidden": self.hidden,
            "tags": list(self.tags),
            "trait": self.trait.to_dict(),
            "towers": [t.to_dict(self.trait) for t in self.towers],
        }


def _t(
    bid: str,
    slot: int,
    name: str,
    atk: str,
    cost: int,
    dmg: float,
    spd: float,
    rng: float,
    icon: str,
    color: str,
    role: str,
    proj: str = "bolt",
    air: bool = True,
    lumber: int = 0,
    ult: bool = False,
    **ab_kwargs,
) -> TowerBlueprint:
    return TowerBlueprint(
        id=f"{bid}_t{slot}",
        slot=slot,
        name=name,
        attack_type=atk,
        cost=cost,
        lumber_cost=lumber,
        damage=dmg,
        attack_speed=spd,
        range_px=rng,
        can_hit_air=air,
        projectile_style=proj,
        color=color,
        icon=icon,
        role_tag=role,
        ability=TowerAbility(**ab_kwargs),
        is_ultimate=ult,
        is_shared=False,
    )


# =============================================================================
# SHARED UTILITY UNITS (공용 유닛 — 슬로우 & 방어감소 오라)
# =============================================================================
SHARED_TOWERS: tuple[TowerBlueprint, ...] = (
    TowerBlueprint(
        id="common_slow",
        slot=7,
        name="서리 슬로우 탑",
        attack_type="normal",
        cost=45,
        lumber_cost=0,
        damage=6.0,
        attack_speed=1.70,
        range_px=255.0,
        can_hit_air=True,
        projectile_style="frost",
        color="#38bdf8",
        icon="❄️",
        role_tag="공용·감속 38%",
        ability=TowerAbility(slow_pct=0.38, slow_dur=3.8),
        is_ultimate=False,
        is_shared=True,
    ),
    TowerBlueprint(
        id="common_shred",
        slot=8,
        name="균열 방감 토템",
        attack_type="normal",
        cost=75,
        lumber_cost=0,
        damage=5.0,
        attack_speed=0.95,
        range_px=230.0,
        can_hit_air=True,
        projectile_style="orb",
        color="#ef4444",
        icon="🛡️",
        role_tag="공용·방감오라 -9",
        ability=TowerAbility(aura_range=240.0, aura_armor_shred=9.0),
        is_ultimate=False,
        is_shared=True,
    ),
)

SHARED_TOWER_BY_ID: dict[str, TowerBlueprint] = {t.id: t for t in SHARED_TOWERS}


# =============================================================================
# 13 REGULAR IP-SAFE HOMAGE FACTIONS + 4 LEGENDARY HIDDEN FACTIONS
# =============================================================================
BUILDERS: list[BuilderDef] = [
    # -------------------------------------------------------------------------
    # 1. STARFRONT MARINE CORPS (관통 단일 특화 · 인접 밀집 화력망)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="soldier",
        name="성간 방위 사단",
        subtitle="전원 관통 사격 · 밀집 화력망",
        description="모든 병종이 관통 단일 사격을 수행하며, 타워를 촘촘히 붙여 지을수록 화력이 폭발하는 SF 밀리터리 진영입니다.",
        icon="🎖️",
        color="#3b82f6",
        visual_theme="scifi_bunker",
        difficulty="입문",
        hidden=False,
        tags=("관통단일", "공속+25%", "밀집시너지"),
        trait=RacialTrait(
            name="전술 화력망",
            ip_tag="SF 밀리터리",
            summary="전 타워 공속 +25% · 인접 아군 타워 1기당 공격력 +8% (최대 +32%)",
            atk_spd_mult=1.25,
            adjacent_dmg_per_tower=0.08,
        ),
        towers=(
            _t("soldier", 1, "강화복 해병", "piercing", 10, 11, 1.42, 195, "🔫", "#60a5fa", "관통/속사크리", "bullet", crit_chance=0.14, crit_mult=2.0),
            _t("soldier", 2, "소이탄 기갑병", "piercing", 30, 43, 1.18, 175, "🔥", "#f97316", "관통/지속화상", "fire", burn_dps_ratio=0.25),
            _t("soldier", 3, "전술 정찰위성", "piercing", 90, 152, 1.26, 210, "🛰️", "#38bdf8", "관통/공속오라", "beam", aura_range=155, aura_spd_pct=0.18),
            _t("soldier", 4, "중장갑 공성전차", "piercing", 270, 610, 0.94, 255, "🚜", "#f59e0b", "초장거리관통", "cannon", air=False, crit_chance=0.16, crit_mult=2.1),
            _t("soldier", 5, "은신 저격요원", "piercing", 810, 1420, 1.32, 240, "🎯", "#93c5fd", "고정밀저격크리", "beam", crit_chance=0.30, crit_mult=2.6),
            _t("soldier", 6, "성간 순양전함", "piercing", 1810, 3050, 1.88, 260, "🛸", "#fde047", "궁극/집중포격", "beam", lumber=2, ult=True, hp_pct_dmg=0.022, aura_range=170, aura_dmg_pct=0.20),
        ),
    ),

    # -------------------------------------------------------------------------
    # 2. ASTRAL PSIONIC ORDER (마법 단일 특화 · 마면 55% 관통 · 사거리+18%)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="protoss",
        name="성좌 수호 기사단",
        subtitle="전원 마법 사격 · 마법면역 55% 관통",
        description="전원 순수 마법 단일 공격을 사용하며, 마법면역 적에게도 55% 관통 피해를 가하는 초장거리 정예 진영입니다.",
        icon="⚡",
        color="#eab308",
        visual_theme="astral_pylon",
        difficulty="표준",
        hidden=False,
        tags=("마법단일", "사거리+18%", "마면55%관통"),
        trait=RacialTrait(
            name="성좌의 광휘",
            ip_tag="사이오닉 SF",
            summary="전 타워 공격력 +28% · 사거리 +18% · 마법이 마법면역 66% 관통 (비용 +6%)",
            dmg_mult=1.28,
            range_mult=1.18,
            cost_mult=1.06,
            magic_pierce=0.66,
        ),
        towers=(
            _t("protoss", 1, "차원 추적병", "magic", 10, 15, 1.38, 200, "💠", "#38bdf8", "장거리마법", "beam"),
            _t("protoss", 2, "광선 검투사", "magic", 30, 58, 1.20, 180, "⚔️", "#facc15", "마법/스턴타격", "slash", stun_chance=0.14),
            _t("protoss", 3, "위상 수정탑", "magic", 90, 162, 1.22, 205, "🔮", "#60a5fa", "마법/공격오라", "beam", aura_range=160, aura_dmg_pct=0.20),
            _t("protoss", 4, "폭풍 대현자", "magic", 270, 565, 1.18, 220, "⚡", "#818cf8", "마법/고압전류", "lightning", stun_chance=0.14),
            _t("protoss", 5, "열광선 거신", "magic", 810, 1720, 1.12, 245, "🦿", "#fb923c", "단일초고열광선", "beam", burn_dps_ratio=0.34),
            _t("protoss", 6, "황금 항공모함", "magic", 1810, 2880, 1.80, 260, "✨", "#fde047", "궁극/성좌지휘", "beam", lumber=2, ult=True, crit_chance=0.24, crit_mult=2.4, aura_range=175, aura_dmg_pct=0.22),
        ),
    ),

    # -------------------------------------------------------------------------
    # 3. HIVE BIO-SWARM ([다중 병종 특성] · 비용 -22% · 선클 2배 · 극독)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="zerg",
        name="군체 포식자 군단",
        subtitle="★ 다중 병종 · 저비용 -22% & 선클 2배",
        description="종족 특성으로 4대 공격타입을 모두 갖추었으며, 저렴한 비용(-22%)과 선클리어 2배 보너스로 속공합니다.",
        icon="🕷️",
        color="#a855f7",
        visual_theme="bio_hive",
        difficulty="입문",
        hidden=False,
        tags=("다중상성", "비용-18%", "선클1.5배"),
        trait=RacialTrait(
            name="다중 적응 · 생체 증식",
            ip_tag="생체 군단",
            summary="[다중 공격타입] 건설 비용 -18% · 선클 보너스 1.5배 · 독/화상 +35% · 산성 마면 55% 관통",
            cost_mult=0.82,
            first_clear_mult=1.5,
            dot_mult=1.35,
            magic_pierce=0.55,
            is_multi_type=True,
        ),
        towers=(
            _t("zerg", 1, "칼날 유충굴", "normal", 10, 11, 1.60, 165, "🦂", "#c084fc", "일반/초속사", "poison", burn_dps_ratio=0.20),
            _t("zerg", 2, "독가시 사수", "piercing", 30, 43, 1.36, 200, "🐍", "#22c55e", "관통/맹독", "poison", burn_dps_ratio=0.26),
            _t("zerg", 3, "산성 포자낭", "magic", 90, 165, 1.20, 195, "🧪", "#a3e635", "마법/고농축독", "poison", burn_dps_ratio=0.30),
            _t("zerg", 4, "잠복 가시충", "siege", 270, 665, 0.98, 205, "🪲", "#9333ea", "공성/지상스턴", "cannon", air=False, stun_chance=0.20),
            _t("zerg", 5, "날개 포식자", "piercing", 810, 1240, 1.45, 220, "🦇", "#e879f9", "관통/치명맹독", "glaive", crit_chance=0.24, crit_mult=2.3, burn_dps_ratio=0.26),
            _t("zerg", 6, "군체의 칼날여왕", "chaos", 1810, 2750, 1.76, 245, "👑", "#d946ef", "궁극/혼돈포식", "lightning", lumber=2, ult=True, crit_chance=0.26, crit_mult=2.5, stun_chance=0.18),
        ),
    ),

    # -------------------------------------------------------------------------
    # 4. GOLDEN SEA CORSAIRS ([다중 병종 특성] · 처치 골드 +20% · 보스 나무+1)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="strawhat",
        name="대해적 황금선단",
        subtitle="★ 다중 병종 · 처치 골드 +20% & 보스 나무+1",
        description="종족 특성으로 다중 공격타입을 모두 활용하며, 적 처치 골드 +20%와 보스 추가 나무로 후반 스노우볼을 굴립니다.",
        icon="🏴‍☠️",
        color="#ef4444",
        visual_theme="pirate_deck",
        difficulty="표준",
        hidden=False,
        tags=("다중상성", "처치골드+12%", "보스나무+1"),
        trait=RacialTrait(
            name="다중 선단 · 현상금 사냥",
            ip_tag="해적 모험",
            summary="[다중 공격타입] 처치 골드 +12% · 보스 처치 시 나무 +1 추가 · 전 타워 크리티컬 +8%",
            kill_gold_mult=1.12,
            boss_extra_lumber=1,
            crit_chance_add=0.08,
            is_multi_type=True,
        ),
        towers=(
            _t("strawhat", 1, "돛대 저격수", "piercing", 10, 12.5, 1.40, 220, "🎯", "#fde047", "관통/장거리크리", "arrow", crit_chance=0.16, crit_mult=2.1),
            _t("strawhat", 2, "뇌운 항해사", "magic", 30, 54, 1.24, 205, "⚡", "#38bdf8", "마법/기상스턴", "lightning", stun_chance=0.15),
            _t("strawhat", 3, "불꽃 격투가", "normal", 90, 140, 1.26, 175, "🔥", "#fb923c", "일반/화염연타", "fire", burn_dps_ratio=0.26, crit_chance=0.18, crit_mult=2.2),
            _t("strawhat", 4, "강철 함포병", "siege", 270, 675, 0.94, 235, "💣", "#60a5fa", "공성/중포타격", "cannon", crit_chance=0.16, crit_mult=2.2),
            _t("strawhat", 5, "삼검류 대검사", "normal", 810, 1160, 1.42, 195, "⚔️", "#22c55e", "일반/극치명참격", "slash", crit_chance=0.32, crit_mult=2.7),
            _t("strawhat", 6, "태양의 선장", "chaos", 1810, 2580, 1.74, 245, "☀️", "#ef4444", "궁극/혼돈일격", "ki", lumber=2, ult=True, crit_chance=0.28, crit_mult=2.6, stun_chance=0.22),
        ),
    ),

    # -------------------------------------------------------------------------
    # 5. DAWN BLADE-SLAYERS (일반 단일 특화 · 빈사 적 일섬 처형 +80%)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="demonslayer",
        name="여명 귀검단",
        subtitle="전원 일반 참격 · 빈사 적 일섬 처형",
        description="전원 일반 단일 참격을 구사하며 체력 28% 이하의 적에게 +80% 일섬 처형 폭딜을 꽂아 넣습니다.",
        icon="⚔️",
        color="#f43f5e",
        visual_theme="eastern_shrine",
        difficulty="표준",
        hidden=False,
        tags=("일반단일", "처형+80%", "크리+15%"),
        trait=RacialTrait(
            name="극의 호흡 · 일섬 처형",
            ip_tag="동양 검술",
            summary="HP 28% 이하 적 피해 +80% (보스 +40%) · 전 타워 치명타 확률 +15% 기본 부여",
            crit_chance_add=0.15,
            execute_threshold=0.28,
            execute_bonus=0.80,
        ),
        towers=(
            _t("demonslayer", 1, "벽력 뇌검사", "normal", 10, 12.5, 1.52, 190, "⚡", "#facc15", "일반/초고속참격", "lightning", crit_chance=0.12, crit_mult=2.2),
            _t("demonslayer", 2, "잔물결 수검사", "normal", 30, 48, 1.30, 195, "🌊", "#38bdf8", "일반/안정연참", "slash", crit_chance=0.14, crit_mult=2.2),
            _t("demonslayer", 3, "자수정 독검사", "normal", 90, 134, 1.32, 195, "🦋", "#c084fc", "일반/맹독침", "poison", burn_dps_ratio=0.32),
            _t("demonslayer", 4, "홍련 염검사", "normal", 270, 465, 1.06, 205, "🔥", "#f97316", "일반/화염강타", "slash", burn_dps_ratio=0.28, crit_chance=0.16, crit_mult=2.3),
            _t("demonslayer", 5, "폭음 쌍검사", "normal", 810, 1460, 1.44, 195, "💥", "#f43f5e", "일반/스턴공속오라", "slash", stun_chance=0.18, crit_chance=0.20, crit_mult=2.3, aura_range=160, aura_spd_pct=0.20),
            _t("demonslayer", 6, "여명의 시초검", "normal", 1810, 2080, 1.92, 245, "☀️", "#fb7185", "궁극/태양참격", "slash", lumber=2, ult=True, crit_chance=0.30, crit_mult=2.7, burn_dps_ratio=0.32),
        ),
    ),

    # -------------------------------------------------------------------------
    # 6. FROST THRONE NECROPOLIS (마법 단일 특화 · 공용 방감/슬로우 시너지 제왕)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="undead",
        name="서리왕좌 망령군",
        subtitle="전원 마법 사격 · 방깎/슬로우 극대화",
        description="전원 마법 단일 공격을 쓰며, 공용 슬로우·방감오라와 결합할 때 방감 +50% 및 슬로우 적 +38% 추가 피해가 폭발합니다.",
        icon="💀",
        color="#6366f1",
        visual_theme="frost_necro",
        difficulty="표준",
        hidden=False,
        tags=("마법단일", "방감증폭+50%", "감속적+42%"),
        trait=RacialTrait(
            name="혹한의 절대저주",
            ip_tag="다크 판타지",
            summary="마법면역 66% 관통 · 공용 방감효과 +50% 증폭 · 슬로우 걸린 적 피해 +42%",
            magic_pierce=0.66,
            armor_shred_mult=1.50,
            vs_slowed_bonus=0.42,
        ),
        towers=(
            _t("undead", 1, "지하 거미사수", "magic", 10, 15.5, 1.40, 195, "🕷️", "#818cf8", "마법/대공암살", "poison", burn_dps_ratio=0.22),
            _t("undead", 2, "원령 비명탑", "magic", 30, 57, 1.30, 200, "👻", "#a78bfa", "마법/원혼강타", "orb", crit_chance=0.16, crit_mult=2.2),
            _t("undead", 3, "역병 거인", "magic", 90, 174, 1.16, 185, "☣️", "#84cc16", "마법/역병독", "poison", burn_dps_ratio=0.35),
            _t("undead", 4, "흑요석 오벨리스크", "magic", 270, 595, 1.17, 220, "🗿", "#6366f1", "마법/공속오라", "orb", aura_range=165, aura_spd_pct=0.22),
            _t("undead", 5, "서리 골룡", "magic", 810, 1710, 1.18, 235, "🐉", "#38bdf8", "마법/빙하폭딜", "frost", crit_chance=0.24, crit_mult=2.5),
            _t("undead", 6, "서리왕좌 대군주", "magic", 1810, 2860, 1.80, 250, "👑", "#7dd3fc", "궁극/서리지배오라", "frost", lumber=2, ult=True, crit_chance=0.28, crit_mult=2.6, aura_range=180, aura_dmg_pct=0.22),
        ),
    ),

    # -------------------------------------------------------------------------
    # 7. ABYSS SHADOW SOVEREIGN (일반 단일 특화 · 킬 영구성장 +66% & 보스특화)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="shadow",
        name="심연 그림자단",
        subtitle="전원 일반 암살 · 킬 영구성장 최대 +66%",
        description="전원 일반 단일 공격으로 적을 처치할수록 타워가 영구 성장(10킬당 +2.2%, 최대 +66%)하는 암살 진영입니다.",
        icon="🌑",
        color="#7c3aed",
        visual_theme="shadow_throne",
        difficulty="숙련",
        hidden=False,
        tags=("일반단일", "킬성장+66%", "보스+28%"),
        trait=RacialTrait(
            name="각성 · 영혼 수확",
            ip_tag="헌터 판타지",
            summary="타워 10킬당 공격력 +2.2% 영구 성장 (최대 +66%) · 보스 추가 피해 +28%",
            soul_stack_per_10kills=0.022,
            boss_dmg_bonus=0.28,
        ),
        towers=(
            _t("shadow", 1, "그림자 단검수", "normal", 10, 14, 1.50, 195, "🗡️", "#a78bfa", "일반/고속출혈", "slash", burn_dps_ratio=0.24),
            _t("shadow", 2, "철갑 수호령", "normal", 30, 64, 1.24, 195, "🛡️", "#6366f1", "일반/강타스턴", "slash", stun_chance=0.18),
            _t("shadow", 3, "진홍 주술령", "normal", 90, 178, 1.22, 205, "🔥", "#c084fc", "일반/주홍화염", "fire", burn_dps_ratio=0.34),
            _t("shadow", 4, "혈검 기사단장", "normal", 270, 535, 1.35, 195, "⚔️", "#ef4444", "일반/극치명참격", "slash", crit_chance=0.30, crit_mult=2.7),
            _t("shadow", 5, "폭식 개미군주", "normal", 810, 1540, 1.64, 210, "🐜", "#8b5cf6", "일반/초고속포식", "slash", crit_chance=0.26, crit_mult=2.4),
            _t("shadow", 6, "심연의 그림자황제", "normal", 1810, 2960, 1.96, 250, "🌑", "#7c3aed", "궁극/군주오라", "orb", lumber=2, ult=True, crit_chance=0.30, crit_mult=2.7, aura_range=175, aura_dmg_pct=0.24),
        ),
    ),

    # -------------------------------------------------------------------------
    # 8. HEXTECH GEAR LEAGUE ([다중 병종 특성] · 연속 타격 가속 +49%)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="lol",
        name="헥스 기어 연맹",
        subtitle="★ 다중 병종 · 동일 대상 연속타격 +49%",
        description="종족 특성으로 4대 공격타입을 고루 갖추었고, 같은 대상을 연타할수록 피해가 최대 +49%까지 폭증합니다.",
        icon="🔮",
        color="#06b6d4",
        visual_theme="hextech_clock",
        difficulty="표준",
        hidden=False,
        tags=("다중상성", "연속타격+49%", "치명+10%"),
        trait=RacialTrait(
            name="다중 병종 · 연속 가속",
            ip_tag="마법공학",
            summary="[다중 공격타입] 동일 대상 연속 타격 시 피해 +7% 중첩 (최대 +49%) · 치명타 +10% · 마법공학 마면 45% 관통",
            ramp_per_hit=0.07,
            ramp_max=0.49,
            crit_chance_add=0.10,
            magic_pierce=0.45,
            is_multi_type=True,
        ),
        towers=(
            _t("lol", 1, "보안관 저격포", "piercing", 10, 12, 1.38, 225, "🎯", "#38bdf8", "관통/헤드샷", "bullet", crit_chance=0.18, crit_mult=2.2),
            _t("lol", 2, "서리 여왕궁", "piercing", 30, 50, 1.32, 210, "❄️", "#7dd3fc", "관통/빙결스턴", "frost", stun_chance=0.14),
            _t("lol", 3, "단두대 도끼병", "normal", 90, 152, 1.15, 175, "🪓", "#ef4444", "일반/출혈도끼", "slash", burn_dps_ratio=0.35),
            _t("lol", 4, "자동 공학포탑", "magic", 270, 510, 1.36, 210, "🔧", "#facc15", "마법/공속오라", "beam", aura_range=165, aura_spd_pct=0.22),
            _t("lol", 5, "난폭 로켓포수", "siege", 810, 1740, 1.14, 240, "🚀", "#ec4899", "공성/폭주치명", "cannon", crit_chance=0.22, crit_mult=2.3),
            _t("lol", 6, "성운의 창조룡", "chaos", 1810, 3120, 1.72, 255, "🌌", "#06b6d4", "궁극/별빛비례", "beam", lumber=2, ult=True, hp_pct_dmg=0.022, crit_chance=0.22, crit_mult=2.4),
        ),
    ),

    # -------------------------------------------------------------------------
    # 9. RED-FANG WARCLAN ([광역 특성] · 일반 단일타입 · 스턴 +45% & 광역+25%)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="tauren",
        name="붉은송곳니 부족",
        subtitle="★ 광역 특화 · 일반 대지강타 & 극스턴",
        description="종족 특성으로 광역 스플래시 범위(+25%)와 스턴 시간(+45%)을 보유하며, 스턴된 적에게 +40% 추가 피해를 가합니다.",
        icon="🐂",
        color="#dc2626",
        visual_theme="tribal_totem",
        difficulty="입문",
        hidden=False,
        tags=("광역특화", "일반단일", "스턴+45%"),
        trait=RacialTrait(
            name="광역 대지강타 · 전투 광기",
            ip_tag="하이 판타지",
            summary="[광역 특성] 광역(스플래시) 범위 +25% · 스턴 지속 +45% · 스턴 적 피해 +40%",
            stun_dur_mult=1.45,
            splash_mult=1.25,
            vs_stunned_bonus=0.40,
            is_aoe_trait=True,
        ),
        towers=(
            _t("tauren", 1, "붉은 도끼병", "normal", 10, 15, 1.18, 175, "🪓", "#f87171", "광역/일반스턴", "slash", splash_radius=46, stun_chance=0.14, stun_dur=0.55),
            _t("tauren", 2, "정글 투창수", "normal", 30, 42, 1.38, 198, "🪃", "#2dd4bf", "일반/대공화상", "arrow", burn_dps_ratio=0.22),
            _t("tauren", 3, "전쟁북 토템", "normal", 90, 150, 1.12, 185, "🥁", "#fb923c", "일반/공격오라", "bolt", aura_range=160, aura_dmg_pct=0.24),
            _t("tauren", 4, "폭풍 주술사", "normal", 270, 450, 1.14, 210, "⚡", "#38bdf8", "광역/뇌전스턴", "lightning", splash_radius=62, stun_chance=0.16),
            _t("tauren", 5, "대지분쇄 거인", "normal", 810, 1560, 0.94, 190, "🔨", "#b45309", "초광역스턴(지상)", "cannon", air=False, splash_radius=86, stun_chance=0.25, stun_dur=0.80),
            _t("tauren", 6, "전쟁노래 대족장", "normal", 1810, 2620, 1.54, 235, "👹", "#dc2626", "궁극/광역스턴오라", "cannon", lumber=2, ult=True, splash_radius=95, stun_chance=0.24, crit_chance=0.25, crit_mult=2.5, aura_range=170, aura_dmg_pct=0.25),
        ),
    ),

    # -------------------------------------------------------------------------
    # 10. PRISMATIC DRAGON SANCTUM ([광역 특성] · 마법 브레스 · 보스 +45%)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="dragon",
        name="오색 고룡 성소",
        subtitle="★ 광역 특화 · 마법 브레스 & 보스 +45%",
        description="종족 특성으로 대형 광역 마법 브레스(+20% 범위)와 마법면역 50% 관통, 그리고 보스 대상 +45% 초월 피해를 가합니다.",
        icon="🐉",
        color="#e11d48",
        visual_theme="dragon_altar",
        difficulty="숙련",
        hidden=False,
        tags=("광역특화", "마법단일", "보스+45%"),
        trait=RacialTrait(
            name="고룡 브레스 · 보스 학살",
            ip_tag="드래곤 판타지",
            summary="[광역 특성] 광역 범위 +20% · 보스 피해 +45% · 마면 60% 관통 (단, 기본 공속 -6%)",
            boss_dmg_bonus=0.45,
            splash_mult=1.20,
            atk_spd_mult=0.94,
            magic_pierce=0.60,
            is_aoe_trait=True,
        ),
        towers=(
            _t("dragon", 1, "화염 유룡", "magic", 10, 18, 1.32, 200, "🐲", "#fb7185", "마법/화염브레스", "fire", burn_dps_ratio=0.26),
            _t("dragon", 2, "청옥 비룡", "magic", 30, 58, 1.24, 215, "💎", "#60a5fa", "광역/비전브레스", "frost", splash_radius=62),
            _t("dragon", 3, "시간의 황동룡", "magic", 90, 182, 1.24, 215, "⏳", "#fbbf24", "마법/공속오라", "beam", aura_range=170, aura_spd_pct=0.24),
            _t("dragon", 4, "흑요 화산룡", "magic", 270, 510, 1.05, 210, "🖤", "#94a3b8", "광역/흑요폭발", "fire", splash_radius=70, burn_dps_ratio=0.30),
            _t("dragon", 5, "진홍 고룡", "magic", 810, 1480, 0.94, 250, "🐉", "#e11d48", "초대형브레스", "fire", splash_radius=95, burn_dps_ratio=0.38, crit_chance=0.20, crit_mult=2.3),
            _t("dragon", 6, "오색 시조룡", "magic", 1810, 2860, 1.56, 265, "🌈", "#f43f5e", "궁극/오색광역", "fire", lumber=2, ult=True, splash_radius=105, crit_chance=0.26, crit_mult=2.5),
        ),
    ),

    # -------------------------------------------------------------------------
    # 11. MOONLIGHT SENTINELS (관통 단일 특화 · 원거리 증폭 +55% & 필중)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="warden",
        name="달빛 감시단",
        subtitle="전원 관통 저격 · 거리 비례 증폭 & 필중",
        description="전원 관통 단일 저격을 구사하며 적과 거리가 멀수록 피해 최대 +55% 증폭 + 회피 100% 관통(필중)이 적용됩니다.",
        icon="🌙",
        color="#10b981",
        visual_theme="moon_spire",
        difficulty="표준",
        hidden=False,
        tags=("관통단일", "원거리+55%", "회피필중"),
        trait=RacialTrait(
            name="월광 저격 · 필중",
            ip_tag="엘프 판타지",
            summary="타워-적 거리가 멀수록 피해 최대 +55% 증폭 · 사거리 +8% · 적 회피 특성 100% 무시",
            sniper_dist_bonus=0.55,
            range_mult=1.08,
            ignore_evasion=True,
        ),
        towers=(
            _t("warden", 1, "월광 명사수", "piercing", 10, 13, 1.44, 215, "🏹", "#34d399", "관통/장거리", "arrow"),
            _t("warden", 2, "초승달 투척수", "piercing", 30, 45, 1.34, 190, "🌙", "#a78bfa", "관통/달빛검륜", "glaive", crit_chance=0.14, crit_mult=2.1),
            _t("warden", 3, "숲의 수호정령", "piercing", 90, 140, 1.25, 210, "🍃", "#4ade80", "관통/독화살", "poison", burn_dps_ratio=0.28),
            _t("warden", 4, "고대 달빛노포", "piercing", 270, 725, 0.88, 255, "⚙️", "#94a3b8", "초장거리저격", "cannon", crit_chance=0.18, crit_mult=2.2),
            _t("warden", 5, "복수의 감시관", "piercing", 810, 1280, 1.40, 200, "🗡️", "#10b981", "관통/극치명", "slash", crit_chance=0.34, crit_mult=2.8),
            _t("warden", 6, "밤의 쌍검 화신", "piercing", 1810, 2320, 2.05, 250, "😈", "#059669", "궁극/달빛극딜", "glaive", lumber=2, ult=True, crit_chance=0.36, crit_mult=3.0),
        ),
    ),

    # -------------------------------------------------------------------------
    # 12. GOLDEN GEAR CARTEL (공성 단일 특화 · 처치 골드 +26% & 95% 환급)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="goblin",
        name="황금 톱니 상단",
        subtitle="전원 공성 포격 · 처치 +26% & 95% 환급",
        description="전원 강력한 단일 공성 화기를 사용하며, 처치 골드 +26%와 95% 판매 환급으로 막힘없이 상위 타워로 교체합니다.",
        icon="💰",
        color="#f59e0b",
        visual_theme="gold_cartel",
        difficulty="숙련",
        hidden=False,
        tags=("공성단일", "처치골드+18%", "환급95%"),
        trait=RacialTrait(
            name="황금 만능주의",
            ip_tag="공학 재벌",
            summary="적 처치 골드 +18% · 전 타워 공격력 +22% · 타워 판매 환급률 95% (기본 80%)",
            kill_gold_mult=1.18,
            sell_refund_rate=0.95,
            dmg_mult=1.22,
        ),
        towers=(
            _t("goblin", 1, "개틀링 자동포", "siege", 10, 10, 1.85, 185, "🔧", "#fde047", "공성/초속사", "bullet", crit_chance=0.14, crit_mult=2.0),
            _t("goblin", 2, "회전 톱날기", "siege", 30, 50, 1.20, 185, "⚙️", "#fb923c", "공성/출혈톱날", "glaive", burn_dps_ratio=0.26),
            _t("goblin", 3, "산성 연금포", "siege", 90, 162, 1.18, 200, "🧪", "#a3e635", "공성/화학용해", "poison", burn_dps_ratio=0.34),
            _t("goblin", 4, "다연장 로켓포", "siege", 270, 580, 1.02, 235, "🚀", "#f97316", "장거리로켓", "cannon", air=False, crit_chance=0.18, crit_mult=2.2),
            _t("goblin", 5, "증기 가속기", "siege", 810, 1340, 1.40, 205, "⏱️", "#facc15", "공성/초가속오라", "bullet", aura_range=170, aura_spd_pct=0.28, crit_chance=0.22, crit_mult=2.2),
            _t("goblin", 6, "황금 둠스데이 메카", "siege", 1810, 3250, 1.50, 250, "🤖", "#eab308", "궁극/메카주포", "cannon", lumber=2, ult=True, crit_chance=0.26, crit_mult=2.5, stun_chance=0.18),
        ),
    ),

    # -------------------------------------------------------------------------
    # 13. ARK VALKYRIE SQUAD (관통 단일 특화 · 12초 주기 풀 버스트 폭딜)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="nikke",
        name="방주 발키리 소대",
        subtitle="전원 관통 사격 · 12초 주기 풀 버스트",
        description="전 소대가 정밀 관통 화기를 쓰며, 매 12초마다 4초간 풀 버스트(공+32%/공속+40%/크리+18%)가 발동합니다.",
        icon="🔫",
        color="#ec4899",
        visual_theme="cyber_ark",
        difficulty="표준",
        hidden=False,
        tags=("관통단일", "풀버스트폭딜", "치명·공속↑"),
        trait=RacialTrait(
            name="풀 버스트 체인 (FULL BURST)",
            ip_tag="방주 전술슈팅",
            summary="매 12초마다 4초간 풀 버스트: 전 타워 공+30% · 공속+38% · 치명+16% · 보스 피해+14%!",
            burst_cycle_sec=12.0,
            burst_dur_sec=4.0,
            burst_dmg_bonus=0.30,
            burst_spd_bonus=0.38,
            burst_crit_add=0.16,
            boss_dmg_bonus=0.14,
        ),
        towers=(
            _t("nikke", 1, "붉은 돌격병", "piercing", 10, 11, 1.54, 195, "🔫", "#f43f5e", "관통속사/크리", "bullet", crit_chance=0.14, crit_mult=2.0),
            _t("nikke", 2, "유탄 사수", "piercing", 30, 58, 1.18, 190, "💣", "#f59e0b", "관통/충격탄", "cannon", stun_chance=0.12, stun_dur=0.45),
            _t("nikke", 3, "은빛 저격수", "piercing", 90, 190, 1.15, 235, "🎯", "#f472b6", "장거리/공격오라", "beam", aura_range=160, aura_dmg_pct=0.20),
            _t("nikke", 4, "전술 미니건", "piercing", 270, 315, 1.98, 205, "⚙️", "#38bdf8", "초속사화상", "bullet", burn_dps_ratio=0.25),
            _t("nikke", 5, "홍련 검호", "piercing", 810, 1360, 1.40, 198, "⚔️", "#ef4444", "관통/극치명참", "slash", crit_chance=0.32, crit_mult=2.6),
            _t("nikke", 6, "여명의 필그림", "piercing", 1810, 2760, 1.80, 255, "👼", "#ec4899", "궁극/여신지휘오라", "beam", lumber=2, ult=True, crit_chance=0.28, crit_mult=2.6, aura_range=175, aura_spd_pct=0.22),
        ),
    ),

    # =========================================================================
    # 4 LEGENDARY IP-SAFE HIDDEN FACTIONS (-R Random 15% Chance!)
    # =========================================================================
    # -------------------------------------------------------------------------
    # 14. [HIDDEN] CURSED DOMAIN SORCERERS (마법 단일 · 마면75%관통 + 흑섬스턴)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="hidden_jjk",
        name="[히든] 주령 영역단",
        subtitle="전원 마법 극딜 · 3.2배 암흑섬광 스턴",
        description="★히든! 전원 마법 단일 공격(마면 75% 관통)을 구사하며, 모든 치명타가 3.2배 암흑섬광 + 0.45초 스턴으로 폭발합니다!",
        icon="👁️",
        color="#38bdf8",
        visual_theme="cursed_domain",
        difficulty="히든",
        hidden=True,
        tags=("히든", "마법단일", "3.2배암흑섬광"),
        trait=RacialTrait(
            name="흑섬 각성 · 주력 관통",
            ip_tag="오컬트 주술",
            summary="마법면역 75% 관통 · 치명타 +15% · 모든 치명타 3.2배 암흑섬광 + 0.45초 스턴 · 보스 +22%!",
            magic_pierce=0.75,
            crit_chance_add=0.15,
            crit_black_flash_stun=0.45,
            boss_dmg_bonus=0.22,
        ),
        towers=(
            _t("hidden_jjk", 1, "암흑 권사", "magic", 10, 12, 1.44, 175, "👊", "#fb7185", "마법/섬광타", "ki", crit_chance=0.18, crit_mult=3.2),
            _t("hidden_jjk", 2, "그림자 식신사", "magic", 30, 50, 1.34, 205, "🐺", "#60a5fa", "마법/식신타격", "orb", stun_chance=0.12),
            _t("hidden_jjk", 3, "균열 절단사", "magic", 90, 148, 1.24, 185, "🗡️", "#facc15", "마법/극치명베기", "slash", crit_chance=0.25, crit_mult=3.2),
            _t("hidden_jjk", 4, "순백 영혼포", "magic", 270, 650, 1.16, 230, "💍", "#a78bfa", "마법/공격오라", "beam", aura_range=165, aura_dmg_pct=0.22),
            _t("hidden_jjk", 5, "천수 절단왕", "magic", 810, 1340, 1.56, 220, "🔥", "#ef4444", "마법/연속화상", "slash", burn_dps_ratio=0.35, crit_chance=0.22, crit_mult=3.2),
            _t("hidden_jjk", 6, "창공의 무한술사", "magic", 1810, 2950, 1.82, 260, "👁️", "#a855f7", "히든궁극/자색구체", "ki", lumber=2, ult=True, crit_chance=0.30, crit_mult=3.2),
        ),
    ),

    # -------------------------------------------------------------------------
    # 15. [HIDDEN] COSMIC KI-FIGHTERS (일반 단일 · 매 라운드 무한성장 + 분노)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="hidden_saiyan",
        name="[히든] 성운 초월 무투가",
        subtitle="전원 일반 격투 · 매 웨이브 무한 성장",
        description="★히든! 전원 일반 단일 강타를 사용하며, 매 웨이브 전 타워 공격력 +1.4%(75R 시 +105%) 영구 증폭 & 분노 공속 +25%!",
        icon="⚡",
        color="#facc15",
        visual_theme="cosmic_ki",
        difficulty="히든",
        hidden=True,
        tags=("히든", "일반단일", "무한성장+105%"),
        trait=RacialTrait(
            name="전투민족의 무한 각성",
            ip_tag="우주 무투",
            summary="매 웨이브 공격력 +1.4% 영구 증폭 (75R +105%) · 라이프 감소 시 분노 공속 +25% · 보스 +15%",
            wave_dmg_scaling=0.014,
            rage_spd_bonus=0.25,
            boss_dmg_bonus=0.15,
        ),
        towers=(
            _t("hidden_saiyan", 1, "광륜 원반수", "normal", 10, 13, 1.45, 195, "💿", "#fde047", "일반/기공스턴", "glaive", stun_chance=0.10),
            _t("hidden_saiyan", 2, "나선 관통사", "normal", 30, 50, 1.22, 235, "💚", "#22c55e", "일반/초장거리빔", "beam"),
            _t("hidden_saiyan", 3, "미래 검기전사", "normal", 90, 148, 1.32, 190, "⚔️", "#60a5fa", "일반/극치명검기", "slash", crit_chance=0.24, crit_mult=2.4),
            _t("hidden_saiyan", 4, "섬광의 왕자", "normal", 270, 620, 1.05, 235, "💥", "#3b82f6", "일반/고출력기공포", "beam", crit_chance=0.18, crit_mult=2.3),
            _t("hidden_saiyan", 5, "초월 각성전사", "normal", 810, 1420, 1.45, 225, "⚡", "#f59e0b", "일반/극치명체비례", "ki", crit_chance=0.34, crit_mult=2.8, hp_pct_dmg=0.02),
            _t("hidden_saiyan", 6, "극의 성운 무신", "normal", 1810, 2850, 1.85, 260, "🌟", "#facc15", "히든궁극/은하성구", "ki", lumber=2, ult=True, crit_chance=0.30, crit_mult=2.8),
        ),
    ),

    # -------------------------------------------------------------------------
    # 16. [HIDDEN] ASTRAL HERO VANGUARD ([다중 병종 특성] · 6종 풀세트 +60%)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="hidden_heroes",
        name="[히든] 아스트랄 영웅단",
        subtitle="★ 다중 병종 · 6종 풀세트 공명 +60%",
        description="★히든! 다중 공격타입을 모두 구사하며, 서로 다른 영웅을 모을수록 1종당 전 타워 공격력 +10%(6종 시 +60%)!",
        icon="🛡️",
        color="#ef4444",
        visual_theme="astral_hero",
        difficulty="히든",
        hidden=True,
        tags=("히든", "다중상성", "세트시너지+72%"),
        trait=RacialTrait(
            name="다중 병종 · 성석 공명",
            ip_tag="슈퍼히어로",
            summary="[다중 공격타입] 배치한 서로 다른 종족 영웅 1종당 공격력 +12% (6종 시 +72%) · 5R마다 지원금 +12G",
            unique_tower_dmg_bonus=0.12,
            wave5_bonus_gold=12,
            is_multi_type=True,
        ),
        towers=(
            _t("hidden_heroes", 1, "매의 눈 궁수", "piercing", 10, 13, 1.48, 225, "🏹", "#a855f7", "관통/초장거리", "arrow", crit_chance=0.18, crit_mult=2.2),
            _t("hidden_heroes", 2, "성간 방패기사", "normal", 30, 56, 1.28, 185, "🛡️", "#3b82f6", "일반/방패스턴", "glaive", stun_chance=0.15),
            _t("hidden_heroes", 3, "시간의 대마법사", "magic", 90, 180, 1.24, 215, "⏳", "#22c55e", "마법/비전폭딜", "orb", crit_chance=0.18, crit_mult=2.2),
            _t("hidden_heroes", 4, "분노의 녹색거인", "siege", 270, 760, 0.94, 190, "💚", "#16a34a", "공성/강력스턴(지상)", "cannon", air=False, stun_chance=0.24, stun_dur=0.8),
            _t("hidden_heroes", 5, "강철 아머 슈트", "magic", 810, 1650, 1.56, 235, "🤖", "#ef4444", "마법/코어지휘오라", "beam", aura_range=175, aura_dmg_pct=0.22, aura_spd_pct=0.18),
            _t("hidden_heroes", 6, "천둥망치 성운신", "chaos", 1810, 3180, 1.85, 255, "⚡", "#38bdf8", "히든궁극/혼돈번개", "lightning", lumber=2, ult=True, crit_chance=0.28, crit_mult=2.6, stun_chance=0.18),
        ),
    ),

    # -------------------------------------------------------------------------
    # 17. [HIDDEN] ABYSSAL LEGION ([광역 + 혼돈 단일타입 특성] · 혼돈 지옥불)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="hidden_legion",
        name="[히든] 심연 파괴군단",
        subtitle="★ 혼돈·광역 특화 · 전 방어 100% 지옥불",
        description="★히든! 전 병종이 상성 무시 혼돈(Chaos) 공격과 지옥불 광역(+20% 범위) · 지속 화상(+40%)을 퍼붓는 파괴 군단입니다!",
        icon="👹",
        color="#dc2626",
        visual_theme="abyss_legion",
        difficulty="히든",
        hidden=True,
        tags=("히든", "혼돈·광역특화", "화상+40%"),
        trait=RacialTrait(
            name="혼돈 침식 · 지옥불 광역",
            ip_tag="다크 군단",
            summary="[광역·혼돈 특성] 전 유닛 혼돈(모든 방어 100%·필중) · 광역 범위 +20% · 화상 피해 +40% · 공격력 +10%",
            dmg_mult=1.10,
            dot_mult=1.40,
            splash_mult=1.20,
            is_aoe_trait=True,
        ),
        towers=(
            _t("hidden_legion", 1, "공허 사냥개", "chaos", 10, 13, 1.45, 190, "🐕", "#f87171", "혼돈/지옥어금니", "fire", burn_dps_ratio=0.22),
            _t("hidden_legion", 2, "심연 유혹자", "chaos", 30, 48, 1.24, 205, "💜", "#c084fc", "혼돈/지배일격", "orb", crit_chance=0.16, crit_mult=2.2),
            _t("hidden_legion", 3, "유성 골렘", "chaos", 90, 150, 1.00, 200, "☄️", "#22c55e", "혼돈광역/스턴화상", "fire", splash_radius=82, stun_chance=0.18, burn_dps_ratio=0.36),
            _t("hidden_legion", 4, "파멸의 사령관", "chaos", 270, 560, 1.24, 210, "😈", "#ef4444", "혼돈/공격오라크리", "slash", aura_range=170, aura_dmg_pct=0.25, crit_chance=0.22, crit_mult=2.3),
            _t("hidden_legion", 5, "지옥 불비탑", "chaos", 810, 1460, 1.28, 240, "🌋", "#f97316", "혼돈광역화상", "fire", splash_radius=90, burn_dps_ratio=0.42),
            _t("hidden_legion", 6, "암흑 성전 티탄", "chaos", 1810, 2950, 1.65, 255, "👹", "#dc2626", "히든궁극/광역지옥불", "ki", lumber=2, ult=True, splash_radius=105, crit_chance=0.28, crit_mult=2.6, aura_range=190, aura_dmg_pct=0.22),
        ),
    ),
]

BUILDER_BY_ID: dict[str, BuilderDef] = {b.id: b for b in BUILDERS}
REGULAR_BUILDERS: list[BuilderDef] = [b for b in BUILDERS if not b.hidden]
HIDDEN_BUILDERS: list[BuilderDef] = [b for b in BUILDERS if b.hidden]


def get_builder(builder_id: str) -> BuilderDef:
    return BUILDER_BY_ID.get(builder_id, BUILDERS[0])


def get_tower_blueprint(builder: BuilderDef | None, tower_id: str) -> TowerBlueprint | None:
    if builder is not None:
        bp = builder.get_tower(tower_id)
        if bp is not None:
            return bp
    return SHARED_TOWER_BY_ID.get(tower_id)


def serialize_all_builders(include_hidden: bool = True) -> list[dict]:
    items = BUILDERS if include_hidden else REGULAR_BUILDERS
    return [b.to_dict() for b in items]


def serialize_shared_towers() -> list[dict]:
    return [t.to_dict(None) for t in SHARED_TOWERS]
