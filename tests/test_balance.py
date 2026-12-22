#!/usr/bin/env python3
"""Automated Warcraft III Math, Shared Utility Units, Upgrade Removal & 75-Wave Balance Verification."""

from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from game.builders import BUILDERS, HIDDEN_BUILDERS, REGULAR_BUILDERS, SHARED_TOWERS
from game.constants import (
    LUMBER_UPGRADES,
    compute_wc3_damage,
    get_difficulty_wave_mods,
    scale_wave_stats,
    wc3_armor_multiplier,
)
from game.engine import GameConfig, SoldierTDEngine
from game.waves import WAVES, get_wave


def test_wc3_combat_math() -> None:
    assert math.isclose(wc3_armor_multiplier(0), 1.0, rel_tol=1e-6)
    assert math.isclose(wc3_armor_multiplier(10), 1.0 / 1.6, rel_tol=1e-6)
    assert math.isclose(wc3_armor_multiplier(20), 1.0 / 2.2, rel_tol=1e-6)

    neg10 = wc3_armor_multiplier(-10)
    assert math.isclose(neg10, 2.0 - (0.94 ** 10), rel_tol=1e-6)
    assert neg10 > 1.45

    assert math.isclose(compute_wc3_damage(100, "piercing", "light", 0), 200.0)
    assert math.isclose(compute_wc3_damage(100, "siege", "fortified", 0), 150.0)
    assert math.isclose(compute_wc3_damage(100, "magic", "heavy", 0), 200.0)
    assert math.isclose(compute_wc3_damage(100, "magic", "heavy", 0, magic_immune=True), 0.0)
    assert math.isclose(compute_wc3_damage(100, "chaos", "fortified", 0, magic_immune=True), 100.0)
    print("[PASS] WC3 armor formula & damage matrix verified.")


def test_builders_and_waves_integrity() -> None:
    assert len(WAVES) == 75
    assert len(REGULAR_BUILDERS) == 13
    assert len(HIDDEN_BUILDERS) == 4
    assert len(BUILDERS) == 17
    assert len(SHARED_TOWERS) == 2

    # Heal lumber option must cost 1 lumber
    assert LUMBER_UPGRADES["heal"]["cost"] == 1
    assert LUMBER_UPGRADES["heal"]["bonus_per_level"] == 3

    # Unit upgrade method must be removed
    assert not hasattr(SoldierTDEngine, "upgrade_tower")

    # Shared Utility Units: Slow & Armor-Reduction Aura
    shared_ids = {t.id: t for t in SHARED_TOWERS}
    assert shared_ids["common_slow"].ability.slow_pct > 0.30
    assert shared_ids["common_slow"].ability.splash_radius == 0.0
    assert shared_ids["common_shred"].ability.aura_armor_shred >= 8.0
    assert shared_ids["common_shred"].ability.aura_range >= 200.0

    single_type_count = 0
    aoe_trait_count = 0
    for b in BUILDERS:
        assert len(b.towers) == 6, f"{b.id} must have 6 towers"
        air_towers = [t for t in b.towers if t.can_hit_air]
        assert len(air_towers) >= 4, f"{b.id} needs strong anti-air"
        assert b.towers[5].is_ultimate
        assert [t.cost for t in b.towers] == [10, 30, 90, 270, 810, 1810], f"{b.id} costs must match Official Soldier TD"

        # No faction unit may contain slow or armor shred (reserved for shared utility units!)
        for t in b.towers:
            assert t.ability.slow_pct == 0.0, f"{b.id}:{t.id} must not have personal slow"
            assert t.ability.armor_shred == 0.0, f"{b.id}:{t.id} must not have personal armor_shred"
            assert t.ability.aura_armor_shred == 0.0, f"{b.id}:{t.id} must not have personal aura_armor_shred"

        # Single attack type vs explicit Multi-type trait
        atk_types = {t.attack_type for t in b.towers}
        if len(atk_types) == 1:
            single_type_count += 1
        else:
            assert b.trait.is_multi_type, f"{b.id} mixes attack types {atk_types} without is_multi_type trait!"

        # Magic-only builders must have magic_pierce so Magic Immune waves are solvable
        if atk_types == {"magic"}:
            assert b.trait.magic_pierce > 0.0, f"{b.id} is magic-only and needs magic_pierce"

        # Splash AOE is reserved exclusively for explicit AOE trait factions
        splash_towers = [t for t in b.towers if t.ability.splash_radius > 0.0]
        if b.trait.is_aoe_trait:
            aoe_trait_count += 1
            assert len(splash_towers) >= 3, f"{b.id} has is_aoe_trait and should have splash units"
        else:
            assert not splash_towers, f"{b.id} must not have splash units without is_aoe_trait"

    assert single_type_count >= 12, f"Most builders should use 1 attack type, got {single_type_count}"
    assert aoe_trait_count == 3

    assert WAVES[0].count == 15 and WAVES[0].bounty == 1 and WAVES[0].clear_bonus == 10
    assert WAVES[9].count == 1 and WAVES[9].bounty == 15 and WAVES[9].clear_bonus == 10
    assert WAVES[74].count == 1 and WAVES[74].bounty == 3000 and WAVES[74].clear_bonus == 10
    print(f"[PASS] All 17 builders ({single_type_count} single-type, {aoe_trait_count} AOE-trait), 2 shared units, & upgrade removal verified.")


