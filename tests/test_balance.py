#!/usr/bin/env python3
"""Automated Warcraft III Math, Wave-Overlap Rule, and 75-Wave Balance Verification."""

from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from game.builders import BUILDERS, HIDDEN_BUILDERS, REGULAR_BUILDERS
from game.constants import compute_wc3_damage, wc3_armor_multiplier
from game.engine import GameConfig, SoldierTDEngine
from game.waves import WAVES


def test_wc3_combat_math() -> None:
    # Positive armor: 0 -> 1.0, 10 -> 1/1.6 = 0.625, 20 -> 1/2.2 = 0.4545
    assert math.isclose(wc3_armor_multiplier(0), 1.0, rel_tol=1e-6)
    assert math.isclose(wc3_armor_multiplier(10), 1.0 / 1.6, rel_tol=1e-6)
    assert math.isclose(wc3_armor_multiplier(20), 1.0 / 2.2, rel_tol=1e-6)

    # Negative armor (방깎 amplification): -10 -> 2 - 0.94^10 ~= 1.4614
    neg10 = wc3_armor_multiplier(-10)
    assert math.isclose(neg10, 2.0 - (0.94 ** 10), rel_tol=1e-6)
    assert neg10 > 1.45

    # Attack vs armor multipliers + magic immunity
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

    for b in BUILDERS:
        assert len(b.towers) == 6, f"{b.id} must have 6 towers"
        air_towers = [t for t in b.towers if t.can_hit_air]
        phys_or_chaos = [t for t in b.towers if t.attack_type != "magic"]
        shredders = [t for t in b.towers if t.ability.armor_shred > 0 or t.ability.aura_armor_shred > 0]
        cc = [t for t in b.towers if t.ability.slow_pct > 0 or t.ability.stun_chance > 0]
        assert len(air_towers) >= 4, f"{b.id} needs strong anti-air"
        assert len(phys_or_chaos) >= 3, f"{b.id} needs non-magic options"
        assert len(shredders) >= 1, f"{b.id} needs armor shred"
        assert len(cc) >= 1, f"{b.id} needs slow/stun CC"
        assert b.towers[5].is_ultimate and b.towers[5].attack_type == "chaos"
        # Verify exact Official Soldier TD v7.5 unit cost ladder (10 -> 30 -> 90 -> 270 -> 810 -> 1,810)
        assert [t.cost for t in b.towers] == [10, 30, 90, 270, 810, 1810], f"{b.id} costs must match Official Soldier TD"

    # Verify exact Official Soldier TD v7.5 wave mob bounties & +10G clear bonus
    assert WAVES[0].count == 15 and WAVES[0].bounty == 1 and WAVES[0].clear_bonus == 10
    assert WAVES[9].count == 1 and WAVES[9].bounty == 15 and WAVES[9].clear_bonus == 10   # W10 Boss (15 x 1G)
    assert WAVES[10].count == 15 and WAVES[10].bounty == 2 and WAVES[10].clear_bonus == 10
    assert WAVES[20].count == 15 and WAVES[20].bounty == 3 and WAVES[20].clear_bonus == 10
    assert WAVES[30].count == 15 and WAVES[30].bounty == 4 and WAVES[30].clear_bonus == 10
    assert WAVES[40].count == 15 and WAVES[40].bounty == 5 and WAVES[40].clear_bonus == 10
    assert WAVES[50].count == 15 and WAVES[50].bounty == 6 and WAVES[50].clear_bonus == 10
    assert WAVES[72].count == 15 and WAVES[72].bounty == 80 and WAVES[72].clear_bonus == 10
    assert WAVES[74].count == 1 and WAVES[74].bounty == 3000 and WAVES[74].clear_bonus == 10  # W75 Final Boss
    print("[PASS] All 17 builders (102 towers), exact Soldier TD prices & 75 wave bounties verified.")


def test_first_clear_wave_overlap_rule() -> None:
    """Verify the signature Soldier TD PvP rule:
    When fast Player A clears Wave 1 first, slow Player B (still fighting Wave 1)
    receives Wave 2 stacked ON TOP of their remaining Wave 1 creeps!
    """
    cfg = GameConfig(max_waves=75, starting_lives=20, trigger_delay=2.0, prep_seconds=0.5)
    eng = SoldierTDEngine(cfg, seed=101)
    eng.add_player("fast", "FastPlayer", is_ai=False, builder_id="soldier")
    eng.add_player("slow", "SlowPlayer", is_ai=False, builder_id="soldier")
    eng.start_match()

    # Give FastPlayer strong early towers inside Top-Right Entry Pocket 1 (cols 14..17, rows 5..6); SlowPlayer builds 1 weak tower far away!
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

    assert saw_first_clear, "FastPlayer should trigger First Clear on Wave 1"
    assert saw_overlap_on_slow, "SlowPlayer MUST have Wave 1 and Wave 2 stacked simultaneously!"
    assert eng.players["fast"].first_clears >= 1
    print("[PASS] Signature Soldier TD First-Clear -> Stacked/Overlapping Wave PvP rule verified!")


def test_strategic_placement_matters() -> None:
    """Verify that Kill-Pocket placement drastically outperforms careless outer-edge placement
    AND that classic difficulty genuinely punishes sloppy opening placement!
    """
    eng = SoldierTDEngine(GameConfig(max_waves=15, starting_lives=20, trigger_delay=3.0, prep_seconds=0.5, difficulty="classic"), seed=19)
    eng.add_player("pocket", "PocketPro", is_ai=False, builder_id="soldier")
    eng.add_player("edge", "EdgeNoob", is_ai=False, builder_id="soldier")
    eng.start_match()

    # Identical starting spend (2 Marines = 20G): PocketPro builds inside Central Crossroads Pocket (10,15 & 11,15) vs EdgeNoob on far outer corner!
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
    assert p_pocket.total_kills > p_edge.total_kills * 1.5, "Kill-Pocket placement must deal vastly more kills than outer edge"
    assert p_edge.leaks >= 5, "Careless outer-edge placement should leak heavily on classic difficulty!"
    print("[PASS] Strategic Crossroads Kill-Pocket placement & authentic early difficulty verified!")


