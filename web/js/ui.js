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

  const DIFF_KO = {
    normal: "입문",
    classic: "원작 솔타",
    hell: "🔥 지옥문",
  };

  function renderTierMini(p) {
    if (!p || !p.tier_icon) return "";
    const col = p.tier_color || "#cbd5e1";
    return `<span class="tier-mini" style="border-color:${col};color:${col};" title="${escapeHtml(p.tier_name || "")} (${p.mmr || 0} MMR)">${p.tier_icon} ${p.mmr || ""}</span>`;
  }

  function renderTierPillHtml(tier, mmr) {
    if (!tier) return `<span class="muted-tag">게스트</span>`;
    const col = tier.color || "#facc15";
    return `<span class="tier-pill" style="border-color:${col};color:${col};background:${col}1f;">${tier.icon} ${escapeHtml(tier.name)}${mmr !== undefined ? ` ${mmr}` : ""}</span>`;
  }

  const UI = {
    renderAccountBar(user) {
      const guestEl = document.getElementById("account-guest-area");
      const userEl = document.getElementById("account-user-area");
      const nickInput = document.getElementById("input-nickname");
      if (!guestEl || !userEl) return;
      if (!user) {
        guestEl.classList.remove("hidden");
        userEl.classList.add("hidden");
        if (nickInput) nickInput.disabled = false;
        return;
      }
      guestEl.classList.add("hidden");
      userEl.classList.remove("hidden");
      const pill = document.getElementById("account-tier-pill");
      if (pill && user.tier) {
        const col = user.tier.color || "#facc15";
        pill.style.borderColor = col;
        pill.style.color = col;
        pill.style.background = `${col}22`;
        pill.textContent = `${user.tier.icon} ${user.tier.name} ${user.mmr} MMR`;
      }
      const nm = document.getElementById("account-display-name");
      if (nm) nm.textContent = user.display_name;
      if (nickInput) {
        nickInput.value = user.display_name;
        nickInput.disabled = true;
      }
    },

    renderServerStats(stats) {
      if (!stats) return;
      const setTxt = (id, val) => {
        const el = document.getElementById(id);
        if (el && val !== undefined) el.textContent = String(val);
      };
      setTxt("stat-online", stats.online_count);
      setTxt("stat-rooms", stats.active_rooms);
      setTxt("stat-queue", stats.queue_count);
    },

    renderQueueBox(qData) {
      const box = document.getElementById("ranked-queue-box");
      const btn = document.getElementById("btn-ranked-queue");
      if (!box || !btn) return;
      const inQ = !!(qData && qData.in_queue);
      box.classList.toggle("hidden", !inQ);
      btn.classList.toggle("hidden", inQ);
      if (!inQ) return;
      const txt = document.getElementById("queue-status-text");
      if (txt) {
        txt.textContent = `8인 랭크 매칭 대기 중 (${qData.queue_count || 1}/8명) · ${qData.queue_countdown || 0}초 후 AI 보충 출발`;
      }
      const chips = document.getElementById("queue-player-chips");
      if (chips) {
        chips.innerHTML = (qData.queued_names || [])
          .map((n) => `<span class="queue-chip">⚔️ ${escapeHtml(n)}</span>`)
          .join("");
      }
    },

    renderHomeMiniLeaderboard(data, tab = "rank") {
      const box = document.getElementById("home-mini-leaderboard");
      if (!box) return;
      if (!data) {
        box.innerHTML = `<div class="empty-state">리더보드를 불러오는 중...</div>`;
        return;
      }
      if (tab === "speedrun") {
        const rows = (data.speedrun_top || []).slice(0, 5);
        if (!rows.length) {
          box.innerHTML = `<div class="empty-state">아직 75R 클리어 기록이 없습니다. 첫 번째 전설이 되어보세요!</div>`;
          return;
        }
        box.innerHTML = rows
          .map(
            (r) => `
            <div class="mini-lb-row">
              <span class="mini-lb-rank">#${r.rank}</span>
              <span class="mini-lb-name">
                <img class="pixel-sprite-lb" loading="lazy" decoding="async" src="/assets/anim/${escapeHtml(r.builder_id)}_t6.webp?v=22" alt="" />
                <strong>${escapeHtml(r.display_name)}</strong>
                <span class="muted-tag">${escapeHtml(r.builder_name)}</span>
              </span>
              <span class="mini-lb-val">⏱️ ${escapeHtml(r.clear_time_label)}</span>
            </div>`
          )
          .join("");
        return;
      }
      const rows = (data.rank_top || []).slice(0, 5);
      if (!rows.length) {
        box.innerHTML = `<div class="empty-state">등록된 랭크 지휘관이 없습니다. 회원가입 후 첫 대전을 시작하세요!</div>`;
        return;
      }
      box.innerHTML = rows
        .map(
          (u) => `
          <div class="mini-lb-row">
            <span class="mini-lb-rank">#${u.rank}</span>
            <span class="mini-lb-name">
              ${renderTierPillHtml(u.tier)}
              <strong>${escapeHtml(u.display_name)}</strong>
            </span>
            <span class="mini-lb-val" style="color:${u.tier?.color || "#facc15"};">${u.mmr} MMR</span>
          </div>`
        )
        .join("");
    },

    renderLeaderboardModal(data, tab = "rank", diff = "all") {
      const legend = document.getElementById("tier-legend-strip");
      if (legend && data && data.tiers) {
        legend.innerHTML = data.tiers
          .map(
            (t) =>
              `<span class="tier-legend-item" style="border-color:${t.color};color:${t.color};">${t.icon} ${escapeHtml(t.name)} ${
                t.min_mmr === 0 ? `<1000` : `${t.min_mmr}+`
              }</span>`
          )
          .join("");
      }
      const filterEl = document.getElementById("lb-diff-filter");
      if (filterEl) filterEl.classList.toggle("hidden", tab !== "speedrun");

      const wrap = document.getElementById("leaderboard-table-wrap");
      if (!wrap) return;
      if (!data) {
        wrap.innerHTML = `<div class="empty-state">불러오는 중...</div>`;
        return;
      }
      if (tab === "speedrun") {
        const rows = data.speedrun_top || [];
        if (!rows.length) {
          wrap.innerHTML = `<div class="empty-state">해당 난이도에 등록된 75R 최속 클리어 기록이 없습니다.</div>`;
          return;
        }
        wrap.innerHTML = `<table class="matrix-table"><thead><tr>
          <th>순위</th><th>클리어 타임</th><th>지휘관</th><th>종족</th><th>난이도</th><th>인원</th><th>남은 라이프</th>
        </tr></thead><tbody>
        ${rows
          .map(
            (r) => `<tr>
            <td><b>#${r.rank}</b></td>
            <td style="color:#7dd3fc;font-weight:900;">⏱️ ${escapeHtml(r.clear_time_label)}</td>
            <td>${renderTierPillHtml(r.tier)} <b>${escapeHtml(r.display_name)}</b></td>
            <td><img class="pixel-sprite-lb" loading="lazy" decoding="async" src="/assets/anim/${escapeHtml(r.builder_id)}_t6.webp?v=22" alt="" /> ${escapeHtml(r.builder_name)}</td>
            <td>${DIFF_KO[r.difficulty] || r.difficulty}</td>
            <td>${r.player_count}인</td>
            <td>❤️ ${r.lives_left}</td>
          </tr>`
          )
          .join("")}
        </tbody></table>`;
        return;
      }

      const rows = data.rank_top || [];
      if (!rows.length) {
        wrap.innerHTML = `<div class="empty-state">아직 등록된 랭크 지휘관이 없습니다.</div>`;
        return;
      }
      wrap.innerHTML = `<table class="matrix-table"><thead><tr>
        <th>순위</th><th>티어</th><th>지휘관</th><th>MMR</th><th>전적 (승률)</th><th>75R 클리어</th><th>최속 75R</th><th>선클리어</th>
      </tr></thead><tbody>
      ${rows
        .map(
          (u) => `<tr>
          <td><b>#${u.rank}</b></td>
          <td>${renderTierPillHtml(u.tier)}</td>
          <td><b>${escapeHtml(u.display_name)}</b></td>
          <td style="color:${u.tier?.color || "#facc15"};font-weight:900;">${u.mmr}</td>
          <td>${u.wins}승 / ${u.games_played}전 (${u.win_rate}%)</td>
          <td>🏆 ${u.clears_75r}회</td>
          <td style="color:#7dd3fc;">${escapeHtml(u.best_75r_label)}</td>
          <td>⚡ ${u.total_first_clears}</td>
        </tr>`
        )
        .join("")}
      </tbody></table>`;
    },

    renderProfileModal(data) {
      const box = document.getElementById("profile-modal-content");
      if (!box) return;
      if (!data || !data.user) {
        box.innerHTML = `<div class="empty-state">로그인 후 전적을 확인할 수 있습니다.</div>`;
        return;
      }
      const u = data.user;
      const t = u.tier;
      const nextNote = t.next_mmr
        ? `다음 티어까지 <b>${t.to_next} MMR</b> (${u.mmr} / ${t.next_mmr})`
        : `👑 최고 티어 <b>그랜드마스터</b> 달성!`;
      const hist = data.recent_matches || [];
      const histHtml = hist.length
        ? `<table class="matrix-table"><thead><tr>
            <th>방 제목</th><th>순위</th><th>종족</th><th>난이도</th><th>도달</th><th>MMR 변동</th>
          </tr></thead><tbody>
          ${hist
            .map((h) => {
              const cls = h.mmr_delta >= 0 ? "mmr-delta-pos" : "mmr-delta-neg";
              const sign = h.mmr_delta >= 0 ? "+" : "";
              const waveStr = h.clear_time_label && h.clear_time_label !== "-" ? `🏆 75R (${h.clear_time_label})` : `W${h.highest_wave}`;
              return `<tr>
                <td>${escapeHtml(h.room_title)}</td>
                <td><b>#${h.rank}</b> / ${h.total_players}인</td>
                <td>${escapeHtml(h.builder_name)}</td>
                <td>${DIFF_KO[h.difficulty] || h.difficulty}</td>
                <td>${waveStr}</td>
                <td class="${cls}">${sign}${h.mmr_delta} (${h.mmr_after})</td>
              </tr>`;
            })
            .join("")}
          </tbody></table>`
        : `<div class="empty-state">아직 기록된 대전이 없습니다. 공식 8인 랭크 매칭으로 첫 승리에 도전해 보세요!</div>`;

      box.innerHTML = `
        <div class="profile-hero">
          <div style="display:flex;align-items:center;gap:14px;flex:1;min-width:0;">
            <div class="profile-tier-big">${t.icon}</div>
            <div style="flex:1;min-width:0;">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <h3 style="font-size:18px;color:#fff;">${escapeHtml(u.display_name)}</h3>
                ${renderTierPillHtml(t, u.mmr)}
                <span class="muted-tag">글로벌 #${u.global_rank || "-"}</span>
              </div>
              <div style="font-size:11.5px;color:#cbd5e1;margin-top:4px;">${nextNote}</div>
              <div class="profile-progress-track">
                <div class="profile-progress-fill" style="width:${t.progress_pct}%;background:${t.color};"></div>
              </div>
            </div>
          </div>
        </div>
        <div class="profile-stat-grid">
          <div class="profile-stat-box"><span>통산 전적</span><b>${u.wins}승 / ${u.games_played}전</b></div>
          <div class="profile-stat-box"><span>승률</span><b style="color:#4ade80;">${u.win_rate}%</b></div>
          <div class="profile-stat-box"><span>75R 최속 클리어</span><b style="color:#7dd3fc;">${escapeHtml(u.best_75r_label)}</b></div>
          <div class="profile-stat-box"><span>누적 선클리어</span><b style="color:#facc15;">⚡ ${u.total_first_clears}</b></div>
        </div>
        <h4 style="color:#facc15;margin-bottom:6px;font-size:12.5px;">📜 최근 대전 기록 (최대 15전)</h4>
        ${histHtml}`;
    },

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
          const tierBadge = !p.is_ai ? renderTierMini(p) : "";
          const meMark = p.id === myId ? " (나)" : "";
          const removeBtn =
            isHost && p.is_ai
              ? `<button class="btn btn-xs btn-danger" data-remove-ai="${escapeHtml(p.id)}">✕</button>`
              : "";
          return `
            <div class="roster-row" style="border-left-color:${p.color}">
              <div class="roster-name">
                ${tierBadge}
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
                  <img class="pixel-sprite-card" loading="lazy" decoding="async" src="/assets/anim/${b.id}_t6.webp?v=22" alt="" />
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
                  <img class="pixel-sprite-card" loading="lazy" decoding="async" src="/assets/anim/${h.id}_t6.webp?v=22" alt="" />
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
      const sharedNote = (catalog.shared_towers || [])
        .map((st) => `${st.icon} <b>${escapeHtml(st.name)}</b>(${st.cost}G · ${escapeHtml(st.role_tag)})`)
        .join(" &nbsp;|&nbsp; ");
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
                  <img class="pixel-sprite-preview" loading="lazy" decoding="async" src="/assets/anim/${t.id}.webp?v=22" alt="" />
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
        </div>
        ${sharedNote ? `<div class="muted" style="font-size:11px;margin-top:6px;">🛠️ 전 종족 공용 건설 [7·8]: ${sharedNote}</div>` : ""}`;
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
        const tierTiny = !s.is_ai && s.tier_icon ? `<span title="${escapeHtml(s.tier_name)} ${s.mmr}">${s.tier_icon}</span>` : "";
        card.querySelector(".standing-top").innerHTML =
          `<span>#${s.rank}</span><span>${s.builder_icon}</span>${tierTiny}<span style="overflow:hidden;text-overflow:ellipsis;">${escapeHtml(s.name)}${isMe ? " ★" : ""}</span>`;
        card.querySelector(".standing-sub").innerHTML = `<span>❤️ ${s.lives}</span>${statusTxt}${stackBadge}`;
        card.querySelector(".standing-stats").innerHTML =
          `<span class="muted">⚡선클 ${s.first_clears}</span><span class="muted">☠️${s.total_kills}</span><span style="color:#facc15;">${fmtNum(s.gold)}G</span>`;

        list.appendChild(card); // Moves to exact sorted rank position without destroying node
        const cv = card.querySelector("canvas.mini-canvas");
        if (cv) {
          const nowT = performance.now();
          const rev = s.towers_rev || 0;
          if (!cv._lastDraw || cv._lastRev !== rev || nowT - cv._lastDraw > 320) {
            cv._lastDraw = nowT;
            cv._lastRev = rev;
            renderer.drawMiniMap(cv, s);
          }
        }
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

      // Builder Tower Bar (1..6 Faction + 7..8 Shared Utilities)
      const builder = lane.builder || catalog.builders.find((b) => b.id === lane.builder_id) || catalog.builders[0];
      const allBuildTowers = [...(builder.towers || []), ...(catalog.shared_towers || [])];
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
      bar._towers = allBuildTowers;
      bar._onSelect = callbacks.onSelectBlueprint;

      if (bar.dataset.builderId !== builder.id) {
        bar.dataset.builderId = builder.id;
        bar.innerHTML = allBuildTowers
          .map((bp) => {
            const abStr = formatAbilities(bp.ability);
            const tip = `${bp.name} (${bp.is_shared ? "공용 유틸" : atkKo[bp.attack_type]})\n공격 ${bp.damage} / 공속 ${bp.attack_speed} / 사거리 ${Math.round(bp.range)}\n${
              bp.can_hit_air ? "지상+공중" : "지상 전용"
            }${abStr ? "\n특수: " + abStr : ""}`;
            const kindCls = bp.is_shared ? "shared" : bp.is_ultimate ? "ult" : "";
            const footBadge = bp.is_shared
              ? `<span class="shared-badge">공용</span>`
              : `<span class="atk-badge atk-${bp.attack_type}">${atkKo[bp.attack_type]}</span>`;
            return `
              <button class="build-btn ${kindCls}" data-bp="${bp.id}" title="${escapeHtml(tip)}">
                <span class="build-hotkey">${bp.slot}</span>
                <div class="build-sprite-head">
                  <img class="pixel-sprite-build" decoding="async" src="/assets/anim/${bp.id}.webp?v=22" alt="" />
                  <div class="build-meta">
                    <div class="build-name">${escapeHtml(bp.name)}</div>
                    <div class="build-role">${escapeHtml(bp.role_tag)}</div>
                  </div>
                </div>
                <div class="build-foot">
                  ${footBadge}
                  <span><span class="cost-gold">${bp.cost}G</span>${bp.lumber_cost ? `<span class="cost-lumber">+${bp.lumber_cost}🪵</span>` : ""}</span>
                </div>
              </button>`;
          })
          .join("");
      }

      bar.querySelectorAll("[data-bp]").forEach((btn) => {
        const bp = allBuildTowers.find((x) => x.id === btn.dataset.bp);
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
          if (ev.target.closest("#btn-insp-sell") && !ev.target.closest("#btn-insp-sell").disabled) {
            cb.onSell(tid);
          }
        });
      }
      box._cb = callbacks;

      const t = selectedTowerId ? lane.towers.find((x) => x.id === selectedTowerId) : null;
      box._tid = t ? t.id : null;
      const inspSection = box.closest(".dock-inspector");
      if (inspSection) inspSection.classList.toggle("insp-active", !!t);
      if (!t) {
        if (box.dataset.sig !== "empty") {
          box.dataset.sig = "empty";
          box.innerHTML = `
            <div class="inspector-empty">
              <p><strong>배치된 타워를 클릭</strong>하면 상세 스탯·타겟·판매가 표시됩니다.</p>
              <p class="muted" style="margin-top:4px;">적 크립 클릭 시 <b>🎯 점사 타깃</b>으로 집중 공격합니다.</p>
            </div>`;
        }
        return;
      }

      const sig = `${lane.player_id}|${t.id}|${t.damage}|${t.attack_speed}|${t.kills}|${t.target_mode}|${isOwn}`;
      if (box.dataset.sig === sig) return;
      box.dataset.sig = sig;

      const atkKo = catalog.attack_labels[t.attack_type] || t.attack_type;
      const dps = Math.round(t.damage * t.attack_speed);
      const abStr = formatAbilities(t.ability) || "기본 공격";
      const auraNote =
        t.aura_dmg_bonus > 0 || t.aura_spd_bonus > 0
          ? ` <span style="color:#4ade80;">(오라 +${Math.round(t.aura_dmg_bonus * 100)}%공/+${Math.round(t.aura_spd_bonus * 100)}%속)</span>`
          : "";
      const headBadge = t.is_shared
        ? `<span class="shared-badge">공용</span>`
        : `<span class="atk-badge atk-${t.attack_type}">${atkKo}</span>`;
      const ownerNote = !isOwn ? `<span class="muted-tag" style="flex:1;">👁️ ${escapeHtml(lane.name)} 타워 관전</span>` : "";

      const modes = [
        ["first", "선두"],
        ["strong", "최강"],
        ["weak", "최약"],
        ["boss", "보스"],
      ];

      box.innerHTML = `
        <div class="insp-head">
          <div class="insp-title" style="display:flex;align-items:center;gap:6px;">
            <img class="pixel-sprite-insp" decoding="async" src="/assets/anim/${t.bp_id}.webp?v=22" alt="" />
            <span>${escapeHtml(t.name)}</span>
            ${headBadge}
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
          ${ownerNote}
          <button id="btn-insp-sell" class="btn btn-xs btn-danger" style="flex:1;" ${!isOwn ? "disabled" : ""}>판매 [X] +${fmtNum(t.sell_value)}G</button>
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

      const mmrBox = document.getElementById("victory-mmr-box");
      const mmrUpdates = state.mmr_updates || {};
      const myUpd = myId ? mmrUpdates[myId] : null;
      if (mmrBox) {
        if (myUpd) {
          const sign = myUpd.mmr_delta >= 0 ? "+" : "";
          const cls = myUpd.mmr_delta >= 0 ? "mmr-delta-pos" : "mmr-delta-neg";
          const promoHtml = myUpd.promoted
            ? `<div class="promo-badge">🎉 승급 축하! ${myUpd.tier_before.icon} ${escapeHtml(myUpd.tier_before.name)} → ${myUpd.tier_after.icon} ${escapeHtml(myUpd.tier_after.name)} 달성!</div>`
            : "";
          const recHtml = myUpd.new_75r_record
            ? `<div class="record-badge">⏱️ 75R 최속 클리어 신기록 갱신! (${escapeHtml(myUpd.clear_time_label)})</div>`
            : "";
          mmrBox.innerHTML = `
            ${promoHtml}${recHtml}
            <div style="font-size:13px;">
              내 랭크 변동: ${renderTierPillHtml(myUpd.tier_after, myUpd.mmr_after)}
              <span class="${cls}" style="margin-left:6px;">(${sign}${myUpd.mmr_delta} MMR)</span>
            </div>`;
          mmrBox.classList.remove("hidden");
        } else {
          mmrBox.innerHTML = `<div class="muted" style="font-size:12px;">🔐 무료 계정으로 로그인하면 <b>브론즈~그랜드마스터 랭크 MMR</b> 및 <b>75R 최속 클리어 리더보드</b>에 공식 기록됩니다!</div>`;
          mmrBox.classList.remove("hidden");
        }
      }

      let tbl = `<table class="matrix-table"><thead><tr>
        <th>순위</th><th>플레이어</th><th>티어/변동</th><th>건설자</th><th>최종상태</th><th>선클리어</th><th>총 처치</th><th>총 피해량</th>
      </tr></thead><tbody>`;
      for (const s of state.standings) {
        const st = s.finished_game
          ? `🏆 W${state.max_waves} 클리어`
          : s.alive
          ? `❤️ ${s.lives} 생존 (W${state.global_wave})`
          : `💀 W${s.eliminated_wave} 탈락`;
        const upd = mmrUpdates[s.id];
        let tierCell = s.is_ai ? `<span class="muted-tag">AI·${s.ai_difficulty}</span>` : renderTierMini(s) || `<span class="muted-tag">게스트</span>`;
        if (upd) {
          const sign = upd.mmr_delta >= 0 ? "+" : "";
          const cls = upd.mmr_delta >= 0 ? "mmr-delta-pos" : "mmr-delta-neg";
          tierCell = `${renderTierPillHtml(upd.tier_after, upd.mmr_after)} <span class="${cls}">${sign}${upd.mmr_delta}</span>`;
        }
        tbl += `<tr>
          <td><b>#${s.rank}</b></td>
          <td style="color:${s.color};font-weight:700;">${escapeHtml(s.name)}</td>
          <td>${tierCell}</td>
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