def test_shared_utilities_and_lumber_heal() -> None:
    """Verify any faction can build shared Slow & Armor-Shred Aura, Undead amplifies them, and Heal costs 1 lumber."""
    eng = SoldierTDEngine(GameConfig(max_waves=10, prep_seconds=0.5), seed=12)
    eng.add_player("u", "UndeadPlayer", builder_id="undead")
    eng.add_player("s", "SoldierPlayer", builder_id="soldier")
    eng.start_match()

    pu = eng.players["u"]
    pu.gold = 300
    pu.lumber = 2
    pu.lives = 10

    # Shared Slow & Shared Armor Shred buildable by anyone
    assert eng.build_tower("u", "common_slow", 15, 5)["ok"]
    assert eng.build_tower("u", "common_shred", 16, 5)["ok"]
    assert pu.gold == 300 - 45 - 75

    # Lumber Heal costs 1 lumber (was 2) and heals +3 lives!
    res = eng.buy_lumber_upgrade("u", "heal")
    assert res["ok"]
    assert pu.lumber == 1 and pu.lives == 13

    # Undead amplifies shared aura_armor_shred by 1.5x (9.0 -> 13.5)
    shred_t = eng.players["u"].towers[1]
    bp_shred = pu.builder.get_tower(shred_t.blueprint_id)
    assert math.isclose(bp_shred.effective_stats(pu.builder.trait)["ability"].aura_armor_shred, 13.5, rel_tol=1e-5)
    print("[PASS] Shared Slow & Armor-Reduction Aura towers and 1-Lumber Heal verified!")


def test_first_clear_wave_overlap_rule() -> None:
    cfg = GameConfig(max_waves=75, starting_lives=20, trigger_delay=2.0, prep_seconds=0.5)
    eng = SoldierTDEngine(cfg, seed=101)
    eng.add_player("fast", "FastPlayer", is_ai=False, builder_id="soldier")
    eng.add_player("slow", "SlowPlayer", is_ai=False, builder_id="soldier")
    eng.start_match()

    eng.players["fast"].gold = 800
    assert eng.build_tower("fast", "soldier_t1", 15, 5)["ok"]
    assert eng.build_tower("fast", "soldier_t1", 16, 5)["ok"]
    assert eng.build_tower("fast", "soldier_t1", 17, 5)["ok"]
    assert eng.build_tower("fast", "soldier_t4", 16, 6)["ok"]
    assert eng.build_tower("slow", "soldier_t1", 0, 20)["ok"]

    saw_first_clear = False
    saw_overlap_on_slow = False
    for _ in range(20 * 45):
        eng.step(0.05)
        if eng.wave_triggered_next and eng.first_clear_player_id == "fast":
            saw_first_clear = True
        if eng.global_wave >= 2:
            slow_waves = eng.players["slow"].active_wave_numbers()
            if 1 in slow_waves and 2 in slow_waves:
                saw_overlap_on_slow = True
                break

    assert saw_first_clear and saw_overlap_on_slow
    print("[PASS] Signature First-Clear -> Overlapping Wave PvP rule verified!")


def test_strategic_placement_matters() -> None:
    eng = SoldierTDEngine(GameConfig(max_waves=15, starting_lives=20, trigger_delay=3.0, prep_seconds=0.5, difficulty="classic"), seed=19)
    eng.add_player("pocket", "PocketPro", is_ai=False, builder_id="soldier")
    eng.add_player("edge", "EdgeNoob", is_ai=False, builder_id="soldier")
    eng.start_match()

    assert eng.build_tower("pocket", "soldier_t1", 10, 15)["ok"]
    assert eng.build_tower("pocket", "soldier_t1", 11, 15)["ok"]
    assert eng.build_tower("edge", "soldier_t1", 0, 4)["ok"]
    assert eng.build_tower("edge", "soldier_t1", 0, 5)["ok"]

    for _ in range(20 * 240):
        eng.step(0.05)
        if eng.global_wave >= 6 or not eng.players["edge"].alive:
            break

    p_pocket = eng.players["pocket"]
    p_edge = eng.players["edge"]
    print(f"  [Placement Test] PocketPro: lives={p_pocket.lives}, kills={p_pocket.total_kills} | EdgeNoob: lives={p_edge.lives}, kills={p_edge.total_kills}")
    assert p_pocket.total_kills > p_edge.total_kills * 1.5
    assert p_edge.leaks >= 5
    print("[PASS] Strategic Crossroads Kill-Pocket placement verified!")


