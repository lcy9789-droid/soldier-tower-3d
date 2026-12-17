/**
 * DOM UI Rendering Helpers for Soldier Tower Multiplayer.
 */
(function () {
  const BIOME_KO = {
    scifi_bunker: "궤도 사령기지",
    astral_pylon: "성좌 황금신전",
    bio_hive: "군체 포자둥지",
    pirate_deck: "황금 범선갑판",
    eastern_shrine: "벚꽃 도리이신사",
    frost_necro: "서리빙하 왕좌",
    shadow_throne: "심연 군주성채",
    hextech_clock: "헥스 태엽광장",
    tribal_totem: "붉은협곡 토템",
    dragon_altar: "고룡 화산제단",
    moon_spire: "월광 에메랄드숲",
    gold_cartel: "황금 공학금고",
    cyber_ark: "방주 전술갑판",
    cursed_domain: "무한주령 영역",
    cosmic_ki: "천하 성운무대",
    astral_hero: "아스트랄 시타델",
    abyss_legion: "지옥불 심연요새",
  };

  const TRAIT_KO = {
    air: "공중",
    magic_immune: "마면",
    boss: "보스",
    final_boss: "최종보스",
    fast: "신속",
    swarm: "물량",
    regen: "재생",
    evasion: "회피",
  };

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtNum(n) {
    if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
    if (n >= 10_000) return (n / 1_000).toFixed(1) + "K";
    return Math.round(n).toLocaleString();
  }

  function formatAbilities(ab) {
    if (!ab) return "";
    const parts = [];
    if (ab.splash_radius) parts.push(`광역 ${Math.round(ab.splash_radius)}`);
    if (ab.multishot > 1) parts.push(`멀티 ${ab.multishot}타`);
    if (ab.chain_count) parts.push(`체인 ${ab.chain_count + 1}연쇄`);
    if (ab.crit_chance) parts.push(`크리 ${Math.round(ab.crit_chance * 100)}%×${ab.crit_mult}`);
    if (ab.armor_shred) parts.push(`방깎 -${ab.armor_shred}`);
    if (ab.aura_armor_shred) parts.push(`방깎오라 -${ab.aura_armor_shred}`);
    if (ab.slow_pct) parts.push(`슬로우 ${Math.round(ab.slow_pct * 100)}%`);
    if (ab.stun_chance) parts.push(`스턴 ${Math.round(ab.stun_chance * 100)}%`);
    if (ab.burn_dps_ratio) parts.push(`지속피해`);
    if (ab.hp_pct_dmg) parts.push(`체비례 ${(ab.hp_pct_dmg * 100).toFixed(1)}%`);
    if (ab.aura_dmg_pct) parts.push(`공오라 +${Math.round(ab.aura_dmg_pct * 100)}%`);
    if (ab.aura_spd_pct) parts.push(`속오라 +${Math.round(ab.aura_spd_pct * 100)}%`);
    return parts.join(" · ");
  }

  const UI = {
    showScreen(name) {
      document.querySelectorAll(".screen").forEach((el) => el.classList.remove("active"));
      const target = document.getElementById(`screen-${name}`);
      if (target) target.classList.add("active");
    },

    toast(message, level = "info") {
      const box = document.getElementById("toast-container");
      if (!box) return;
      const el = document.createElement("div");
      el.className = `toast ${level === "error" ? "error" : ""}`;
      el.textContent = message;
      box.appendChild(el);
      setTimeout(() => el.remove(), 2600);
    },

    renderRoomList(rooms, onJoin) {
      const container = document.getElementById("room-list");
      if (!rooms || !rooms.length) {
        container.innerHTML = `<div class="empty-state">현재 열린 방이 없습니다. 새 방을 만들거나 빠른 대전을 시작하세요!</div>`;
        return;
      }
      container.innerHTML = rooms
        .map((r) => {
          const statusLabel = r.status === "lobby" ? "🟢 대기 중" : r.status === "playing" ? `⚔️ 진행 중 (W${r.wave})` : "🏁 종료";
          const btnText = r.status === "lobby" && r.players < r.max_players ? "입장" : "👁️ 관전";
          const diffKo = r.difficulty === "hell" ? "🔥지옥문" : r.difficulty === "normal" ? "입문" : "원작솔타";
          return `
            <div class="room-item">
              <div class="room-meta">
                <div class="room-name">[${escapeHtml(r.id)}] ${escapeHtml(r.title)}</div>
                <div class="room-sub">${statusLabel} · ${diffKo} · ${r.players}/${r.max_players}명 (AI ${r.ais}) · ${r.max_waves}R · 라이프 ${r.starting_lives} · 선클 ${r.trigger_delay}s</div>
              </div>
              <button class="btn btn-xs ${r.status === "lobby" ? "btn-primary" : "btn-secondary"}" data-join="${escapeHtml(r.id)}">${btnText}</button>
            </div>`;
        })
        .join("");
      container.querySelectorAll("[data-join]").forEach((btn) => {
        btn.addEventListener("click", () => onJoin(btn.dataset.join));
      });
    },

    renderMatrixModal(catalog) {
      const wrap = document.getElementById("matrix-table-wrap");
      if (!catalog || !wrap) return;
      const attacks = catalog.attack_types;
      const armors = catalog.armor_types;
      const atkKo = catalog.attack_labels;
      const armKo = catalog.armor_labels;
      const mat = catalog.damage_matrix;

      let html = `<table class="matrix-table"><thead><tr><th>공격 \\ 방어</th>`;
      for (const ar of armors) html += `<th>${armKo[ar]}<br><small>${ar}</small></th>`;
      html += `</tr></thead><tbody>`;
      for (const at of attacks) {
        html += `<tr><th><span class="atk-badge atk-${at}">${atkKo[at]}</span></th>`;
        for (const ar of armors) {
          const val = mat[at][ar];
          const pct = Math.round(val * 100);
          const cls = val >= 1.25 ? "m-strong" : val <= 0.75 ? "m-weak" : "m-neutral";
          html += `<td class="${cls}">${pct}%</td>`;
        }
        html += `</tr>`;
      }
      html += `</tbody></table>`;
      wrap.innerHTML = html;
    },

    renderLobby(lobbyData, myId, catalog, callbacks) {
      const isHost = lobbyData.host_id === myId;
      document.getElementById("lobby-room-title").textContent = lobbyData.room.title;
      document.getElementById("lobby-room-code").textContent = lobbyData.room.id;
      document.getElementById("lobby-player-count").textContent = lobbyData.players.length;

      document.getElementById("btn-start-match").disabled = !isHost;
      document.getElementById("btn-start-match").textContent = isHost ? "⚔️ 게임 시작" : "호스트 시작 대기 중...";
      document.getElementById("host-ai-controls").classList.toggle("hidden", !isHost);
      document.getElementById("host-only-note").textContent = isHost ? "(호스트 변경 가능)" : "(호스트 전용)";

      // Sync config dropdowns
      const cfg = lobbyData.config;
      const setCfg = (id, val) => {
        const el = document.getElementById(id);
        if (el) {
          el.value = String(val);
          el.disabled = !isHost;
        }
      };
      setCfg("cfg-waves", cfg.max_waves);
      setCfg("cfg-difficulty", cfg.difficulty || "classic");
      setCfg("cfg-lives", cfg.starting_lives);
      setCfg("cfg-delay", Math.round(cfg.trigger_delay));
      setCfg("cfg-hidden", cfg.allow_hidden ? 1 : 0);

      // Roster
      const rosterEl = document.getElementById("lobby-roster");
      rosterEl.innerHTML = lobbyData.players
        .map((p) => {
          const hostBadge = p.id === lobbyData.host_id ? `<span class="tag tag-host">HOST</span>` : "";
          const aiBadge = p.is_ai ? `<span class="tag tag-ai">AI·${p.ai_difficulty}</span>` : "";
          const meMark = p.id === myId ? " (나)" : "";
          const removeBtn =
            isHost && p.is_ai
              ? `<button class="btn btn-xs btn-danger" data-remove-ai="${escapeHtml(p.id)}">✕</button>`
              : "";
          return `
            <div class="roster-row" style="border-left-color:${p.color}">
              <div class="roster-name">
                <span>${escapeHtml(p.name)}${meMark}</span>
                ${hostBadge}${aiBadge}
              </div>
              <div style="display:flex;align-items:center;gap:6px;">
                <span class="muted">${p.builder_icon} ${escapeHtml(p.builder_name)}</span>
                ${removeBtn}
              </div>
            </div>`;
        })
        .join("");

      rosterEl.querySelectorAll("[data-remove-ai]").forEach((btn) => {
        btn.addEventListener("click", () => callbacks.onRemoveAi(btn.dataset.removeAi));
      });

      // Chat log
      const chatBox = document.getElementById("lobby-chat-log");
      chatBox.innerHTML = (lobbyData.chat || [])
        .map(
          (c) =>
            `<div><b style="color:${c.color}">${escapeHtml(c.sender)}:</b> ${escapeHtml(c.text)}</div>`
        )
        .join("");
      chatBox.scrollTop = chatBox.scrollHeight;

      // Builder Grid (Regular 12)
      const me = lobbyData.players.find((p) => p.id === myId);
      const myBuilderId = me ? me.builder_id : "soldier";
      const gridEl = document.getElementById("builder-grid");
      const regularBuilders = (catalog.builders || []).filter((b) => !b.hidden);
      const randBtn = document.getElementById("btn-pick-random");
      randBtn.classList.toggle("active", myBuilderId === "random");

      gridEl.innerHTML = regularBuilders
        .map((b) => {
          const sel = myBuilderId === b.id ? "selected" : "";
          const ipBadge = b.trait && b.trait.ip_tag ? `<span class="tag tag-ip">${escapeHtml(b.trait.ip_tag)}</span>` : "";
          return `
            <div class="builder-card ${sel}" data-builder="${b.id}">
              <div class="builder-card-top">
                <div class="builder-card-title">
                  <img class="pixel-sprite-card" src="/assets/sprites/${b.id}_t6.png?v=16" alt="" />
                  <span>${escapeHtml(b.name)}</span>
                </div>
                ${ipBadge}
              </div>
              <div style="color:#fde047;font-size:10.5px;font-weight:700;">★ ${escapeHtml(b.trait ? b.trait.name : b.subtitle)}</div>
              <div class="builder-tags">
                ${b.tags.map((t) => `<span class="builder-tag">${escapeHtml(t)}</span>`).join("")}
              </div>
            </div>`;
        })
        .join("");

      gridEl.querySelectorAll("[data-builder]").forEach((card) => {
        card.addEventListener("click", () => callbacks.onSelectBuilder(card.dataset.builder));
      });

      // Preview panel
      this.renderBuilderPreview(myBuilderId, catalog);
    },

    renderBuilderPreview(builderId, catalog) {
      const box = document.getElementById("builder-preview-content");
      if (!box || !catalog) return;
      if (builderId === "random") {
        const hiddenList = catalog.builders.filter((b) => b.hidden);
        box.innerHTML = `
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;">
            <span style="font-size:24px;">🎲</span>
            <div>
              <h3 style="color:#facc15;">-R 랜덤 건설자 선택됨! (시작 보너스 +10G)</h3>
              <p class="muted" style="font-size:12px;">게임 시작 시 오리지널 오마주 일반 진영 13종 중 1종, 또는 <b>15% 확률로 전설의 히든 진영 4종</b> 중 1종이 배정됩니다!</p>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:8px;">
            ${hiddenList
              .map(
                (h) => `
              <div class="preview-tower ult">
                <div style="display:flex;align-items:center;gap:6px;font-weight:800;color:#34d399;">
                  <img class="pixel-sprite-card" src="/assets/sprites/${h.id}_t6.png?v=16" alt="" />
                  <span>${escapeHtml(h.name)}</span>
                </div>
                <div style="color:#fde047;font-size:10.5px;margin-top:2px;">★ ${escapeHtml(h.trait ? h.trait.name : "")}</div>
                <div class="muted" style="margin-top:3px;font-size:10.5px;">${escapeHtml(h.trait ? h.trait.summary : h.subtitle)}</div>
              </div>`
              )
              .join("")}
          </div>`;
        return;
      }

      const b = catalog.builders.find((x) => x.id === builderId) || catalog.builders[0];
      const atkKo = catalog.attack_labels;
      const traitHtml = b.trait
        ? `<div class="trait-banner"><strong>★ 종족 고유 특성 [${escapeHtml(b.trait.name)}]</strong> — ${escapeHtml(b.trait.summary)}</div>`
        : "";
      const biomeName = BIOME_KO[b.visual_theme] || "전술 요새";
      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <div>
            <h3 style="color:${b.color};">${b.icon} ${escapeHtml(b.name)} <span class="tag" style="background:rgba(56,189,248,0.18);color:#7dd3fc;margin-left:4px;">🗺️ ${biomeName}</span> <span class="muted-tag">— ${escapeHtml(b.subtitle)}</span></h3>
            ${traitHtml}
          </div>
        </div>
        <div class="preview-towers-grid">
          ${b.towers
            .map(
              (t) => `
            <div class="preview-tower ${t.is_ultimate ? "ult" : ""}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
                <div style="display:flex;align-items:center;gap:5px;min-width:0;">
                  <img class="pixel-sprite-preview" src="/assets/sprites/${t.id}.png?v=16" alt="" />
                  <b style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(t.name)}</b>
                </div>
                <span class="atk-badge atk-${t.attack_type}">${atkKo[t.attack_type]}</span>
              </div>
              <div class="muted" style="margin:3px 0;">${escapeHtml(t.role_tag)}${!t.can_hit_air ? " · 지상" : ""}</div>
              <div style="color:#cbd5e1;">공 ${t.damage} · 속 ${t.attack_speed} · 사 ${Math.round(t.range)}</div>
              <div style="margin-top:3px;font-weight:800;">
                <span class="cost-gold">${t.cost}G</span>${t.lumber_cost ? ` <span class="cost-lumber">+${t.lumber_cost}🪵</span>` : ""}
              </div>
            </div>`
            )
            .join("")}
        </div>`;
    },

    renderWavePill(el, winfo, prefix, catalog) {
      if (!winfo) {
        el.innerHTML = `<span class="pill-title">${prefix || "최종 웨이브 완료"}</span>`;
        return;
      }
      const armKo = catalog.armor_labels[winfo.armor_type] || winfo.armor_type;
      const traitsHtml = (winfo.traits || [])
        .map((tr) => `<span class="trait-chip trait-${tr}">${TRAIT_KO[tr] || tr}</span>`)
        .join("");
      el.innerHTML = `
        <span>${winfo.icon}</span>
        <strong>${prefix}${escapeHtml(winfo.name)}</strong>
        <span class="muted">${armKo}(방${winfo.armor}) · HP ${fmtNum(winfo.hp)}×${winfo.count}</span>
        ${traitsHtml}`;
    },

    renderBattleTopBar(state, myId, catalog) {
      document.getElementById("hud-wave-num").textContent = `${state.global_wave} / ${state.max_waves}`;
      this.renderWavePill(document.getElementById("hud-current-wave"), state.current_wave_info, "", catalog);
      this.renderWavePill(
        document.getElementById("hud-next-wave"),
        state.next_wave_info,
        state.next_wave_info ? `다음 W${state.next_wave_info.wave}: ` : "",
        catalog
      );

      // Center dynamic alert banner
      const banner = document.getElementById("hud-alert-banner");
      banner.className = "alert-banner";
      const me = state.self_meta;
      if (state.status === "finished") {
        banner.classList.add("first-clear");
        banner.textContent = `🏆 대전 종료! ${state.win_reason}`;
      } else if (state.paused) {
        banner.textContent = "⏸ 게임 일시정지됨 (호스트가 재개할 수 있습니다)";
      } else if (state.global_wave === 0) {
        banner.textContent = `🛡️ 준비 시간 ${state.prep_timer.toFixed(1)}초 — 황금 테두리 교차로 명당 포켓에 첫 타워를 배치하세요!`;
      } else if (state.wave_triggered_next) {
        banner.classList.add("first-clear");
        banner.textContent = `⚡ ${state.first_clear_player_name} 선클리어! ${state.next_wave_countdown.toFixed(1)}초 후 전 플레이어 Wave ${state.global_wave + 1} 합류!`;
      } else if (me && me.stacked_waves >= 2) {
        banner.classList.add("stacked-warn");
        banner.textContent = `⚠️ 현재 내 진영 웨이브 ${me.stacked_waves}중첩! 빠르게 정리하지 않으면 라이프를 잃습니다!`;
      } else {
        banner.textContent = `⚔️ Wave ${state.global_wave} 선클리어 경쟁 중 — 가장 먼저 정리하면 보너스 +16% & 전원 다음 웨이브 압박!`;
      }

      // Host speed / prep skip buttons
      const isHost = state.host_id === myId;
      document.querySelectorAll(".btn-speed").forEach((b) => {
        b.classList.toggle("active", Number(b.dataset.speed) === state.speed);
        b.disabled = !isHost;
      });
      const skipBtn = document.getElementById("btn-skip-prep");
      skipBtn.classList.toggle("hidden", !(isHost && state.global_wave === 0 && state.status === "playing"));
      document.getElementById("btn-pause").disabled = !isHost;
      document.getElementById("btn-pause").textContent = state.paused ? "▶" : "⏸";
    },

    renderStandings(state, myId, renderer, onSelectView) {
      const list = document.getElementById("standings-list");
      const aliveCnt = state.standings.filter((s) => s.alive).length;
      document.getElementById("hud-survivors").textContent = `${aliveCnt}/${state.standings.length} 생존`;

      // Bind delegated click handler once so 10Hz updates never swallow clicks
      if (!list._boundClick) {
        list._boundClick = true;
        list.addEventListener("click", (ev) => {
          const card = ev.target.closest("[data-view]");
          if (card && list._onSelectView) list._onSelectView(card.dataset.view);
        });
      }
      list._onSelectView = onSelectView;

      // Reuse card nodes by player ID to prevent DOM thrashing & hover flicker
      const existing = new Map();
      list.querySelectorAll("[data-view]").forEach((el) => existing.set(el.dataset.view, el));
      const activeIds = new Set();

      for (const s of state.standings) {
        activeIds.add(s.id);
        let card = existing.get(s.id);
        if (!card) {
          card = document.createElement("div");
          card.dataset.view = s.id;
          card.innerHTML = `
            <div style="min-width:0;">
              <div class="standing-top"></div>
              <div class="standing-sub"></div>
              <div class="standing-stats"></div>
            </div>
            <canvas class="mini-canvas" width="78" height="54"></canvas>`;
        }
        const focusPid = renderer && renderer.getCameraFocusPlayerId ? renderer.getCameraFocusPlayerId() : state.view_player_id;
        const isViewing = s.id === focusPid;
        const isMe = s.id === myId;
        const stackBadge =
          s.alive && s.stacked_waves >= 2 ? `<span class="stack-pill">🔥 x${s.stacked_waves}중첩</span>` : "";
        const statusTxt = !s.alive
          ? `<span style="color:#f87171;">💀 W${s.eliminated_wave} 탈락</span>`
          : s.creep_count + s.spawning_count === 0 && state.global_wave > 0
          ? `<span style="color:#4ade80;">✓ 클리어</span>`
          : `<span>적 ${s.creep_count + s.spawning_count}</span>`;

        card.className = `standing-card ${isViewing ? "viewing" : ""} ${!s.alive ? "dead" : ""} ${s.stacked_waves >= 2 ? "stacked" : ""}`;
        card.style.borderLeftColor = s.color;
        card.querySelector(".standing-top").innerHTML =
          `<span>#${s.rank}</span><span>${s.builder_icon}</span><span style="overflow:hidden;text-overflow:ellipsis;">${escapeHtml(s.name)}${isMe ? " ★" : ""}</span>`;
        card.querySelector(".standing-sub").innerHTML = `<span>❤️ ${s.lives}</span>${statusTxt}${stackBadge}`;
        card.querySelector(".standing-stats").innerHTML =
          `<span class="muted">⚡선클 ${s.first_clears}</span><span class="muted">☠️${s.total_kills}</span><span style="color:#facc15;">${fmtNum(s.gold)}G</span>`;

        list.appendChild(card); // Moves to exact sorted rank position without destroying node
        const cv = card.querySelector("canvas.mini-canvas");
        if (cv) renderer.drawMiniMap(cv, s);
      }

      for (const [pid, el] of existing.entries()) {
        if (!activeIds.has(pid)) el.remove();
      }
    },

    renderCommandDock(state, myId, catalog, uiState, callbacks) {
      const lanes = state.lanes && state.lanes.length ? state.lanes : state.view_lane ? [state.view_lane] : [];
      const ownLane = lanes.find((l) => l.player_id === myId) || state.view_lane;
      if (!ownLane) return;
      const isOwn = ownLane.player_id === myId && ownLane.alive;

      // Always keep YOUR OWN resources, lumber upgrades & build bar active even while panning over rivals!
      const lane = ownLane;

      // Resources
      document.getElementById("hud-gold").textContent = fmtNum(lane.gold);
      const goldSub = document.getElementById("hud-gold-sub");
      if (goldSub) goldSub.textContent = `환급 ${lane.sell_refund_pct || 80}%`;
      document.getElementById("hud-lumber").textContent = lane.lumber;
      document.getElementById("hud-lives").textContent = `${lane.lives}/${lane.max_lives}`;
      const stackEl = document.getElementById("hud-stacked");
      stackEl.textContent = lane.stacked_waves >= 2 ? `⚠️ ${lane.stacked_waves}중첩!` : "정상";
      stackEl.style.color = lane.stacked_waves >= 2 ? "#f87171" : "#8ea1c0";

      // Lumber upgrades
      const lu = lane.lumber_upgrades || {};
      document.getElementById("lvl-attack").textContent = `Lv${lu.attack || 0}`;
      document.getElementById("lvl-speed").textContent = `Lv${lu.speed || 0}`;
      document.getElementById("lvl-range").textContent = `Lv${lu.range || 0}/5`;
      document.getElementById("lvl-heal").textContent = `${lu.heal || 0}/3`;

      document.querySelectorAll(".btn-lumber").forEach((btn) => {
        const key = btn.dataset.lumber;
        const spec = catalog.lumber_upgrades[key];
        const lvl = lu[key] || 0;
        btn.disabled = !isOwn || lane.lumber < spec.cost || lvl >= spec.max_level;
      });

      // Bonus unit button
      const bonusBtn = document.getElementById("btn-summon-bonus");
      const bonusStatus = document.getElementById("bonus-status");
      bonusBtn.disabled = !isOwn || !lane.bonus_ready;
      bonusBtn.classList.toggle("ready", isOwn && lane.bonus_ready);
      bonusStatus.textContent = lane.bonus_ready ? "소환 가능!" : `W${lane.bonus_next_wave} 가능`;

      // Builder Tower Bar (1..6)
      const builder = lane.builder || catalog.builders.find((b) => b.id === lane.builder_id) || catalog.builders[0];
      const traitChip = builder.trait
        ? ` <span class="trait-hud-chip" title="${escapeHtml(builder.trait.summary)}">★ ${escapeHtml(builder.trait.name)}</span>`
        : "";
      document.getElementById("hud-builder-label").innerHTML = `${builder.icon} ${escapeHtml(builder.name)}${
        builder.hidden ? ` <span class="tag tag-hidden">★히든</span>` : ""
      }${traitChip}`;
      const bar = document.getElementById("tower-build-bar");
      const atkKo = catalog.attack_labels;

      if (!bar._boundClick) {
        bar._boundClick = true;
        bar.addEventListener("click", (ev) => {
          const btn = ev.target.closest("[data-bp]");
          if (!btn || btn.disabled || !bar._towers) return;
          const bp = bar._towers.find((x) => x.id === btn.dataset.bp);
          if (bp && bar._onSelect) bar._onSelect(bp);
        });
      }
      bar._towers = builder.towers;
      bar._onSelect = callbacks.onSelectBlueprint;

      if (bar.dataset.builderId !== builder.id) {
        bar.dataset.builderId = builder.id;
        bar.innerHTML = builder.towers
          .map((bp) => {
            const abStr = formatAbilities(bp.ability);
            const tip = `${bp.name} (${atkKo[bp.attack_type]})\n공격 ${bp.damage} / 공속 ${bp.attack_speed} / 사거리 ${Math.round(bp.range)}\n${
              bp.can_hit_air ? "지상+공중" : "지상 전용"
            }${abStr ? "\n특수: " + abStr : ""}`;
            return `
              <button class="build-btn ${bp.is_ultimate ? "ult" : ""}" data-bp="${bp.id}" title="${escapeHtml(tip)}">
                <span class="build-hotkey">${bp.slot}</span>
                <div class="build-sprite-head">
                  <img class="pixel-sprite-build" src="/assets/sprites/${bp.id}.png?v=16" alt="" />
                  <div class="build-meta">
                    <div class="build-name">${escapeHtml(bp.name)}</div>
                    <div class="build-role">${escapeHtml(bp.role_tag)}</div>
                  </div>
                </div>
                <div class="build-foot">
                  <span class="atk-badge atk-${bp.attack_type}">${atkKo[bp.attack_type]}</span>
                  <span><span class="cost-gold">${bp.cost}G</span>${bp.lumber_cost ? `<span class="cost-lumber">+${bp.lumber_cost}🪵</span>` : ""}</span>
                </div>
              </button>`;
          })
          .join("");
      }

      bar.querySelectorAll("[data-bp]").forEach((btn) => {
        const bp = builder.towers.find((x) => x.id === btn.dataset.bp);
        if (!bp) return;
        const active = isOwn && uiState.buildBlueprint && uiState.buildBlueprint.id === bp.id;
        const canAfford = lane.gold >= bp.cost && lane.lumber >= bp.lumber_cost;
        btn.classList.toggle("active", !!active);
        btn.classList.toggle("cant-afford", !canAfford);
        btn.disabled = !isOwn;
      });

      // Selected Tower Inspector (supports inspecting BOTH own towers and any rival's tower on the unified map!)
      const selPid = uiState.selectedTowerPid || ownLane.player_id;
      const inspLane = lanes.find((l) => l.player_id === selPid) || ownLane;
      const inspIsOwn = inspLane.player_id === myId && inspLane.alive;
      this.renderInspector(inspLane, inspIsOwn, catalog, uiState.selectedTowerId, callbacks);
    },

    renderInspector(lane, isOwn, catalog, selectedTowerId, callbacks) {
      const box = document.getElementById("tower-inspector");
      if (!box._boundClick) {
        box._boundClick = true;
        box.addEventListener("click", (ev) => {
          const cb = box._cb;
          const tid = box._tid;
          if (!cb || !tid) return;
          const modeBtn = ev.target.closest("[data-mode]");
          if (modeBtn && !modeBtn.disabled) {
            cb.onTargetMode(tid, modeBtn.dataset.mode);
            return;
          }
          if (ev.target.closest("#btn-insp-upgrade") && !ev.target.closest("#btn-insp-upgrade").disabled) {
            cb.onUpgrade(tid);
            return;
          }
          if (ev.target.closest("#btn-insp-sell") && !ev.target.closest("#btn-insp-sell").disabled) {
            cb.onSell(tid);
          }
        });
      }
      box._cb = callbacks;

      const t = selectedTowerId ? lane.towers.find((x) => x.id === selectedTowerId) : null;
      box._tid = t ? t.id : null;
      if (!t) {
        if (box.dataset.sig !== "empty") {
          box.dataset.sig = "empty";
          box.innerHTML = `
            <div class="inspector-empty">
              <p><strong>배치된 타워를 클릭</strong>하면 상세 스탯·강화·판매가 표시됩니다.</p>
              <p class="muted" style="margin-top:4px;">적 크립 클릭 시 <b>🎯 점사 타깃</b>으로 집중 공격합니다.</p>
            </div>`;
        }
        return;
      }

      const up = t.next_upgrade;
      const canUp = !!(isOwn && up && lane.gold >= up.gold_cost && lane.lumber >= up.lumber_cost);
      const sig = `${lane.player_id}|${t.id}|${t.tier}|${t.mastery}|${t.damage}|${t.attack_speed}|${t.kills}|${t.target_mode}|${canUp}|${isOwn}`;
      if (box.dataset.sig === sig) return;
      box.dataset.sig = sig;

      const atkKo = catalog.attack_labels[t.attack_type] || t.attack_type;
      const dps = Math.round(t.damage * t.attack_speed);
      const abStr = formatAbilities(t.ability) || "기본 공격";
      const auraNote =
        t.aura_dmg_bonus > 0 || t.aura_spd_bonus > 0
          ? ` <span style="color:#4ade80;">(오라 +${Math.round(t.aura_dmg_bonus * 100)}%공/+${Math.round(t.aura_spd_bonus * 100)}%속)</span>`
          : "";

      const upLabel = !isOwn
        ? `👁️ ${escapeHtml(lane.name)} 타워 관전 중`
        : up
        ? `⬆️ 강화 [U] → ${fmtNum(up.damage)}공 (${fmtNum(up.gold_cost)}G${up.lumber_cost ? ` +${up.lumber_cost}🪵` : ""})`
        : "★ 최대 강화 완료";

      const modes = [
        ["first", "선두"],
        ["strong", "최강"],
        ["weak", "최약"],
        ["boss", "보스"],
      ];

      box.innerHTML = `
        <div class="insp-head">
          <div class="insp-title" style="display:flex;align-items:center;gap:6px;">
            <img class="pixel-sprite-insp" src="/assets/sprites/${t.bp_id}.png?v=16" alt="" />
            <span>${escapeHtml(t.name)}</span>
            <span class="atk-badge atk-${t.attack_type}">${atkKo}</span>
          </div>
          <span class="muted-tag">${t.can_hit_air ? "대공O" : "지상전용"} · ☠️${t.kills}</span>
        </div>
        <div class="insp-stats">
          <div class="insp-stat"><span>공격력</span><b>${fmtNum(t.damage)}</b></div>
          <div class="insp-stat"><span>공속</span><b>${t.attack_speed}/s</b></div>
          <div class="insp-stat"><span>초당DPS</span><b style="color:#facc15;">${fmtNum(dps)}</b></div>
          <div class="insp-stat"><span>사거리</span><b>${Math.round(t.range)}</b></div>
        </div>
        <div class="insp-abilities" title="${escapeHtml(abStr)}">✨ ${escapeHtml(abStr)}${auraNote}</div>
        <div class="insp-modes">
          ${modes
            .map(
              ([m, lbl]) =>
                `<button class="btn-mode ${t.target_mode === m ? "active" : ""}" data-mode="${m}" ${!isOwn ? "disabled" : ""}>${lbl}</button>`
            )
            .join("")}
        </div>
        <div class="insp-actions">
          <button id="btn-insp-upgrade" class="btn btn-xs btn-gold" ${!canUp ? "disabled" : ""}>${upLabel}</button>
          <button id="btn-insp-sell" class="btn btn-xs btn-danger" ${!isOwn ? "disabled" : ""}>판매 [X] +${fmtNum(t.sell_value)}G</button>
        </div>`;
    },

    appendFeed(text, cls = "") {
      const feed = document.getElementById("battle-feed");
      if (!feed) return;
      const div = document.createElement("div");
      div.className = `feed-line ${cls}`;
      div.textContent = text;
      feed.appendChild(div);
      while (feed.children.length > 70) feed.removeChild(feed.firstChild);
      feed.scrollTop = feed.scrollHeight;
    },

    renderVictoryModal(state, myId) {
      const modal = document.getElementById("modal-victory");
      const winner = state.standings.find((s) => s.id === state.winner_id) || state.standings[0];
      document.getElementById("victory-banner").innerHTML = `
        <h3>🏆 우승: ${winner ? `${winner.builder_icon} ${escapeHtml(winner.name)}` : "없음"}</h3>
        <p>${escapeHtml(state.win_reason || "대전 종료")}</p>`;

      let tbl = `<table class="matrix-table"><thead><tr>
        <th>순위</th><th>플레이어</th><th>건설자</th><th>최종상태</th><th>선클리어</th><th>총 처치</th><th>총 피해량</th>
      </tr></thead><tbody>`;
      for (const s of state.standings) {
        const st = s.finished_game
          ? `🏆 W${state.max_waves} 클리어`
          : s.alive
          ? `❤️ ${s.lives} 생존 (W${state.global_wave})`
          : `💀 W${s.eliminated_wave} 탈락`;
        tbl += `<tr>
          <td><b>#${s.rank}</b></td>
          <td style="color:${s.color};font-weight:700;">${escapeHtml(s.name)}</td>
          <td>${s.builder_icon} ${escapeHtml(s.builder_name)}</td>
          <td>${st}</td>
          <td>⚡ ${s.first_clears}</td>
          <td>${s.total_kills.toLocaleString()}</td>
          <td>${fmtNum(s.total_damage)}</td>
        </tr>`;
      }
      tbl += `</tbody></table>`;
      document.getElementById("victory-scoreboard").innerHTML = tbl;

      const rematchBtn = document.getElementById("btn-rematch");
      const isHost = state.host_id === myId;
      rematchBtn.disabled = !isHost;
      rematchBtn.textContent = isHost ? "🔄 대기실로 돌아가기 (재대결)" : "호스트 재대결 대기 중...";
      modal.classList.remove("hidden");
    },
  };

  window.SoldierUI = UI;
})();