def test_racial_passives_active() -> None:
    """Verify distinct racial passives actually execute in the engine."""
    # Zerg cost discount -22% (10G -> 8G)
    eng = SoldierTDEngine(GameConfig(max_waves=10, prep_seconds=0.5), seed=5)
    eng.add_player("z", "Zerg", builder_id="zerg")
    eng.add_player("p", "Protoss", builder_id="protoss")
    eng.add_player("g", "Goblin", builder_id="goblin")
    eng.start_match()
    assert eng.build_tower("z", "zerg_t1", 15, 5)["ok"]
    # Starting gold 20G - (10 * 0.78 = 8G) -> remaining gold = 12G
    assert eng.players["z"].gold == 12, f"Expected Zerg discount gold=12, got {eng.players['z'].gold}"
    # Goblin 95% refund (vs standard 80%) & +22% kill gold
    assert eng.players["g"].builder.trait.kill_gold_mult >= 1.20
    eng.players["g"].gold = 30
    assert eng.build_tower("g", "goblin_t2", 15, 5)["ok"]  # 30G
    res = eng.sell_tower("g", 1)
    assert res["refund"] == 28, f"Goblin should refund 95% (int(30*0.95)=28G), got {res['refund']}"
    # Protoss magic pierce vs Magic Immune
    assert compute_wc3_damage(100, "magic", "heavy", 0, magic_immune=True, magic_pierce=0.45) > 85.0
    # NIKKE Ark Valkyrie Full Burst cycle (4s ON out of every 12s: +28% dmg, +35% spd)
    eng_n = SoldierTDEngine(GameConfig(max_waves=10, prep_seconds=0.5), seed=9)
    eng_n.add_player("n", "Nikke", builder_id="nikke")
    eng_n.start_match()
    pn = eng_n.players["n"]
    assert not pn.is_full_burst_active(2.0)
    assert pn.is_full_burst_active(9.5)
    assert pn.global_dmg_mult(1, 9.5) > pn.global_dmg_mult(1, 2.0) + 0.25
    assert pn.global_spd_mult(9.5) > pn.global_spd_mult(2.0) + 0.30
    print("[PASS] Racial passives (Zerg -22% discount, Goblin 95% refund/+22% kill gold, Protoss magic pierce, NIKKE Full Burst) verified!")


def test_full_75_wave_balance_sweep() -> None:
    """Run a realistic 4-player match (Easy/Normal/Hard/Pro) and a solo Pro 75R challenge."""
    # 1. Solo Pro 75R Clear Test (across 5 diverse IP builders including NIKKE & Hidden JJK!)
    for bid in ("soldier", "nikke", "strawhat", "demonslayer", "hidden_jjk"):
        eng = SoldierTDEngine(GameConfig(max_waves=75, prep_seconds=0.5, trigger_delay=3.0, difficulty="classic"), seed=77)
        eng.add_player("pro", f"Pro_{bid}", is_ai=True, ai_difficulty="pro", builder_id=bid)
        eng.start_match()
        for _ in range(20 * 2400):
            eng.step(0.05)
            if eng.status == "finished":
                break
        p = eng.players["pro"]
        print(
            f"  [Solo 75R Classic] {bid:14s} -> wave={eng.global_wave:2d}, cleared={p.highest_cleared_wave:2d}, "
            f"alive={p.alive}, lives={p.lives:2d}, kills={p.total_kills:4d}, status={eng.status}"
        )
        assert p.highest_cleared_wave >= 30, f"{bid} Pro AI should push into mid-late game (>=30) on hardcore classic, got {p.highest_cleared_wave}"

    # 2. 4-player PvP wave-pressure match across distinct IP factions!
    eng4 = SoldierTDEngine(GameConfig(max_waves=75, prep_seconds=0.5, trigger_delay=5.0, difficulty="classic"), seed=42)
    eng4.add_player("p1", "Easy_Terran", is_ai=True, ai_difficulty="easy", builder_id="soldier")
    eng4.add_player("p2", "Norm_Shadow", is_ai=True, ai_difficulty="normal", builder_id="shadow")
    eng4.add_player("p3", "Hard_Zerg", is_ai=True, ai_difficulty="hard", builder_id="zerg")
    eng4.add_player("p4", "Pro_LoL", is_ai=True, ai_difficulty="pro", builder_id="lol")
    eng4.start_match()
    for _ in range(20 * 2400):
        eng4.step(0.05)
        if eng4.status == "finished":
            break
    print(f"  [4P Match Classic] status={eng4.status} wave={eng4.global_wave} winner={eng4.winner_id} ({eng4.win_reason})")
    for st in eng4.get_standings():
        print(
            f"    #{st['rank']} {st['name']:12s} ({st['builder_id']:8s}) alive={str(st['alive']):5s} "
            f"lives={st['lives']:2d} cleared={st['highest_cleared_wave']:2d} first={st['first_clears']:2d}"
        )
    assert eng4.status == "finished", "4-player match should reach a clear conclusion"
    print("[PASS] 75-wave balance sweep completed.")


if __name__ == "__main__":
    test_wc3_combat_math()
    test_builders_and_waves_integrity()
    test_first_clear_wave_overlap_rule()
    test_strategic_placement_matters()
    test_racial_passives_active()
    test_full_75_wave_balance_sweep()
    print("\nALL BALANCE & ENGINE TESTS PASSED!")