def test_racial_passives_active() -> None:
    eng = SoldierTDEngine(GameConfig(max_waves=10, prep_seconds=0.5), seed=5)
    eng.add_player("z", "Zerg", builder_id="zerg")
    eng.add_player("p", "Protoss", builder_id="protoss")
    eng.add_player("g", "Goblin", builder_id="goblin")
    eng.start_match()
    assert eng.build_tower("z", "zerg_t1", 15, 5)["ok"]
    assert eng.players["z"].gold == 12
    eng.players["g"].gold = 30
    assert eng.build_tower("g", "goblin_t2", 15, 5)["ok"]
    res = eng.sell_tower("g", 1)
    assert res["refund"] == 28
    assert compute_wc3_damage(100, "magic", "heavy", 0, magic_immune=True, magic_pierce=0.55) > 100.0
    print("[PASS] Racial passives verified!")


def test_full_75_wave_balance_sweep() -> None:
    """Run solo Pro 75R sweeps across single-type, AOE, multi-type, and hidden builders + 4P PvP match."""
    for bid in ("soldier", "nikke", "protoss", "undead", "tauren", "dragon", "zerg", "strawhat", "hidden_jjk", "hidden_heroes"):
        eng = SoldierTDEngine(GameConfig(max_waves=75, prep_seconds=0.5, trigger_delay=3.0, difficulty="classic"), seed=77)
        eng.add_player("pro", f"Pro_{bid}", is_ai=True, ai_difficulty="pro", builder_id=bid)
        eng.start_match()
        for _ in range(20 * 2400):
            eng.step(0.05)
            if eng.status == "finished":
                break
        p = eng.players["pro"]
        slow_cnt = sum(1 for t in p.towers if t.blueprint_id == "common_slow")
        shred_cnt = sum(1 for t in p.towers if t.blueprint_id == "common_shred")
        print(
            f"  [Solo 75R Classic] {bid:13s} -> wave={eng.global_wave:2d}, cleared={p.highest_cleared_wave:2d}, "
            f"alive={str(p.alive):5s}, lives={p.lives:2d}, slow={slow_cnt}, shred={shred_cnt}, kills={p.total_kills:4d}, status={eng.status}"
        )
        assert p.alive and p.highest_cleared_wave == 75, f"{bid} Pro AI must clear all 75 waves, got {p.highest_cleared_wave}"

    eng4 = SoldierTDEngine(GameConfig(max_waves=75, prep_seconds=0.5, trigger_delay=5.0, difficulty="classic"), seed=42)
    eng4.add_player("p1", "Easy_Terran", is_ai=True, ai_difficulty="easy", builder_id="soldier")
    eng4.add_player("p2", "Norm_Shadow", is_ai=True, ai_difficulty="normal", builder_id="shadow")
    eng4.add_player("p3", "Hard_Dragon", is_ai=True, ai_difficulty="hard", builder_id="dragon")
    eng4.add_player("p4", "Pro_LoL", is_ai=True, ai_difficulty="pro", builder_id="lol")
    eng4.start_match()
    for _ in range(20 * 2400):
        eng4.step(0.05)
        if eng4.status == "finished":
            break
    print(f"  [4P Match Classic] status={eng4.status} wave={eng4.global_wave} winner={eng4.winner_id} ({eng4.win_reason})")
    standings = eng4.get_standings()
    for st in standings:
        print(
            f"    #{st['rank']} {st['name']:12s} ({st['builder_id']:8s}) alive={str(st['alive']):5s} "
            f"lives={st['lives']:2d} cleared={st['highest_cleared_wave']:2d} first={st['first_clears']:2d}"
        )
    assert eng4.status == "finished"
    assert eng4.winner_id in ("p3", "p4"), f"Expected Hard or Pro AI to win 4P match, got {eng4.winner_id}"
    rank_by_id = {st["id"]: st["rank"] for st in standings}
    assert rank_by_id["p4"] < rank_by_id["p1"] and rank_by_id["p3"] < rank_by_id["p1"], "Hard/Pro AI must outrank Easy AI"
    print("[PASS] 75-wave balance sweep & AI skill ladder verified.")


