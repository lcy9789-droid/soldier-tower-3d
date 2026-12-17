"""17 IP-Safe Original Homage Builders (13 Regular + 4 Hidden) with Strong Racial Passives & Visual Themes.

Every faction pays loving homage to iconic sci-fi, anime, and fantasy archetypes using
100% original trademark-safe names, a distinct 3D architectural `visual_theme`, and a
game-changing engine-enforced `RacialTrait`.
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
    crit_shockwave_ratio: float = 0.0
    crit_black_flash_stun: float = 0.0
    execute_threshold: float = 0.0
    execute_bonus: float = 0.0
    armor_shred_mult: float = 1.0
    vs_slowed_bonus: float = 0.0
    vs_stunned_bonus: float = 0.0
    stun_dur_mult: float = 1.0
    splash_mult: float = 1.0
    soul_stack_per_10kills: float = 0.0
    corpse_explode_chance: float = 0.0
    corpse_explode_pct: float = 0.0
    ramp_per_hit: float = 0.0
    ramp_max: float = 0.0
    boss_dmg_bonus: float = 0.0
    sniper_dist_bonus: float = 0.0
    ignore_evasion: bool = False
    global_enemy_slow: float = 0.0
    global_enemy_armor_shred: float = 0.0
    wave_dmg_scaling: float = 0.0
    rage_spd_bonus: float = 0.0
    unique_tower_dmg_bonus: float = 0.0
    wave5_bonus_gold: int = 0
    burst_cycle_sec: float = 0.0
    burst_dur_sec: float = 0.0
    burst_dmg_bonus: float = 0.0
    burst_spd_bonus: float = 0.0
    burst_crit_add: float = 0.0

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

    def scaled(self, tier_idx: int, mastery: int = 0) -> "TowerAbility":
        t = tier_idx
        m = mastery
        return TowerAbility(
            splash_radius=round(self.splash_radius * (1.0 + 0.10 * t + 0.03 * m), 1) if self.splash_radius else 0.0,
            multishot=(self.multishot + (1 if t >= 2 and self.multishot >= 2 else 0) + (1 if m >= 4 and self.multishot >= 2 else 0)),
            chain_count=(self.chain_count + t + (1 if m >= 3 else 0)) if self.chain_count else 0,
            chain_decay=min(0.92, self.chain_decay + 0.03 * t) if self.chain_count else 0.0,
            crit_chance=min(0.65, round(self.crit_chance + 0.04 * t + 0.015 * m, 3)) if self.crit_chance else 0.0,
            crit_mult=round(self.crit_mult + 0.35 * t + 0.15 * m, 2) if self.crit_chance else 2.0,
            armor_shred=round(self.armor_shred * (1.0 + 0.55 * t + 0.22 * m), 1) if self.armor_shred else 0.0,
            armor_shred_dur=self.armor_shred_dur + 0.5 * t if self.armor_shred else 0.0,
            slow_pct=min(0.62, round(self.slow_pct + 0.07 * t + 0.015 * m, 3)) if self.slow_pct else 0.0,
            slow_dur=self.slow_dur + 0.4 * t if self.slow_pct else 0.0,
            stun_chance=min(0.45, round(self.stun_chance + 0.035 * t + 0.01 * m, 3)) if self.stun_chance else 0.0,
            stun_dur=min(1.4, round(self.stun_dur + 0.12 * t, 2)) if self.stun_chance else 0.0,
            burn_dps_ratio=round(self.burn_dps_ratio * (1.0 + 0.20 * t), 2) if self.burn_dps_ratio else 0.0,
            burn_dur=self.burn_dur,
            hp_pct_dmg=min(0.06, round(self.hp_pct_dmg * (1.0 + 0.25 * t + 0.08 * m), 4)) if self.hp_pct_dmg else 0.0,
            aura_range=round(self.aura_range * (1.0 + 0.08 * t), 1) if self.aura_range else 0.0,
            aura_dmg_pct=round(self.aura_dmg_pct * (1.0 + 0.38 * t + 0.10 * m), 3) if self.aura_dmg_pct else 0.0,
            aura_spd_pct=round(self.aura_spd_pct * (1.0 + 0.38 * t + 0.10 * m), 3) if self.aura_spd_pct else 0.0,
            aura_armor_shred=round(self.aura_armor_shred * (1.0 + 0.50 * t + 0.18 * m), 1) if self.aura_armor_shred else 0.0,
        )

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
    tier_names: tuple[str, str, str]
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

    def effective_build_cost(self, trait: RacialTrait | None = None) -> int:
        cm = trait.cost_mult if trait else 1.0
        # Keep Slot 1 (10G) buildable in pairs with 20G starting gold even for +10% cost factions (Protoss)
        if self.slot == 1 and cm > 1.0:
            return self.cost
        return max(5, int(round(self.cost * cm)))

    def stats_at(self, tier: int, mastery: int = 0, trait: RacialTrait | None = None) -> dict:
        t_idx = max(0, min(2, tier - 1))
        m = max(0, min(6, mastery)) if t_idx == 2 else 0

        # Exact Soldier TD v7.5 per-tier DPS scaling (~2.90x DPS per 3x gold investment!)
        if self.slot == 5:
            # 810G -> +1,000G (1,810G total, ~2.22x DPS) -> +2,430G (4,240G total, ~5.24x DPS)
            tier_dmg_mult = (1.0, 2.08, 4.60)[t_idx]
        elif self.slot == 6:
            # 1,810G -> +2,430G (4,240G total, ~2.35x DPS) -> +4,860G (9,100G total, ~5.36x DPS)
            tier_dmg_mult = (1.0, 2.20, 4.70)[t_idx]
        else:
            # Slots 1-4 (10/30/90/270G): 3x total gold -> 2.91x DPS, 9x total gold -> 8.49x DPS
            tier_dmg_mult = (1.0, 2.72, 7.45)[t_idx]
        mastery_dmg_mult = 1.62 ** m
        dmg_trait = trait.dmg_mult if trait else 1.0
        spd_trait = trait.atk_spd_mult if trait else 1.0
        rng_trait = trait.range_mult if trait else 1.0

        dmg = round(self.damage * tier_dmg_mult * mastery_dmg_mult * dmg_trait, 1)
        spd = round(self.attack_speed * (1.0 + 0.07 * t_idx + 0.03 * m) * spd_trait, 2)
        base_rng = self.range_px * 0.72 * rng_trait
        rng = round(base_rng + 11.0 * t_idx + 3.5 * m, 1)

        ab = self.ability.scaled(t_idx, m)
        ab_dict = dict(ab.__dict__)
        if ab.aura_range > 0:
            ab_dict["aura_range"] = round(ab.aura_range * 0.74, 1)
        if trait:
            if ab.splash_radius > 0 and trait.splash_mult != 1.0:
                ab_dict["splash_radius"] = round(ab.splash_radius * trait.splash_mult, 1)
            if ab.armor_shred > 0 and trait.armor_shred_mult != 1.0:
                ab_dict["armor_shred"] = round(ab.armor_shred * trait.armor_shred_mult, 1)
            if ab.aura_armor_shred > 0 and trait.armor_shred_mult != 1.0:
                ab_dict["aura_armor_shred"] = round(ab.aura_armor_shred * trait.armor_shred_mult, 1)
            if ab.stun_dur > 0 and trait.stun_dur_mult != 1.0:
                ab_dict["stun_dur"] = min(1.8, round(ab.stun_dur * trait.stun_dur_mult, 2))
            if trait.crit_chance_add > 0:
                ab_dict["crit_chance"] = min(0.75, round(ab.crit_chance + trait.crit_chance_add, 3))
                if ab.crit_chance == 0.0:
                    ab_dict["crit_mult"] = 2.0
            if trait.crit_black_flash_stun > 0 and ab_dict["crit_chance"] > 0:
                ab_dict["crit_mult"] = max(ab_dict["crit_mult"], 3.2)
        ab = TowerAbility(**ab_dict)

        base_name = self.tier_names[t_idx]
        name = f"{base_name} +{m}" if m > 0 else base_name
        return {
            "name": name,
            "tier": t_idx + 1,
            "mastery": m,
            "attack_type": self.attack_type,
            "damage": dmg,
            "attack_speed": spd,
            "range": rng,
            "can_hit_air": self.can_hit_air,
            "ability": ab,
        }

    def upgrade_cost(self, current_tier: int, current_mastery: int = 0, trait: RacialTrait | None = None) -> tuple[int, int] | None:
        """Exact Soldier TD v7.5 x3 upgrade ladder (10->30->90->270->810->1,810->2,430->...)."""
        cm = trait.cost_mult if trait else 1.0
        base = self.cost * cm
        if self.slot == 5:
            # 810G -> +1,000G (exact 초월체 step, 1,810G total) -> +2,430G (4,240G total)
            if current_tier == 1:
                return (int(round(1000 * cm)), 0)
            if current_tier == 2:
                return (int(round(2430 * cm)), 0)
            if current_tier == 3 and current_mastery < 6:
                return (int(round(2200 * cm * (1.60 ** current_mastery))), 0)
            return None
        if self.slot == 6:
            # 1,810G Ultimate -> +2,430G -> +4,860G (+1 Lumber) -> Mastery
            if current_tier == 1:
                return (int(round(2430 * cm)), 0)
            if current_tier == 2:
                return (int(round(4860 * cm)), 1)
            if current_tier == 3 and current_mastery < 6:
                gold = int(round(3600 * cm * (1.55 ** current_mastery)))
                lumber = 1 if current_mastery >= 2 else 0
                return (gold, lumber)
            return None
        # Slots 1-4 (10G / 30G / 90G / 270G): T2 = +2x (total 3x), T3 = +6x (total 9x)
        if current_tier == 1:
            return (int(round(base * 2.0)), 0)
        if current_tier == 2:
            return (int(round(base * 6.0)), 0)
        if current_tier == 3 and current_mastery < 6:
            t3_total = base * 9.0
            gold = int(round(t3_total * 0.55 * (1.72 ** current_mastery)))
            return (gold, 0)
        return None

    def to_dict(self, trait: RacialTrait | None = None) -> dict:
        t1 = self.stats_at(1, 0, trait)
        up1 = self.upgrade_cost(1, 0, trait)
        return {
            "id": self.id,
            "slot": self.slot,
            "name": self.tier_names[0],
            "tier_names": list(self.tier_names),
            "attack_type": self.attack_type,
            "cost": self.effective_build_cost(trait),
            "lumber_cost": self.lumber_cost,
            "damage": t1["damage"],
            "attack_speed": t1["attack_speed"],
            "range": t1["range"],
            "can_hit_air": self.can_hit_air,
            "projectile_style": self.projectile_style,
            "color": self.color,
            "icon": self.icon,
            "role_tag": self.role_tag,
            "is_ultimate": self.is_ultimate,
            "ability": t1["ability"].to_dict(),
            "next_upgrade_cost": up1[0] if up1 else None,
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
        return None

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
    names: tuple[str, str, str],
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
        tier_names=names,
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
    )


# =============================================================================
# 12 REGULAR IP-SAFE HOMAGE FACTIONS + 4 LEGENDARY HIDDEN FACTIONS
# =============================================================================
BUILDERS: list[BuilderDef] = [
    # -------------------------------------------------------------------------
    # 1. STARFRONT MARINE CORPS (SF 해병대 · 강화복 & 공성전차 오마주)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="soldier",
        name="성간 방위 사단",
        subtitle="강화복 해병대 & 중장갑 포격 화력망",
        description="타워를 킬포켓에 촘촘히 붙여 지을수록 화력이 폭발하는 SF 밀리터리 화력 진영입니다.",
        icon="🎖️",
        color="#3b82f6",
        visual_theme="scifi_bunker",
        difficulty="입문",
        hidden=False,
        tags=("SF밀리터리", "공속+22%", "밀집시너지"),
        trait=RacialTrait(
            name="전술 화력망",
            ip_tag="SF 밀리터리",
            summary="전 타워 공속 +22% · 인접 아군 타워 1기당 공격력 +7% (최대 +28%)",
            atk_spd_mult=1.22,
            adjacent_dmg_per_tower=0.07,
        ),
        towers=(
            _t("soldier", 1, ("강화복 해병", "특수전 보병", "사단 특공대"), "piercing", 10, 10, 1.42, 185, "🔫", "#60a5fa", "관통/초속사", "bullet", crit_chance=0.14, crit_mult=2.0),
            _t("soldier", 2, ("화염방사병", "소이탄 기갑병", "화염 파쇄대"), "normal", 30, 42, 1.05, 145, "🔥", "#f97316", "방깎/화염광역", "fire", splash_radius=58, armor_shred=4.5, burn_dps_ratio=0.22),
            _t("soldier", 3, ("전술 정찰위성", "전자전 위성", "궤도 지휘선"), "magic", 90, 108, 1.10, 195, "🛰️", "#38bdf8", "슬로우/공속오라", "beam", slow_pct=0.30, aura_range=150, aura_spd_pct=0.16),
            _t("soldier", 4, ("중장갑 공성전차", "쌍열 포격전차", "강철 요새포"), "siege", 270, 552, 0.68, 255, "🚜", "#f59e0b", "초장거리공성", "cannon", air=False, splash_radius=82),
            _t("soldier", 5, ("은신 저격요원", "유령 스나이퍼", "궤도 암살관"), "normal", 810, 956, 1.22, 225, "🎯", "#93c5fd", "방깎/치명타", "beam", armor_shred=6.5, crit_chance=0.28, crit_mult=2.5),
            _t("soldier", 6, ("성간 순양전함", "발키리 기함", "항성 파괴함"), "chaos", 1810, 1258, 1.95, 255, "🛸", "#fde047", "궁극/궤도포격", "beam", lumber=2, ult=True, multishot=3, splash_radius=72, armor_shred=8.0, hp_pct_dmg=0.018),
        ),
    ),

    # -------------------------------------------------------------------------
    # 2. ASTRAL PSIONIC ORDER (고대 성좌 사이오닉 · 황금 수정탑 오마주)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="protoss",
        name="성좌 수호 기사단",
        subtitle="황금 수정탑 & 사이오닉 마면관통 정예",
        description="비용은 +10% 비싸지만 압도적 사거리와 위력, 그리고 마법면역을 뚫는 성좌 에너지를 발사합니다.",
        icon="⚡",
        color="#eab308",
        visual_theme="astral_pylon",
        difficulty="표준",
        hidden=False,
        tags=("사이오닉SF", "사거리+18%", "마면관통"),
        trait=RacialTrait(
            name="성좌의 광휘",
            ip_tag="사이오닉 SF",
            summary="전 타워 사거리 +18% · 공격력 +15% · 마법이 마법면역 45% 관통 (비용 +10%)",
            dmg_mult=1.15,
            range_mult=1.18,
            cost_mult=1.10,
            magic_pierce=0.45,
        ),
        towers=(
            _t("protoss", 1, ("차원 추적병", "성좌 사수", "공허 점멸사"), "piercing", 10, 13, 1.32, 195, "💠", "#38bdf8", "장거리관통", "beam"),
            _t("protoss", 2, ("광선 검투사", "황금 백부장", "성좌 근위대"), "normal", 30, 54, 1.08, 168, "⚔️", "#facc15", "일반/광역방깎/스턴", "slash", splash_radius=50, armor_shred=5.5, stun_chance=0.12),
            _t("protoss", 3, ("역장 수정탑", "위상 파수기", "빛의 오벨리스크"), "magic", 90, 117, 1.15, 200, "🔮", "#60a5fa", "역장슬로우/오라", "beam", slow_pct=0.34, aura_range=155, aura_dmg_pct=0.18),
            _t("protoss", 4, ("폭풍 대현자", "성좌 폭풍사", "빛의 합체령"), "magic", 270, 365, 1.05, 210, "⚡", "#818cf8", "체인폭풍/광역", "lightning", chain_count=4, splash_radius=62),
            _t("protoss", 5, ("열광선 거신", "정화자 보행기", "태양 광선거신"), "siege", 810, 1237, 0.92, 240, "🦿", "#fb923c", "공성열광선", "beam", splash_radius=88, burn_dps_ratio=0.32),
            _t("protoss", 6, ("황금 항공모함", "성좌 기함", "천공의 창"), "chaos", 1810, 1481, 1.75, 255, "✨", "#fde047", "궁극/요격기멀티", "beam", lumber=2, ult=True, multishot=4, chain_count=2, armor_shred=9.0, aura_range=170, aura_dmg_pct=0.20),
        ),
    ),

    # -------------------------------------------------------------------------
    # 3. HIVE BIO-SWARM (생체 군체 · 초저가 물량 & 선클 2배 오마주)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="zerg",
        name="군체 포식자 군단",
        subtitle="저비용 생체 물량 & 선클리어 2배 속공",
        description="타워 비용 -22%와 선클리어 보너스 2배로 초반부터 상대를 웨이브 중첩으로 몰아붙입니다.",
        icon="🕷️",
        color="#a855f7",
        visual_theme="bio_hive",
        difficulty="입문",
        hidden=False,
        tags=("생체군단", "비용-22%", "선클2배"),
        trait=RacialTrait(
            name="생체 군체 증식",
            ip_tag="생체 군단",
            summary="타워 건설·강화 비용 -22% · 선클리어 보너스 2배(+32%) · 독/화상 피해 +60%",
            cost_mult=0.78,
            first_clear_mult=2.0,
            dot_mult=1.60,
        ),
        towers=(
            _t("zerg", 1, ("칼날 유충굴", "광폭 맹수굴", "폭주 군체"), "normal", 10, 11, 1.68, 155, "🦂", "#c084fc", "초속사/물량", "poison", burn_dps_ratio=0.20),
            _t("zerg", 2, ("독가시 사수", "뼈가시 포수", "맹독 도살자"), "piercing", 30, 40, 1.38, 195, "🐍", "#22c55e", "대공관통/맹독", "poison", burn_dps_ratio=0.28, slow_pct=0.18),
            _t("zerg", 3, ("산성 포자낭", "부식 맹독충", "용해 폭탄굴"), "magic", 90, 136, 1.02, 185, "🧪", "#a3e635", "광역방깎/슬로우", "poison", splash_radius=74, armor_shred=6.0, slow_pct=0.28, burn_dps_ratio=0.35),
            _t("zerg", 4, ("잠복 가시충", "지하 가시지옥", "심연의 송곳니"), "siege", 270, 540, 0.85, 195, "🪲", "#9333ea", "공성스턴광역", "cannon", air=False, splash_radius=78, stun_chance=0.18),
            _t("zerg", 5, ("날개 포식자", "군체 비룡", "거대 레비아탄"), "piercing", 810, 722, 1.48, 210, "🦇", "#e879f9", "5연쇄튕김", "glaive", multishot=2, chain_count=4, chain_decay=0.84),
            _t("zerg", 6, ("군체의 칼날여왕", "원시 군체여왕", "진화의 정점"), "chaos", 1810, 1471, 1.75, 240, "👑", "#d946ef", "궁극/생체연쇄", "lightning", lumber=2, ult=True, multishot=3, chain_count=3, armor_shred=9.0, stun_chance=0.18),
        ),
    ),

    # -------------------------------------------------------------------------
    # 4. GOLDEN SEA CORSAIRS (대항해 해적 모험 · 현상금 & 패기 충격파 오마주)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="strawhat",
        name="대해적 황금선단",
        subtitle="현상금 골드 보너스 & 패왕의 기백",
        description="적 처치 골드 +15%, 보스 처치 시 나무 +1! 치명타마다 패왕의 광역 충격파가 터집니다.",
        icon="🏴‍☠️",
        color="#ef4444",
        visual_theme="pirate_deck",
        difficulty="표준",
        hidden=False,
        tags=("해적모험", "처치골드+15%", "치명충격파"),
        trait=RacialTrait(
            name="패왕의 기백 & 현상금",
            ip_tag="해적 모험",
            summary="적 처치 골드 +15% · 보스 처치 시 나무 +1 추가 · 크리티컬 시 주변 75px에 45% 광역 충격파",
            kill_gold_mult=1.15,
            boss_extra_lumber=1,
            crit_shockwave_ratio=0.45,
        ),
        towers=(
            _t("strawhat", 1, ("돛대 저격수", "가면 명사수", "신궁 항해사"), "piercing", 10, 13, 1.38, 215, "🎯", "#fde047", "장거리관통/크리", "arrow", crit_chance=0.18, crit_mult=2.1),
            _t("strawhat", 2, ("뇌운 항해사", "폭풍 기상술사", "천후의 마녀"), "magic", 30, 45, 1.15, 200, "⚡", "#38bdf8", "번개체인/슬로우", "lightning", chain_count=3, slow_pct=0.30),
            _t("strawhat", 3, ("불꽃 격투가", "적염 발차기", "푸른불꽃 요리사"), "normal", 90, 159, 1.25, 160, "🔥", "#fb923c", "방깎/화염크리", "fire", armor_shred=6.0, burn_dps_ratio=0.30, crit_chance=0.20, crit_mult=2.2),
            _t("strawhat", 4, ("강철 함포병", "장갑 중포수", "황금 기함 주포"), "siege", 270, 574, 0.80, 230, "💣", "#60a5fa", "공성함포광역", "cannon", splash_radius=82),
            _t("strawhat", 5, ("삼검류 대검사", "흑도 사자베기", "지옥의 삼검왕"), "normal", 810, 1034, 1.35, 175, "⚔️", "#22c55e", "극치명타/참격", "slash", crit_chance=0.36, crit_mult=2.8, armor_shred=5.0),
            _t("strawhat", 6, ("태양의 선장", "해방의 전사", "황금 해적왕"), "chaos", 1810, 1670, 1.65, 240, "☀️", "#ef4444", "궁극/패왕폭발", "ki", lumber=2, ult=True, splash_radius=92, crit_chance=0.34, crit_mult=2.8, stun_chance=0.22, armor_shred=9.0),
        ),
    ),

    # -------------------------------------------------------------------------
    # 5. DAWN BLADE-SLAYERS (동양 호흡 검술 · 일섬 처형 오마주)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="demonslayer",
        name="여명 귀검단",
        subtitle="동양 호흡 검술 & 빈사 적 일섬 처형",
        description="체력 25% 이하의 적에게 +75% 처형 폭딜을 가하며, 모든 타워에 치명타 +12%가 기본 적용됩니다.",
        icon="⚔️",
        color="#f43f5e",
        visual_theme="eastern_shrine",
        difficulty="표준",
        hidden=False,
        tags=("동양검술", "처형+75%", "기본크리+12%"),
        trait=RacialTrait(
            name="극의 호흡 · 일섬 처형",
            ip_tag="동양 검술",
            summary="HP 25% 이하 적 피해 +75% (보스 +35%) · 전 타워 치명타 확률 +12% 기본 부여",
            crit_chance_add=0.12,
            execute_threshold=0.25,
            execute_bonus=0.75,
        ),
        towers=(
            _t("demonslayer", 1, ("벽력 뇌검사", "화뢰 일섬", "번개의 검성"), "piercing", 10, 12, 1.48, 190, "⚡", "#facc15", "초고속체인", "lightning", chain_count=2, crit_chance=0.12, crit_mult=2.2),
            _t("demonslayer", 2, ("잔물결 수검사", "청류 검객", "고요한 수면검"), "magic", 30, 43, 1.15, 195, "🌊", "#38bdf8", "극슬로우/참격", "frost", slow_pct=0.38, slow_dur=3.8, splash_radius=55),
            _t("demonslayer", 3, ("자수정 독검사", "등꽃 맹독침", "나비의 검무"), "piercing", 90, 128, 1.32, 195, "🦋", "#c084fc", "극방깎/맹독", "poison", armor_shred=6.5, burn_dps_ratio=0.35),
            _t("demonslayer", 4, ("홍련 염검사", "연옥 화염참", "불타는 심장"), "siege", 270, 558, 0.88, 200, "🔥", "#f97316", "화염참격광역", "slash", splash_radius=82, burn_dps_ratio=0.34, crit_chance=0.16, crit_mult=2.3),
            _t("demonslayer", 5, ("폭음 쌍검사", "화려한 폭음참", "선율의 검무"), "normal", 810, 994, 1.38, 185, "💥", "#f43f5e", "스턴/공속오라", "slash", splash_radius=65, stun_chance=0.18, aura_range=155, aura_spd_pct=0.20),
            _t("demonslayer", 6, ("여명의 시초검", "내비치는 눈", "태양의 검성"), "chaos", 1810, 1570, 1.95, 240, "☀️", "#fb7185", "궁극/태양참격", "slash", lumber=2, ult=True, multishot=2, crit_chance=0.32, crit_mult=3.0, armor_shred=9.5, burn_dps_ratio=0.40),
        ),
    ),

    # -------------------------------------------------------------------------
    # 6. FROST THRONE NECROPOLIS (다크 판타지 서리 언데드 · 극방깎 & 빙결 증폭)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="undead",
        name="서리왕좌 망령군",
        subtitle="혹한 극방깎 & 빙결 피해 증폭 제왕",
        description="방어력 감소 효과 +50% 증폭 + 감속된 적에게 추가 피해 +32%! 후반 고방어 75R 최강 수비 진영입니다.",
        icon="💀",
        color="#6366f1",
        visual_theme="frost_necro",
        difficulty="표준",
        hidden=False,
        tags=("다크판타지", "방깎+50%", "슬로우추가딜"),
        trait=RacialTrait(
            name="혹한의 절대저주",
            ip_tag="다크 판타지",
            summary="모든 방깎 수치 +50% 증폭 · 슬로우 상태의 적에게 모든 피해 +32%",
            armor_shred_mult=1.50,
            vs_slowed_bonus=0.32,
        ),
        towers=(
            _t("undead", 1, ("지하 거미사수", "망령 궁수", "서리 저격령"), "piercing", 10, 13, 1.28, 190, "🕷️", "#818cf8", "대공/거미줄", "poison", slow_pct=0.20),
            _t("undead", 2, ("원령 비명탑", "저주의 탑", "죽음의 속삭임"), "magic", 30, 35, 1.15, 195, "👻", "#a78bfa", "초극방깎", "orb", armor_shred=6.5, armor_shred_dur=6.5),
            _t("undead", 3, ("역병 거인", "부패의 수호자", "독안개 거신"), "normal", 90, 176, 0.94, 150, "☣️", "#84cc16", "역병광역", "poison", air=False, splash_radius=74, burn_dps_ratio=0.30),
            _t("undead", 4, ("흑요석 오벨리스크", "영혼 석상", "망령의 첨탑"), "siege", 270, 421, 0.95, 215, "🗿", "#6366f1", "공성/공속오라", "orb", aura_range=155, aura_spd_pct=0.22, splash_radius=58),
            _t("undead", 5, ("서리 골룡", "빙하 고룡", "만년설 뼈드래곤"), "magic", 810, 1296, 0.88, 225, "🐉", "#38bdf8", "광역빙결/폭딜", "frost", splash_radius=84, slow_pct=0.40, slow_dur=4.2),
            _t("undead", 6, ("서리왕좌 대군주", "빙결의 룬황제", "불멸의 서리왕"), "chaos", 1810, 1630, 1.55, 245, "👑", "#7dd3fc", "궁극/서리룬방깎", "frost", lumber=2, ult=True, splash_radius=92, slow_pct=0.46, armor_shred=11.0, aura_range=180, aura_armor_shred=5.5),
        ),
    ),

    # -------------------------------------------------------------------------
    # 7. ABYSS SHADOW SOVEREIGN (현대 헌터 그림자 군주 · 킬 영구성장 & 시체폭발)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="shadow",
        name="심연 그림자단",
        subtitle="영혼 수확 킬 성장 & 그림자 연쇄폭발",
        description="적을 처치할수록 타워가 영구 성장(최대 +45%)하며, 18% 확률로 시체 그림자 폭발을 일으킵니다.",
        icon="🌑",
        color="#7c3aed",
        visual_theme="shadow_throne",
        difficulty="숙련",
        hidden=False,
        tags=("헌터판타지", "킬영구성장", "시체폭발"),
        trait=RacialTrait(
            name="각성 · 그림자 수확",
            ip_tag="헌터 판타지",
            summary="타워 10킬당 공격력 +1.5% 영구 성장 (최대 +45%) · 처치 시 18% 확률로 80px 그림자 폭발(최대HP 6%)",
            soul_stack_per_10kills=0.015,
            corpse_explode_chance=0.18,
            corpse_explode_pct=0.06,
        ),
        towers=(
            _t("shadow", 1, ("그림자 단검수", "암살 그림자", "독니 쌍단검"), "piercing", 10, 13, 1.45, 180, "🗡️", "#a78bfa", "고속참격/독", "slash", burn_dps_ratio=0.18),
            _t("shadow", 2, ("철갑 수호령", "강철 그림자기사", "도발의 방패령"), "normal", 30, 54, 1.05, 150, "🛡️", "#6366f1", "방깎/스턴", "slash", armor_shred=5.5, stun_chance=0.16),
            _t("shadow", 3, ("진홍 주술령", "탐욕의 화염령", "주홍빛 찬가"), "magic", 90, 154, 1.08, 200, "🔥", "#c084fc", "화염광역/슬로우", "fire", splash_radius=76, slow_pct=0.28, burn_dps_ratio=0.30),
            _t("shadow", 4, ("혈검 기사단장", "진홍의 기사령", "심연의 대검사"), "normal", 270, 414, 1.32, 185, "⚔️", "#ef4444", "극크리/바운스", "slash", chain_count=2, crit_chance=0.28, crit_mult=2.6),
            _t("shadow", 5, ("폭식 개미군주", "충왕 그림자", "절대 포식령"), "siege", 810, 903, 1.55, 205, "🐜", "#8b5cf6", "초고속멀티/공성", "slash", multishot=3, armor_shred=6.0, crit_chance=0.20, crit_mult=2.3),
            _t("shadow", 6, ("심연의 그림자황제", "죽음의 대군주", "완전한 그림자왕"), "chaos", 1810, 1590, 1.85, 245, "🌑", "#7c3aed", "궁극/군주의영역", "orb", lumber=2, ult=True, multishot=3, splash_radius=82, aura_range=175, aura_dmg_pct=0.24, armor_shred=9.0),
        ),
    ),

    # -------------------------------------------------------------------------
    # 8. HEXTECH GEAR LEAGUE (마법공학 챔피언 연맹 · 연속 타격 가속 + 정밀 치명타)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="lol",
        name="헥스 기어 연맹",
        subtitle="마법공학 연속타격 가속 & 정밀 치명타",
        description="같은 대상을 연속 공격할수록 피해가 최대 +42%까지 폭증하고 치명타가 강화되어 보스와 탱커를 갈아버립니다.",
        icon="🔮",
        color="#06b6d4",
        visual_theme="hextech_clock",
        difficulty="표준",
        hidden=False,
        tags=("마법공학", "연속타격+42%", "치명타+8%"),
        trait=RacialTrait(
            name="연속 가속 & 마법공학",
            ip_tag="마법공학",
            summary="동일 대상 연속 타격 시 피해 +6% 중첩 (최대 +42% 보스 특화) · 전 타워 치명타 +8%",
            ramp_per_hit=0.06,
            ramp_max=0.42,
            crit_chance_add=0.08,
        ),
        towers=(
            _t("lol", 1, ("보안관 저격포", "마법공학 소총수", "정밀 헤드샷"), "piercing", 10, 13, 1.32, 220, "🎯", "#38bdf8", "초장거리헤드샷", "bullet", crit_chance=0.20, crit_mult=2.2),
            _t("lol", 2, ("서리 여왕궁", "만년빙 궁수", "수정 얼음화살"), "piercing", 30, 38, 1.25, 205, "❄️", "#7dd3fc", "멀티극슬로우", "frost", multishot=2, slow_pct=0.34, stun_chance=0.10),
            _t("lol", 3, ("단두대 도끼병", "철혈 처형인", "선혈의 회전도끼"), "normal", 90, 170, 1.05, 155, "🪓", "#ef4444", "극방깎/출혈", "slash", armor_shred=6.5, burn_dps_ratio=0.35),
            _t("lol", 4, ("자동 공학포탑", "최첨단 헥스기어", "마법공학 오라탑"), "magic", 270, 296, 1.28, 200, "🔧", "#facc15", "공속오라/미사일", "beam", aura_range=160, aura_spd_pct=0.22, multishot=2),
            _t("lol", 5, ("난폭 로켓포수", "광란의 쌍포", "초토화 네온로켓"), "siege", 810, 1221, 0.96, 235, "🚀", "#ec4899", "광역공성/크리", "cannon", splash_radius=88, crit_chance=0.18, crit_mult=2.2),
            _t("lol", 6, ("성운의 창조룡", "은하수 폭풍룡", "천상 강림핵"), "chaos", 1810, 1650, 1.62, 250, "🌌", "#06b6d4", "궁극/별빛광역", "beam", lumber=2, ult=True, splash_radius=98, slow_pct=0.35, hp_pct_dmg=0.02, armor_shred=8.5),
        ),
    ),

    # -------------------------------------------------------------------------
    # 9. RED-FANG WARCLAN (정통 판타지 오크/토템 전사 · 극스턴 & 광역)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="tauren",
        name="붉은송곳니 부족",
        subtitle="대지분쇄 스턴 & 광역 화력 증폭",
        description="스턴 시간 +45%, 광역 범위 +25%, 스턴된 적에게 +40% 추가 피해로 킬포켓을 분쇄합니다.",
        icon="🐂",
        color="#dc2626",
        visual_theme="tribal_totem",
        difficulty="입문",
        hidden=False,
        tags=("하이판타지", "스턴+45%", "광역+25%"),
        trait=RacialTrait(
            name="전투 광기 · 대지강타",
            ip_tag="하이 판타지",
            summary="스턴 지속시간 +45% · 광역(스플래시) 범위 +25% · 스턴된 적에게 추가 피해 +40%",
            stun_dur_mult=1.45,
            splash_mult=1.25,
            vs_stunned_bonus=0.40,
        ),
        towers=(
            _t("tauren", 1, ("붉은 도끼병", "광전 도끼전사", "전쟁노래 용사"), "normal", 10, 18, 1.10, 172, "🪓", "#f87171", "일반/광역스턴", "slash", splash_radius=46, stun_chance=0.14, stun_dur=0.55),
            _t("tauren", 2, ("정글 투창수", "광란의 창투사", "그림자 투창병"), "piercing", 30, 40, 1.40, 195, "🪃", "#2dd4bf", "대공관통/화상", "arrow", burn_dps_ratio=0.22),
            _t("tauren", 3, ("전쟁북 토템", "고대의 전쟁북", "부족의 함성"), "normal", 90, 107, 1.02, 175, "🥁", "#fb923c", "방깎/공격오라", "bolt", armor_shred=5.5, aura_range=155, aura_dmg_pct=0.22),
            _t("tauren", 4, ("폭풍 주술사", "천둥 토템탑", "대지 예언자"), "magic", 270, 320, 1.18, 205, "⚡", "#38bdf8", "체인/슬로우", "lightning", chain_count=3, slow_pct=0.24),
            _t("tauren", 5, ("대지분쇄 거인", "선조 황소전사", "태고의 파쇄자"), "siege", 810, 1444, 0.80, 180, "🔨", "#b45309", "초광역스턴/공성", "cannon", air=False, splash_radius=85, stun_chance=0.24, stun_dur=0.80),
            _t("tauren", 6, ("전쟁노래 대족장", "피의 함성군주", "전설의 전쟁신"), "chaos", 1810, 1908, 1.38, 230, "👹", "#dc2626", "궁극/광역스턴오라", "cannon", lumber=2, ult=True, splash_radius=95, stun_chance=0.24, crit_chance=0.25, crit_mult=2.5, aura_range=165, aura_dmg_pct=0.25),
        ),
    ),

    # -------------------------------------------------------------------------
    # 10. PRISMATIC DRAGON SANCTUM (정통 용족 · 보스 학살자)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="dragon",
        name="오색 고룡 성소",
        subtitle="고룡의 위압 · 보스 +45% 초월 학살",
        description="공속은 -8% 느리지만 보스에게 +45% 초월 피해와 +20% 확장된 초대형 브레스를 퍼붓습니다.",
        icon="🐉",
        color="#e11d48",
        visual_theme="dragon_altar",
        difficulty="숙련",
        hidden=False,
        tags=("드래곤판타지", "보스딜+45%", "브레스광역"),
        trait=RacialTrait(
            name="고룡의 위압 · 보스 학살",
            ip_tag="드래곤 판타지",
            summary="보스 대상 피해 +45% · 모든 광역 범위 +20% (단, 기본 공속 -8%)",
            boss_dmg_bonus=0.45,
            splash_mult=1.20,
            atk_spd_mult=0.92,
        ),
        towers=(
            _t("dragon", 1, ("화염 유룡", "붉은 비룡", "열화 드레이크"), "piercing", 10, 16, 1.25, 200, "🐲", "#fb7185", "관통/화염", "fire", burn_dps_ratio=0.24),
            _t("dragon", 2, ("청옥 비룡", "마력의 비룡", "비전 수호룡"), "magic", 30, 47, 1.12, 215, "💎", "#60a5fa", "마법광역/슬로우", "frost", slow_pct=0.32, splash_radius=58),
            _t("dragon", 3, ("시간의 황동룡", "모래시계 용", "영원의 시간룡"), "magic", 90, 127, 1.15, 215, "⏳", "#fbbf24", "시간감속/공속오라", "beam", slow_pct=0.36, aura_range=165, aura_spd_pct=0.24),
            _t("dragon", 4, ("흑요 화산룡", "대격변 암흑룡", "파괴자의 비늘"), "normal", 270, 473, 1.05, 205, "🖤", "#94a3b8", "극방깎/일반", "fire", armor_shred=8.0, splash_radius=60),
            _t("dragon", 5, ("진홍 고룡", "생명의 화염룡", "태양빛 고룡"), "siege", 810, 1624, 0.85, 250, "🐉", "#e11d48", "초대형브레스", "fire", splash_radius=95, burn_dps_ratio=0.38, crit_chance=0.22, crit_mult=2.3),
            _t("dragon", 6, ("오색 시조룡", "다섯 위상의 왕", "태초의 오색용"), "chaos", 1810, 2100, 1.48, 265, "🌈", "#f43f5e", "궁극/오색브레스", "fire", lumber=2, ult=True, splash_radius=105, armor_shred=10.5, slow_pct=0.35, crit_chance=0.26, crit_mult=2.5),
        ),
    ),

    # -------------------------------------------------------------------------
    # 11. MOONLIGHT SENTINELS (숲의 엘프 감시단 · 원거리 저격 증폭 & 필중)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="warden",
        name="달빛 감시단",
        subtitle="월광 원거리 증폭 & 회피 100% 필중",
        description="적이 멀리 있을수록 최대 +45%까지 피해가 증폭되며 회피 웨이브를 100% 관통합니다.",
        icon="🌙",
        color="#10b981",
        visual_theme="moon_spire",
        difficulty="표준",
        hidden=False,
        tags=("엘프판타지", "원거리+45%", "필중"),
        trait=RacialTrait(
            name="월광 저격 · 필중",
            ip_tag="엘프 판타지",
            summary="타워-적 거리가 멀수록 피해 최대 +45% 증폭 · 적의 회피 특성 완전 무시",
            sniper_dist_bonus=0.45,
            ignore_evasion=True,
        ),
        towers=(
            _t("warden", 1, ("월광 명사수", "은빛 궁수", "별빛 근위궁수"), "piercing", 10, 12, 1.45, 215, "🏹", "#34d399", "장거리관통", "arrow"),
            _t("warden", 2, ("초승달 투척수", "달빛 검륜수", "은빛 사냥꾼"), "normal", 30, 38, 1.28, 175, "🌙", "#a78bfa", "바운스/검륜", "glaive", chain_count=2, chain_decay=0.84),
            _t("warden", 3, ("숲의 수호정령", "에메랄드 요정", "자연의 현자"), "magic", 90, 105, 1.20, 200, "🍃", "#4ade80", "독/슬로우/방깎", "poison", slow_pct=0.32, armor_shred=4.5, burn_dps_ratio=0.24),
            _t("warden", 4, ("고대 달빛노포", "은빛 투석기", "성림 공성포"), "siege", 270, 524, 0.78, 250, "⚙️", "#94a3b8", "초장거리공성", "cannon", splash_radius=68),
            _t("warden", 5, ("복수의 감시관", "달그림자 칼날", "심야 암살자"), "normal", 810, 1029, 1.38, 185, "🗡️", "#10b981", "극치명타/참격", "slash", crit_chance=0.34, crit_mult=2.8, armor_shred=4.5),
            _t("warden", 6, ("밤의 쌍검 화신", "월식의 악마사냥꾼", "어둠의 군주"), "chaos", 1810, 1431, 2.05, 245, "😈", "#059669", "궁극/혼돈검륜", "glaive", lumber=2, ult=True, multishot=2, crit_chance=0.36, crit_mult=3.0, armor_shred=8.5),
        ),
    ),

    # -------------------------------------------------------------------------
    # 12. GOLDEN GEAR CARTEL (황금 톱니 상단 · 처치 골드 +22% & 95% 환급)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="goblin",
        name="황금 톱니 상단",
        subtitle="처치 골드 +22% & 95% 환급 리모델링",
        description="적 처치 골드 +22%, 타워 판매 환급률 95%(기본 80%)! 손실 없이 배치를 갈아엎으며 화력을 쏟아붓는 공학 재벌입니다.",
        icon="💰",
        color="#f59e0b",
        visual_theme="gold_cartel",
        difficulty="숙련",
        hidden=False,
        tags=("공학재벌", "처치골드+22%", "환급95%"),
        trait=RacialTrait(
            name="황금 만능주의",
            ip_tag="공학 재벌",
            summary="적 처치 골드 +22% · 타워 판매 환급률 95% (기본 80% 대비 자유로운 배치 리모델링)",
            kill_gold_mult=1.22,
            sell_refund_rate=0.95,
        ),
        towers=(
            _t("goblin", 1, ("개틀링 자동포", "황금 기관포", "초고속 발칸"), "piercing", 10, 9, 1.95, 180, "🔧", "#fde047", "초속사/관통/크리", "bullet", crit_chance=0.14, crit_mult=2.0),
            _t("goblin", 2, ("회전 톱날기", "중장갑 절단기", "티타늄 분쇄기"), "normal", 30, 56, 1.05, 175, "⚙️", "#fb923c", "일반/광역출혈방깎", "glaive", splash_radius=54, armor_shred=5.5, burn_dps_ratio=0.25),
            _t("goblin", 3, ("산성 연금포", "독극물 분사기", "황금 부식폭탄"), "magic", 90, 128, 1.02, 195, "🧪", "#a3e635", "광역방깎/슬로우", "poison", splash_radius=75, armor_shred=6.0, slow_pct=0.26),
            _t("goblin", 4, ("다연장 로켓포", "융단 폭격포", "황금 미사일포"), "siege", 270, 431, 0.88, 235, "🚀", "#f97316", "멀티로켓공성", "cannon", multishot=2, splash_radius=70),
            _t("goblin", 5, ("증기 가속기", "태엽 공학오라", "하이퍼 발전탑"), "normal", 810, 815, 1.35, 190, "⏱️", "#facc15", "초고속오라/크리", "bullet", aura_range=165, aura_spd_pct=0.28, crit_chance=0.22, crit_mult=2.2),
            _t("goblin", 6, ("황금 둠스데이 메카", "타이탄 파쇄기", "핵융합 포트리스"), "chaos", 1810, 1869, 1.42, 245, "🤖", "#eab308", "궁극/핵미사일", "cannon", lumber=2, ult=True, multishot=2, splash_radius=95, armor_shred=9.5, stun_chance=0.18),
        ),
    ),

    # -------------------------------------------------------------------------
    # 13. ARK VALKYRIE SQUAD (방주 전술 미소녀 건슈터 오마주 · 풀 버스트 체인)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="nikke",
        name="방주 발키리 소대",
        subtitle="풀 버스트 체인 & 전술 화력 집중",
        description="12초마다 4초간 풀 버스트 발동! 전 소대 공격력 +28%, 공속 +35%, 치명타 +15%가 폭발하는 전술 사격 소대입니다.",
        icon="🔫",
        color="#ec4899",
        visual_theme="cyber_ark",
        difficulty="표준",
        hidden=False,
        tags=("방주슈팅", "풀버스트폭딜", "치명·공속↑"),
        trait=RacialTrait(
            name="풀 버스트 체인 (FULL BURST)",
            ip_tag="방주 전술슈팅",
            summary="매 12초마다 4초간 풀 버스트 발동: 전 타워 공격력 +28% · 공속 +35% · 치명타 확률 +15% 폭증!",
            burst_cycle_sec=12.0,
            burst_dur_sec=4.0,
            burst_dmg_bonus=0.28,
            burst_spd_bonus=0.35,
            burst_crit_add=0.15,
        ),
        towers=(
            _t("nikke", 1, ("붉은 돌격병", "카운터스 돌격병", "진홍의 지휘병"), "piercing", 10, 11, 1.55, 190, "🔫", "#f43f5e", "관통속사/크리", "bullet", crit_chance=0.14, crit_mult=2.0),
            _t("nikke", 2, ("유탄 사수", "중화기 유탄병", "전술 파쇄 사수"), "normal", 30, 50, 1.02, 188, "💣", "#f59e0b", "일반광역/방깎스턴", "cannon", splash_radius=58, armor_shred=5.0, stun_chance=0.10, stun_dur=0.45),
            _t("nikke", 3, ("은빛 저격수", "바이저 스나이퍼", "백설 관통저격수"), "magic", 90, 146, 0.98, 230, "🎯", "#f472b6", "장거리/슬로우오라", "beam", slow_pct=0.34, aura_range=155, aura_dmg_pct=0.18),
            _t("nikke", 4, ("전술 미니건", "쌍열 개틀링병", "기계날개 중화기"), "piercing", 270, 185, 1.95, 200, "⚙️", "#38bdf8", "멀티속사/화상", "bullet", multishot=2, burn_dps_ratio=0.22),
            _t("nikke", 5, ("홍련 검호", "화무십일홍 검객", "전설의 방랑검호"), "siege", 810, 940, 1.32, 190, "⚔️", "#ef4444", "광역공성/극치명", "slash", splash_radius=82, crit_chance=0.30, crit_mult=2.6, armor_shred=7.0),
            _t("nikke", 6, ("여명의 필그림", "천익의 성녀", "여신부대 총사령관"), "chaos", 1810, 1420, 1.68, 255, "👼", "#ec4899", "궁극/필그림오라", "beam", lumber=2, ult=True, multishot=2, splash_radius=90, crit_chance=0.28, crit_mult=2.6, armor_shred=9.5, aura_range=175, aura_spd_pct=0.22),
        ),
    ),

    # =========================================================================
    # 4 LEGENDARY IP-SAFE HIDDEN FACTIONS (-R Random 15% Chance!)
    # =========================================================================
    # -------------------------------------------------------------------------
    # 13. [HIDDEN] CURSED DOMAIN SORCERERS (오컬트 영역 주술사 오마주)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="hidden_jjk",
        name="[히든] 주령 영역단",
        subtitle="영역전개 전역감속 & 3.2배 암흑섬광 스턴",
        description="★히든! 전장 모든 적 이속 -18% 상시 영역전개, 모든 치명타가 3.2배 암흑섬광 + 스턴으로 폭발합니다!",
        icon="👁️",
        color="#38bdf8",
        visual_theme="cursed_domain",
        difficulty="히든",
        hidden=True,
        tags=("히든", "오컬트주술", "영역감속·섬광"),
        trait=RacialTrait(
            name="영역전개 · 허공 정지 & 암흑섬광",
            ip_tag="오컬트 주술",
            summary="전장 모든 적 상시 이속 -18% · 치명타 시 3.2배 암흑섬광 + 0.45초 경직 스턴 발동!",
            global_enemy_slow=0.18,
            crit_chance_add=0.10,
            crit_black_flash_stun=0.45,
        ),
        towers=(
            _t("hidden_jjk", 1, ("암흑 권사", "충격권 투사", "섬광의 선택자"), "normal", 10, 15, 1.42, 165, "👊", "#fb7185", "섬광/강타", "ki", crit_chance=0.20, crit_mult=3.2),
            _t("hidden_jjk", 2, ("그림자 식신사", "열그림자 술사", "식신 소환진"), "piercing", 30, 40, 1.32, 200, "🐺", "#60a5fa", "멀티식신/슬로우", "orb", multishot=2, slow_pct=0.28),
            _t("hidden_jjk", 3, ("균열 절단사", "약점 해체검", "심야 각성자"), "normal", 90, 172, 1.15, 175, "🗡️", "#facc15", "약점방깎/극크리", "slash", armor_shred=7.0, crit_chance=0.26, crit_mult=3.2),
            _t("hidden_jjk", 4, ("순백 영혼포", "특급 원령핵", "맹세의 주력포"), "magic", 270, 534, 1.05, 225, "💍", "#a78bfa", "주력광역/오라", "beam", splash_radius=85, aura_range=160, aura_dmg_pct=0.20),
            _t("hidden_jjk", 5, ("천수 절단왕", "보이지않는 참격", "참격의 성전"), "chaos", 810, 1209, 1.55, 215, "🔥", "#ef4444", "혼돈참격/방깎", "slash", multishot=2, splash_radius=65, armor_shred=8.0, burn_dps_ratio=0.35),
            _t("hidden_jjk", 6, ("창공의 무한술사", "적과 청의 융합", "자색 공허 구체"), "chaos", 1810, 1856, 1.75, 260, "👁️", "#a855f7", "히든궁극/자색구체", "ki", lumber=2, ult=True, splash_radius=105, slow_pct=0.45, crit_chance=0.30, crit_mult=3.2, armor_shred=11.0),
        ),
    ),

    # -------------------------------------------------------------------------
    # 14. [HIDDEN] COSMIC KI-FIGHTERS (우주 기공 무투가 오마주)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="hidden_saiyan",
        name="[히든] 성운 초월 무투가",
        subtitle="매 라운드 무한 각성 & 분노 초가속",
        description="★히든! 매 웨이브 전 타워 공격력 +1.2% 영구 증폭(75R 시 +90%) & 피격 시 분노 공속 +25%!",
        icon="⚡",
        color="#facc15",
        visual_theme="cosmic_ki",
        difficulty="히든",
        hidden=True,
        tags=("히든", "우주무투", "라운드무한성장"),
        trait=RacialTrait(
            name="전투민족의 무한 각성",
            ip_tag="우주 무투",
            summary="매 웨이브마다 전 타워 공격력 +1.2% 영구 증폭 (75R +90%) · 라이프 감소 시 분노 공속 +25%",
            wave_dmg_scaling=0.012,
            rage_spd_bonus=0.25,
        ),
        towers=(
            _t("hidden_saiyan", 1, ("광륜 원반수", "연속 에너지원반", "태양섬광 무사"), "piercing", 10, 13, 1.45, 195, "💿", "#fde047", "관통/방깎/스턴", "glaive", armor_shred=3.5, stun_chance=0.10),
            _t("hidden_saiyan", 2, ("나선 관통사", "나선 광선포", "신격 초록전사"), "magic", 30, 58, 1.15, 235, "💚", "#22c55e", "초장거리빔/방깎", "beam", armor_shred=6.5, slow_pct=0.26),
            _t("hidden_saiyan", 3, ("미래 검기전사", "화염 검기폭발", "시공의 초검"), "normal", 90, 200, 1.32, 185, "⚔️", "#60a5fa", "화염참격/크리", "slash", splash_radius=74, crit_chance=0.24, crit_mult=2.4),
            _t("hidden_saiyan", 4, ("섬광의 왕자", "황금 기공포", "파괴신 각성왕자"), "siege", 270, 669, 0.92, 235, "💥", "#3b82f6", "초대형기공빔", "beam", splash_radius=92, armor_shred=6.0),
            _t("hidden_saiyan", 5, ("초월 각성전사", "각성 에너지파", "은빛 야수무신"), "chaos", 810, 1295, 1.42, 225, "⚡", "#f59e0b", "혼돈극크리/체비례", "ki", crit_chance=0.34, crit_mult=2.8, hp_pct_dmg=0.02),
            _t("hidden_saiyan", 6, ("극의 성운 무신", "은빛 극의 각성", "은하 대성구"), "chaos", 1810, 1895, 1.80, 260, "🌟", "#facc15", "히든궁극/은하성구", "ki", lumber=2, ult=True, multishot=2, splash_radius=110, crit_chance=0.30, crit_mult=2.8, armor_shred=10.0),
        ),
    ),

    # -------------------------------------------------------------------------
    # 15. [HIDDEN] ASTRAL HERO VANGUARD (코스믹 슈퍼히어로 오마주)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="hidden_heroes",
        name="[히든] 아스트랄 영웅단",
        subtitle="6종 풀세트 성석 공명 +48% & 자금 지원",
        description="★히든! 전장에 서로 다른 영웅 타워를 모을수록 1종당 전 타워 공격력 +8%(6종 풀세트 +48%)!",
        icon="🛡️",
        color="#ef4444",
        visual_theme="astral_hero",
        difficulty="히든",
        hidden=True,
        tags=("히든", "슈퍼히어로", "세트시너지+48%"),
        trait=RacialTrait(
            name="성석 공명 · 영웅 집결",
            ip_tag="슈퍼히어로",
            summary="배치한 서로 다른 영웅 1종당 전 타워 공격력 +8% (6종 시 +48%) · 5R마다 재단 지원금 지급",
            unique_tower_dmg_bonus=0.08,
            wave5_bonus_gold=10,
        ),
        towers=(
            _t("hidden_heroes", 1, ("매의 눈 궁수", "그림자 명사수", "특수 화살사"), "piercing", 10, 13, 1.48, 220, "🏹", "#a855f7", "초장거리관통/크리", "arrow", crit_chance=0.18, crit_mult=2.2),
            _t("hidden_heroes", 2, ("성간 방패기사", "합금 방패수", "천둥방패 사령관"), "normal", 30, 53, 1.25, 180, "🛡️", "#3b82f6", "방패바운스/방깎", "glaive", chain_count=3, armor_shred=6.0, stun_chance=0.12),
            _t("hidden_heroes", 3, ("시간의 대마법사", "차원의 눈", "지존 마도사"), "magic", 90, 150, 1.18, 210, "⏳", "#22c55e", "시간극슬로우/광역", "orb", splash_radius=78, slow_pct=0.42),
            _t("hidden_heroes", 4, ("분노의 녹색거인", "대지 강타거인", "행성 파괴거인"), "siege", 270, 656, 0.85, 180, "💚", "#16a34a", "초강력광역스턴", "cannon", air=False, splash_radius=92, stun_chance=0.22, stun_dur=0.8),
            _t("hidden_heroes", 5, ("강철 아머 슈트", "광자 리펄서", "에너지 코어 오라"), "chaos", 810, 1090, 1.52, 230, "🤖", "#ef4444", "혼돈멀티빔/오라", "beam", multishot=3, aura_range=170, aura_dmg_pct=0.20, aura_spd_pct=0.18),
            _t("hidden_heroes", 6, ("천둥망치 성운신", "폭풍도끼 각성", "여섯 성석의 각성"), "chaos", 1810, 1816, 1.78, 255, "⚡", "#38bdf8", "히든궁극/천둥체인", "lightning", lumber=2, ult=True, multishot=3, chain_count=4, splash_radius=88, armor_shred=10.0),
        ),
    ),

    # -------------------------------------------------------------------------
    # 16. [HIDDEN] ABYSSAL LEGION (암흑 성전 파괴군단 오마주)
    # -------------------------------------------------------------------------
    BuilderDef(
        id="hidden_legion",
        name="[히든] 심연 파괴군단",
        subtitle="전역 방깎 -6 & 지옥불 연쇄폭발",
        description="★히든! 전장 모든 적 방어력 -6 상시 붕괴, 처치 시 25% 확률로 지옥불 폭발, 압도적인 혼돈 화력!",
        icon="👹",
        color="#dc2626",
        visual_theme="abyss_legion",
        difficulty="히든",
        hidden=True,
        tags=("히든", "다크군단", "전역방깎-6"),
        trait=RacialTrait(
            name="행성 파괴 · 지옥불 군단",
            ip_tag="다크 군단",
            summary="전장 모든 적 상시 방어력 -6 · 처치 시 25% 지옥불 폭발 · 화상/광역 화력 강화",
            global_enemy_armor_shred=6.0,
            corpse_explode_chance=0.25,
            corpse_explode_pct=0.055,
            dot_mult=1.35,
            splash_mult=1.15,
        ),
        towers=(
            _t("hidden_legion", 1, ("공허 사냥개", "지옥 추적견", "심연의 어금니"), "piercing", 10, 14, 1.45, 185, "🐕", "#f87171", "관통/방깎", "fire", armor_shred=3.5),
            _t("hidden_legion", 2, ("심연 유혹자", "타락의 여왕", "암흑 저주사"), "magic", 30, 49, 1.20, 200, "💜", "#c084fc", "슬로우/방깎", "orb", slow_pct=0.34, armor_shred=6.0),
            _t("hidden_legion", 3, ("유성 골렘", "지옥불 거신", "운석 파쇄자"), "siege", 90, 300, 0.90, 195, "☄️", "#22c55e", "공성/스턴/화상", "fire", splash_radius=84, stun_chance=0.18, burn_dps_ratio=0.35),
            _t("hidden_legion", 4, ("파멸의 사령관", "심연 근위대장", "지옥의 집행관"), "normal", 270, 534, 1.25, 205, "😈", "#ef4444", "공격오라/크리", "slash", aura_range=165, aura_dmg_pct=0.25, crit_chance=0.22, crit_mult=2.3),
            _t("hidden_legion", 5, ("지옥 불비탑", "운석 폭풍진", "종말의 제단"), "chaos", 810, 1295, 1.28, 235, "🌋", "#f97316", "혼돈광역화상", "fire", multishot=2, splash_radius=88, burn_dps_ratio=0.40),
            _t("hidden_legion", 6, ("암흑 성전 티탄", "불타는 파괴신", "행성 절단자"), "chaos", 1810, 1935, 1.65, 255, "👹", "#dc2626", "히든궁극/파멸오라", "ki", lumber=2, ult=True, splash_radius=105, crit_chance=0.28, crit_mult=2.6, armor_shred=11.0, aura_range=200, aura_armor_shred=7.0, aura_dmg_pct=0.22),
        ),
    ),
]

BUILDER_BY_ID: dict[str, BuilderDef] = {b.id: b for b in BUILDERS}
REGULAR_BUILDERS: list[BuilderDef] = [b for b in BUILDERS if not b.hidden]
HIDDEN_BUILDERS: list[BuilderDef] = [b for b in BUILDERS if b.hidden]


def get_builder(builder_id: str) -> BuilderDef:
    return BUILDER_BY_ID.get(builder_id, BUILDERS[0])


def serialize_all_builders(include_hidden: bool = True) -> list[dict]:
    items = BUILDERS if include_hidden else REGULAR_BUILDERS
    return [b.to_dict() for b in items]