def test_hell_difficulty_progressive_balance() -> None:
    """Verify Hellfire ('hell') eliminates unfair early stat-checks while preserving hardcore endgame scaling."""
    # 1. Early opening (W1-8) matches Classic so 20G starts aren't forced-leak stat walls,
    #    flat bonus armor waits until Shred totem economy (W19+), and W51-75 surges to peak Hellfire.
    for w in range(1, 9):
        m = get_difficulty_wave_mods("hell", w)
        assert m["hp_mult"] == 1.0 and m["armor_mult"] == 1.0 and m["armor_add"] == 0.0 and m["speed_mult"] == 1.0
    assert get_difficulty_wave_mods("hell", 18)["armor_add"] == 0.0
    m30 = get_difficulty_wave_mods("hell", 30)
    m50 = get_difficulty_wave_mods("hell", 50)
    m75 = get_difficulty_wave_mods("hell", 75)
    assert 1.0 < m30["hp_mult"] < m50["hp_mult"] < m75["hp_mult"]
    assert 0.0 < m30["armor_add"] < m50["armor_add"] < m75["armor_add"]
    assert m75["hp_mult"] >= 1.45 and m75["armor_add"] >= 5.0 and m75["speed_mult"] >= 1.08

    # HUD preview wave serialization reflects difficulty-adjusted stats
    w1_classic = get_wave(1).to_dict("classic")
    w1_hell = get_wave(1).to_dict("hell")
    w75_classic = get_wave(75).to_dict("classic")
    w75_hell = get_wave(75).to_dict("hell")
    assert w1_hell["hp"] == w1_classic["hp"] and w1_hell["armor"] == w1_classic["armor"]
    assert w75_hell["hp"] > int(w75_classic["hp"] * 1.40) and w75_hell["armor"] > w75_classic["armor"] + 5.0
    hp75, arm75, _ = scale_wave_stats(w75_classic["hp"], w75_classic["armor"], w75_classic["speed"], 75, "hell")
    assert w75_hell["hp"] == hp75 and w75_hell["armor"] == arm75

    # 2. Skilled Pro AI clears 75R Hellfire across diverse archetypes (including non-piercing & multi-type),
    #    without early-game wipeouts, while unoptimized Easy AI fails midgame.
    for bid in ("soldier", "tauren", "shadow", "undead", "hidden_heroes", "hidden_legion"):
        eng = SoldierTDEngine(GameConfig(max_waves=75, prep_seconds=0.5, trigger_delay=3.0, difficulty="hell"), seed=77)
        eng.add_player("pro", f"ProHell_{bid}", is_ai=True, ai_difficulty="pro", builder_id=bid)
        eng.start_match()
        w10_lives = None
        for _ in range(20 * 2400):
            eng.step(0.05)
            if eng.global_wave == 11 and w10_lives is None:
                w10_lives = eng.players["pro"].lives
            if eng.status == "finished":
                break
        p = eng.players["pro"]
        print(
            f"  [Solo 75R Hell] {bid:13s} -> W10_lives={w10_lives:2d}, cleared={p.highest_cleared_wave:2d}, "
            f"alive={str(p.alive):5s}, end_lives={p.lives:2d}, leaks={p.leaks:2d}"
        )
        assert (w10_lives or 0) >= 14, f"{bid} should survive early Hellfire cleanly (got {w10_lives} lives at W10)"
        assert p.alive and p.highest_cleared_wave == 75, f"{bid} Pro AI must clear 75R Hellfire, got W{p.highest_cleared_wave}"

    eng_easy = SoldierTDEngine(GameConfig(max_waves=75, prep_seconds=0.5, trigger_delay=3.0, difficulty="hell"), seed=77)
    eng_easy.add_player("easy", "EasyHell_Terran", is_ai=True, ai_difficulty="easy", builder_id="soldier")
    eng_easy.start_match()
    for _ in range(20 * 2400):
        eng_easy.step(0.05)
        if eng_easy.status == "finished":
            break
    p_easy = eng_easy.players["easy"]
    assert not p_easy.alive and p_easy.highest_cleared_wave < 50, (
        f"Unoptimized Easy AI should not clear Hellfire (reached W{p_easy.highest_cleared_wave})"
    )
    print("[PASS] Hellfire progressive curve & 75-wave skill check verified.")


if __name__ == "__main__":
    test_wc3_combat_math()
    test_builders_and_waves_integrity()
    test_shared_utilities_and_lumber_heal()
    test_first_clear_wave_overlap_rule()
    test_strategic_placement_matters()
    test_racial_passives_active()
    test_full_75_wave_balance_sweep()
    test_hell_difficulty_progressive_balance()
    print("\nALL BALANCE & ENGINE TESTS PASSED!")
