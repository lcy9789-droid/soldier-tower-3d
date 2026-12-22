/**
 * Soldier Tower Multiplayer Client Application & WebSocket Controller.
 */
(function () {
  const UI = window.SoldierUI;
  const SFX = window.SoundEngine;

  const app = {
    ws: null,
    clientId: null,
    catalog: null,
    buildersById: {},
    sharedById: {},
    wavesByNum: {},
    laneCache: new Map(),
    matchStaticByPid: new Map(),
    matchConfig: null,
    lastStandingsRows: null,
    miniCreepsCache: new Map(),
    lastSentAoiKey: "",
    lastAoiSentAt: 0,
    roomId: null,
    role: "player",
    lobbyState: null,
    gameState: null,
    victoryShown: false,
    pendingQuickMode: null,
    overviewActive: false,

    authToken: localStorage.getItem("std_auth_token") || "",
    user: null,
    authMode: "login",
    homeLbTab: "rank",
    playModeTab: "ranked",
    aiHomeSize: "4p",
    modalLbTab: "rank",
    modalLbDiff: "all",
    leaderboardCache: null,

    uiState: {
      buildBlueprint: null,
      selectedTowerId: null,
      selectedTowerPid: null,
      hoverTile: null,
      hoverPx: null,
      hoverScreen: null,
      isOwnLane: false,
    },

    orbitDrag: {
      active: false,
      moved: false,
      lastX: 0,
      lastY: 0,
    },

    panDrag: {
      active: false,
      moved: false,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
    },

    minimapDrag: false,
    keysHeld: new Set(),

    renderer: null,
    lastFrameTime: performance.now(),
    seenEventSeq: 0,
    lastCameraBannerPid: null,
  };

  function connectWS() {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${location.host}/ws`;
    const ws = new WebSocket(url);
    app.ws = ws;

    ws.onopen = () => {
      if (app.authToken) {
        send({ type: "auth", token: app.authToken });
      } else {
        const savedName = localStorage.getItem("std_nickname");
        const nameInput = document.getElementById("input-nickname");
        if (savedName && !nameInput.value) nameInput.value = savedName;
        if (nameInput.value.trim()) {
          send({ type: "set_name", name: nameInput.value.trim() });
        }
      }
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        handleMessage(msg);
      } catch (err) {
        console.error("WS parse error", err);
      }
    };

    ws.onclose = () => {
      UI.toast("서버 연결이 끊겼습니다. 2초 후 재연결합니다...", "error");
      setTimeout(connectWS, 2000);
    };
  }

  function send(payload) {
    if (app.ws && app.ws.readyState === WebSocket.OPEN) {
      app.ws.send(JSON.stringify(payload));
    }
  }

  function getNickname() {
    if (app.user && app.user.display_name) return app.user.display_name;
    const inp = document.getElementById("input-nickname");
    const val = (inp.value || "").trim() || `지휘관_${(app.clientId || "00").slice(-3)}`;
    localStorage.setItem("std_nickname", val);
    return val;
  }

  async function fetchLeaderboard(diff = app.modalLbDiff) {
    try {
      const res = await fetch(`/api/leaderboard?difficulty=${encodeURIComponent(diff || "all")}`);
      const data = await res.json();
      if (data && data.ok) {
        app.leaderboardCache = data;
        UI.renderServerStats(data);
        UI.renderHomeMiniLeaderboard(data, app.homeLbTab);
        const modal = document.getElementById("modal-leaderboard");
        if (modal && !modal.classList.contains("hidden")) {
          UI.renderLeaderboardModal(data, app.modalLbTab, app.modalLbDiff);
        }
      }
    } catch (err) {
      console.error("Leaderboard fetch failed", err);
    }
  }

  async function openLeaderboardModal(defaultTab = "rank") {
    app.modalLbTab = defaultTab;
    document.querySelectorAll("[data-modal-lb]").forEach((b) => {
      b.classList.toggle("active", b.dataset.modalLb === app.modalLbTab);
    });
    document.getElementById("modal-leaderboard").classList.remove("hidden");
    if (app.leaderboardCache) {
      UI.renderLeaderboardModal(app.leaderboardCache, app.modalLbTab, app.modalLbDiff);
    }
    await fetchLeaderboard(app.modalLbDiff);
  }

  async function openProfileModal() {
    if (!app.authToken) {
      openAuthModal("login");
      return;
    }
    const modal = document.getElementById("modal-profile");
    modal.classList.remove("hidden");
    document.getElementById("profile-modal-content").innerHTML = `<div class="empty-state">전적을 불러오는 중...</div>`;
    try {
      const res = await fetch("/api/auth/me", { headers: { Authorization: `Bearer ${app.authToken}` } });
      const data = await res.json();
      if (data && data.ok && data.user) {
        app.user = data.user;
        UI.renderAccountBar(app.user);
        UI.renderProfileModal(data);
      } else {
        UI.renderProfileModal(null);
      }
    } catch (_) {
      UI.renderProfileModal(null);
    }
  }

  function openAuthModal(mode = "login") {
    app.authMode = mode;
    document.getElementById("tab-auth-login").classList.toggle("active", mode === "login");
    document.getElementById("tab-auth-register").classList.toggle("active", mode === "register");
    document.getElementById("auth-display-row").classList.toggle("hidden", mode !== "register");
    document.getElementById("btn-auth-submit").textContent = mode === "register" ? "✨ 무료 계정 가입 및 로그인" : "🔐 로그인";
    const errEl = document.getElementById("auth-error");
    errEl.classList.add("hidden");
    errEl.textContent = "";
    document.getElementById("modal-auth").classList.remove("hidden");
    setTimeout(() => document.getElementById("auth-username")?.focus(), 40);
  }

  async function submitAuthForm(ev) {
    ev.preventDefault();
    const username = document.getElementById("auth-username").value.trim();
    const password = document.getElementById("auth-password").value;
    const display_name = document.getElementById("auth-display-name").value.trim();
    const errEl = document.getElementById("auth-error");
    errEl.classList.add("hidden");

    const endpoint = app.authMode === "register" ? "/api/auth/register" : "/api/auth/login";
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, display_name }),
      });
      const data = await res.json();
      if (!data.ok) {
        errEl.textContent = data.error || "인증에 실패했습니다.";
        errEl.classList.remove("hidden");
        return;
      }
      app.authToken = data.token;
      app.user = data.user;
      localStorage.setItem("std_auth_token", data.token);
      UI.renderAccountBar(app.user);
      send({ type: "auth", token: app.authToken });
      document.getElementById("modal-auth").classList.add("hidden");
      document.getElementById("auth-password").value = "";
      UI.toast(`${app.user.tier.icon} ${app.user.display_name} 지휘관님 환영합니다!`);
      fetchLeaderboard();
    } catch (_) {
      errEl.textContent = "서버와 통신할 수 없습니다.";
      errEl.classList.remove("hidden");
    }
  }

  async function logoutAccount() {
    const tok = app.authToken;
    app.authToken = "";
    app.user = null;
    localStorage.removeItem("std_auth_token");
    UI.renderAccountBar(null);
    send({ type: "auth", token: "" });
    if (tok) {
      fetch("/api/auth/logout", { method: "POST", headers: { Authorization: `Bearer ${tok}` } }).catch(() => {});
    }
    UI.toast("로그아웃되었습니다.");
  }

  async function restoreSessionOnBoot() {
    if (!app.authToken) {
      UI.renderAccountBar(null);
      return;
    }
    try {
      const res = await fetch("/api/auth/me", { headers: { Authorization: `Bearer ${app.authToken}` } });
      const data = await res.json();
      if (data && data.ok && data.user) {
        app.user = data.user;
        UI.renderAccountBar(app.user);
        send({ type: "auth", token: app.authToken });
      } else {
        app.authToken = "";
        localStorage.removeItem("std_auth_token");
        UI.renderAccountBar(null);
      }
    } catch (_) {
      UI.renderAccountBar(null);
    }
  }

  function handleMessage(msg) {
    switch (msg.type) {
      case "welcome":
        app.clientId = msg.client_id;
        app.catalog = msg.catalog;
        app.buildersById = {};
        for (const b of msg.catalog.builders || []) {
          const bpMap = {};
          for (const t of b.towers || []) bpMap[t.id] = t;
          b._bpMap = bpMap;
          app.buildersById[b.id] = b;
        }
        app.sharedById = {};
        for (const st of msg.catalog.shared_towers || []) app.sharedById[st.id] = st;
        app.wavesByNum = {};
        for (const w of msg.catalog.waves_preview || []) app.wavesByNum[w.wave] = w;
        app.renderer.initMap(msg.catalog.grid);
        UI.renderMatrixModal(msg.catalog);
        UI.renderRoomList(msg.rooms, joinRoom);
        UI.renderServerStats(msg);
        {
          // Auto-join friend invite URL (?room=ABCD) once on initial load
          const params = new URLSearchParams(location.search);
          const inviteCode = (params.get("room") || "").trim().toUpperCase();
          if (inviteCode && !app.inviteHandled) {
            app.inviteHandled = true;
            try {
              history.replaceState(null, "", location.pathname);
            } catch (_) {}
            joinRoom(inviteCode);
          }
        }
        break;

      case "room_list":
        UI.renderRoomList(msg.rooms, joinRoom);
        UI.renderServerStats(msg);
        break;

      case "auth_ok":
        app.user = msg.user || null;
        UI.renderAccountBar(app.user);
        break;

      case "queue_status":
        UI.renderServerStats(msg);
        UI.renderQueueBox(msg);
        break;

      case "joined_room":
        UI.renderQueueBox({ in_queue: false });
        resetMatchSyncCaches();
        app.roomId = msg.room_id;
        app.role = msg.role;
        app.victoryShown = false;
        if (app.pendingQuickMode) {
          const spec = typeof app.pendingQuickMode === "string"
            ? { size: app.pendingQuickMode, aiDiff: "mixed" }
            : app.pendingQuickMode;
          app.pendingQuickMode = null;
          const size = spec.size || "4p";
          const aiDiff = spec.aiDiff || "mixed";
          if (size === "4p") {
            if (aiDiff === "mixed") {
              send({ type: "add_ai", count: 1, difficulty: "easy", builder_id: "random" });
              send({ type: "add_ai", count: 1, difficulty: "normal", builder_id: "random" });
              send({ type: "add_ai", count: 1, difficulty: "hard", builder_id: "random" });
            } else {
              send({ type: "add_ai", count: 3, difficulty: aiDiff, builder_id: "random" });
            }
          } else if (size === "8p") {
            if (aiDiff === "mixed") {
              send({ type: "add_ai", count: 2, difficulty: "easy", builder_id: "random" });
              send({ type: "add_ai", count: 2, difficulty: "normal", builder_id: "random" });
              send({ type: "add_ai", count: 2, difficulty: "hard", builder_id: "random" });
              send({ type: "add_ai", count: 1, difficulty: "pro", builder_id: "random" });
            } else {
              send({ type: "add_ai", count: 7, difficulty: aiDiff, builder_id: "random" });
            }
          }
        }
        break;

      case "left_room":
        app.roomId = null;
        app.lobbyState = null;
        app.gameState = null;
        resetMatchSyncCaches();
        app.uiState.buildBlueprint = null;
        app.uiState.selectedTowerId = null;
        app.uiState.selectedTowerPid = null;
        app.overviewActive = false;
        app.renderer.clearFx();
        document.getElementById("modal-victory").classList.add("hidden");
        UI.showScreen("home");
        UI.renderRoomList(msg.rooms, joinRoom);
        fetchLeaderboard();
        break;

      case "lobby_state":
        app.lobbyState = msg;
        app.gameState = null;
        resetMatchSyncCaches();
        app.victoryShown = false;
        app.uiState.buildBlueprint = null;
        app.uiState.selectedTowerId = null;
        app.uiState.selectedTowerPid = null;
        app.overviewActive = false;
        app.renderer.clearFx();
        document.getElementById("modal-victory").classList.add("hidden");
        UI.showScreen("lobby");
        UI.renderLobby(msg, app.clientId, app.catalog, {
          onSelectBuilder: (bid) => send({ type: "select_builder", builder_id: bid }),
          onRemoveAi: (pid) => send({ type: "remove_ai", player_id: pid }),
        });
        break;

      case "chat":
        if (app.lobbyState && !app.gameState) {
          app.lobbyState.chat.push(msg.entry);
          const box = document.getElementById("lobby-chat-log");
          const d = document.createElement("div");
          d.innerHTML = `<b style="color:${msg.entry.color}"></b> `;
          d.querySelector("b").textContent = `${msg.entry.sender}:`;
          d.appendChild(document.createTextNode(msg.entry.text));
          box.appendChild(d);
          box.scrollTop = box.scrollHeight;
        } else if (app.gameState) {
          UI.appendFeed(`${msg.entry.sender}: ${msg.entry.text}`, msg.entry.system ? "sys-info" : "");
        }
        break;

      case "state":
        onGameState(msg);
        break;

      case "action_ok":
        if (msg.action === "build_tower") {
          SFX.playBuild();
          // Keep build mode active if holding Shift, otherwise exit cleanly
          if (!app.shiftHeld) app.uiState.buildBlueprint = null;
        } else if (msg.action === "sell_tower") {
          SFX.playSell();
          app.uiState.selectedTowerId = null;
          app.uiState.selectedTowerPid = null;
        }
        break;

      case "toast":
      case "error":
        UI.toast(msg.message, msg.level || "error");
        break;
    }
  }

  function getAllLanes(state = app.gameState) {
    if (!state) return [];
    if (state.lanes && state.lanes.length) return state.lanes;
    return state.view_lane ? [state.view_lane] : [];
  }

  function getOwnLane(state = app.gameState) {
    const lanes = getAllLanes(state);
    return lanes.find((l) => l.player_id === app.clientId) || (state && state.view_lane) || lanes[0] || null;
  }

  function updateCameraLocationBanner() {
    const specBanner = document.getElementById("spectator-banner");
    if (!specBanner || !app.gameState || !app.renderer) return;
    const lanes = getAllLanes();
    if (lanes.length <= 1) {
      specBanner.classList.add("hidden");
      return;
    }
    const focusPid = app.renderer.getCameraFocusPlayerId();
    const isOverviewZoom = app.overviewActive || app.renderer.camZoom > 1.65;
    const bannerKey = isOverviewZoom ? "_overview" : focusPid;
    if (bannerKey === app.lastCameraBannerPid) return;
    app.lastCameraBannerPid = bannerKey;

    if (isOverviewZoom) {
      specBanner.classList.add("hidden");
      return;
    }
    if (focusPid && focusPid !== app.clientId) {
      const target = lanes.find((l) => l.player_id === focusPid);
      if (target) {
        const b = target.builder || app.buildersById[target.builder_id];
        specBanner.classList.remove("hidden");
        document.getElementById("spectator-target-name").textContent = b ? `${target.name} (${b.name})` : target.name;
        return;
      }
    }
    specBanner.classList.add("hidden");
  }

  function resetMatchSyncCaches() {
    app.laneCache.clear();
    app.matchStaticByPid.clear();
    app.matchConfig = null;
    app.lastStandingsRows = null;
    app.miniCreepsCache.clear();
    app.lastSentAoiKey = "";
    app.lastAoiSentAt = 0;
  }

  function syncAoiWithServer(now = performance.now(), force = false) {
    if (!app.gameState || app.gameState.status !== "playing" || !app.renderer) return;
    const aoiSet = app.renderer.getAoiSectorIds ? app.renderer.getAoiSectorIds() : app.renderer.visibleSectorIds;
    if (!aoiSet || aoiSet.size === 0) return;
    const pids = Array.from(aoiSet).sort();
    const key = pids.join(",");
    if (key !== app.lastSentAoiKey && (force || now - app.lastAoiSentAt >= 180)) {
      app.lastSentAoiKey = key;
      app.lastAoiSentAt = now;
      send({ type: "set_aoi", pids });
    }
  }

  function _smoothRamp(w, wStart, wFull) {
    if (w <= wStart) return 0;
    if (w >= wFull) return 1;
    const t = (w - wStart) / (wFull - wStart);
    return t * t * (3 - 2 * t);
  }

  function scaleWaveInfo(winfo, difficulty) {
    if (!winfo || !difficulty || difficulty === "classic") return winfo;
    let hpMult = 1;
    let armMult = 1;
    let armAdd = 0;
    let spdMult = 1;
    if (difficulty === "hell") {
      const w = Math.max(1, winfo.wave || 1);
      const m2 = _smoothRamp(w, 50, 74);
      hpMult = 1.0 + 0.15 * _smoothRamp(w, 8, 50) + 0.33 * m2;
      armMult = 1.0 + 0.05 * _smoothRamp(w, 15, 50) + 0.09 * m2;
      armAdd = 2.0 * _smoothRamp(w, 18, 50) + 3.4 * m2;
      spdMult = 1.0 + 0.03 * _smoothRamp(w, 15, 50) + 0.05 * m2;
    } else {
      const dm = app.catalog && app.catalog.difficulties && app.catalog.difficulties[difficulty];
      if (!dm) return winfo;
      hpMult = dm.hp_mult || 1;
      armMult = dm.armor_mult || 1;
      armAdd = dm.armor_add || 0;
      spdMult = dm.speed_mult || 1;
    }
    return {
      ...winfo,
      hp: Math.max(35, Math.round(winfo.hp * hpMult)),
      armor: Math.round(Math.max(0, winfo.armor * armMult + armAdd) * 10) / 10,
      speed: Math.round(winfo.speed * spdMult * 10) / 10,
    };
  }

  function hydrateGameState(state) {
    if (!state) return state;
    state.events = state.events || [];
    state.first_clear_player_id = state.first_clear_player_id || "";
    state.first_clear_player_name = state.first_clear_player_name || "";
    state.winner_id = state.winner_id || null;
    state.win_reason = state.win_reason || "";
    if (state.config) {
      app.matchConfig = state.config;
    } else {
      state.config = app.matchConfig || {};
    }
    if (state.p_static) {
      for (const row of state.p_static) {
        const [
          id,
          slot_idx,
          name,
          color,
          builder_id,
          max_lives,
          sell_refund_pct,
          is_ai,
          ai_difficulty,
          mmr,
          tier_name,
          tier_icon,
          tier_color,
          picked_random,
        ] = row;
        app.matchStaticByPid.set(id, {
          id,
          slot_idx,
          name,
          color,
          builder_id,
          max_lives,
          sell_refund_pct,
          is_ai: !!is_ai,
          ai_difficulty: ai_difficulty || "",
          mmr: mmr || 0,
          tier_name: tier_name || "",
          tier_icon: tier_icon || "",
          tier_color: tier_color || "",
          picked_random: !!picked_random,
        });
      }
      delete state.p_static;
    }
    const diff = (state.config && state.config.difficulty) || "classic";
    if (!state.current_wave_info && state.global_wave > 0) {
      state.current_wave_info = scaleWaveInfo(app.wavesByNum[state.global_wave] || null, diff);
    }
    if (!state.next_wave_info && state.global_wave < state.max_waves) {
      state.next_wave_info = scaleWaveInfo(app.wavesByNum[state.global_wave + 1] || null, diff);
    }

    const grid = (app.catalog && app.catalog.grid) || {};
    const tileSize = grid.tile_size || 36;
    const mapW = (grid.cols || 26) * tileSize;
    const mapH = (grid.rows || 19) * tileSize;
    const poseFn = app.renderer && app.renderer.poseAlongPath ? app.renderer : null;
    const laneByPid = new Map();

    for (const lane of state.lanes || []) {
      if (lane.m) {
        const [pid, alive, lives, gold, lumber, stacked_waves, full_burst, towers_rev] = lane.m;
        const st = app.matchStaticByPid.get(pid) || {};
        lane.player_id = pid;
        lane.slot_idx = st.slot_idx ?? 0;
        lane.name = st.name || pid;
        lane.color = st.color || "#38bdf8";
        lane.builder_id = st.builder_id || "soldier";
        lane.alive = !!alive;
        lane.lives = lives;
        lane.max_lives = st.max_lives || 20;
        lane.gold = gold;
        lane.lumber = lumber;
        lane.sell_refund_pct = st.sell_refund_pct || 80;
        lane.stacked_waves = stacked_waves;
        lane.full_burst = !!full_burst;
        lane.towers_rev = towers_rev;
        delete lane.m;
      }
      if (lane.me_ext) {
        const [atkLv, spdLv, rngLv, healLv, bReady, bNext, focusId] = lane.me_ext;
        lane.lumber_upgrades = { attack: atkLv, speed: spdLv, range: rngLv, heal: healLv };
        lane.bonus_ready = !!bReady;
        lane.bonus_next_wave = bNext;
        lane.focus_creep_id = focusId;
        delete lane.me_ext;
      } else if (!lane.lumber_upgrades) {
        lane.lumber_upgrades = { attack: 0, speed: 0, range: 0, heal: 0 };
      }

      lane._inAoi = !lane.o;
      if (lane.o) delete lane.o;

      const b = lane.builder || app.buildersById[lane.builder_id];
      const bpMap = (b && b._bpMap) || {};
      const theme = (b && b.visual_theme) || "steel";

      if (lane.t_rows) {
        const towers = [];
        const byId = new Map();
        for (const r of lane.t_rows) {
          const [id, bp_id, col, row, damage, attack_speed, range, angle, target_mode, kills, total_damage, sell_value, aura_dmg_bonus, aura_spd_bonus] = r;
          const bp = bpMap[bp_id] || app.sharedById[bp_id] || {};
          const tw = {
            id,
            bp_id,
            name: bp.name || bp_id,
            icon: bp.icon || "🗼",
            style: bp.projectile_style || "bolt",
            theme,
            slot: bp.slot || 1,
            color: bp.color || "#60a5fa",
            col,
            row,
            x: (col + 0.5) * tileSize,
            y: (row + 0.5) * tileSize,
            is_ultimate: !!bp.is_ultimate,
            is_shared: !!bp.is_shared,
            attack_type: bp.attack_type || "normal",
            damage,
            base_damage: bp.damage || damage,
            attack_speed,
            range,
            can_hit_air: bp.can_hit_air !== false,
            angle,
            target_mode,
            kills,
            total_damage,
            sell_value,
            aura_dmg_bonus,
            aura_spd_bonus,
            ability: bp.ability || {},
          };
          towers.push(tw);
          byId.set(id, tw);
        }
        lane.towers = towers;
        app.laneCache.set(lane.player_id, { rev: lane.towers_rev, towers, byId });
        delete lane.t_rows;
      } else if (!lane.towers) {
        const cached = app.laneCache.get(lane.player_id);
        lane.towers = cached ? cached.towers : [];
        if (lane.t_dyn && cached) {
          for (const [tid, ang, kills, tdmg] of lane.t_dyn) {
            const tw = cached.byId.get(tid);
            if (tw) {
              tw.angle = ang;
              tw.kills = kills;
              tw.total_damage = tdmg;
            }
          }
          delete lane.t_dyn;
        }
      }

      if (lane.c_rows) {
        const creeps = [];
        for (const r of lane.c_rows) {
          const [id, w, hp, max_hp, dist, spd, base_armor, eff_armor, flags] = r;
          const wd = w > 0 ? app.wavesByNum[w] : null;
          const pose = poseFn ? poseFn.poseAlongPath(dist) : null;
          creeps.push({
            id,
            w,
            hp,
            max_hp,
            dist,
            spd,
            x: pose ? pose[0] : 0,
            y: pose ? pose[1] : 0,
            base_armor,
            eff_armor,
            name: wd ? wd.name : "황금 고블린 (Bonus)",
            armor_type: wd ? wd.armor_type : "light",
            color: wd ? wd.color : "#facc15",
            icon: wd ? wd.icon : "💰",
            traits: wd ? wd.traits : [],
            slow: (flags & 1) !== 0,
            stun: (flags & 2) !== 0,
            shred: (flags & 4) !== 0,
            burn: (flags & 8) !== 0,
            bonus: (flags & 16) !== 0,
          });
        }
        lane.creeps = creeps;
        delete lane.c_rows;
      } else if (!lane.creeps) {
        lane.creeps = [];
      }

      if (lane.c_mini) {
        app.miniCreepsCache.set(lane.player_id, lane.c_mini);
        delete lane.c_mini;
      }
      if (!lane.alive || (lane._inAoi && lane.creeps.length === 0)) {
        app.miniCreepsCache.set(lane.player_id, []);
      }

      const fxList = lane.fx ? lane.fx.slice() : [];
      if (lane.p_fx) {
        const cached = app.laneCache.get(lane.player_id);
        const byId = cached ? cached.byId : null;
        for (const [tid, cid, x2, y2, crit] of lane.p_fx) {
          const tw = byId ? byId.get(tid) : null;
          fxList.push({
            kind: "proj",
            tid,
            cid,
            x1: tw ? Math.round(tw.x) : x2,
            y1: tw ? Math.round(tw.y) : y2,
            x2,
            y2,
            style: tw ? tw.style : "bolt",
            color: tw ? tw.color : "#60a5fa",
            splash: tw && tw.ability && tw.ability.splash_radius ? Math.round(tw.ability.splash_radius) : 0,
            crit: !!crit,
          });
        }
        delete lane.p_fx;
      }
      lane.fx = fxList;
      laneByPid.set(lane.player_id, lane);
    }

    if (!state.self_meta && app.clientId) {
      const own = laneByPid.get(app.clientId);
      if (own) {
        state.self_meta = {
          id: own.player_id,
          gold: own.gold,
          lumber: own.lumber,
          lives: own.lives,
          alive: own.alive,
          builder_id: own.builder_id,
          stacked_waves: own.stacked_waves,
          bonus_ready: own.bonus_ready,
          bonus_next_wave: own.bonus_next_wave,
          lumber_upgrades: own.lumber_upgrades,
        };
      }
    }

    if (state.s_rows) {
      app.lastStandingsRows = state.s_rows;
      delete state.s_rows;
    }

    if (!state.standings) {
      const rows = app.lastStandingsRows || [];
      const built = [];
      for (const r of rows) {
        const [rank, id, sCreeps, sSpawning, total_kills, total_damage, first_clears, eliminated_wave, finish_time] = r;
        const st = app.matchStaticByPid.get(id) || {};
        const lane = laneByPid.get(id);
        const bid = lane ? lane.builder_id : st.builder_id || "soldier";
        const b = app.buildersById[bid];
        const alive = lane ? lane.alive : true;
        const creepCount = !alive ? 0 : lane && lane._inAoi ? lane.creeps.length : sCreeps;
        const spawningCount = !alive ? 0 : sSpawning;
        let miniCreeps;
        if (!alive || (creepCount === 0 && spawningCount === 0)) {
          miniCreeps = [];
          app.miniCreepsCache.set(id, []);
        } else if (lane && lane._inAoi) {
          const mc = [];
          const step = lane.creeps.length > 24 ? Math.max(1, Math.floor(lane.creeps.length / 24)) : 1;
          for (let i = 0; i < lane.creeps.length; i += step) {
            const c = lane.creeps[i];
            mc.push([
              Math.round((c.x / mapW) * 1000) / 1000,
              Math.round((c.y / mapH) * 1000) / 1000,
              c.traits.includes("boss") || c.traits.includes("final_boss") ? 1 : c.bonus ? 2 : 0,
            ]);
          }
          miniCreeps = mc;
          app.miniCreepsCache.set(id, mc);
        } else {
          miniCreeps = app.miniCreepsCache.get(id) || [];
        }
        if (lane) lane._miniCreeps = miniCreeps;

        built.push({
          rank,
          id,
          name: lane ? lane.name : st.name || id,
          color: lane ? lane.color : st.color || "#38bdf8",
          is_ai: !!st.is_ai,
          ai_difficulty: st.ai_difficulty || "",
          builder_id: bid,
          builder_name: b ? b.name : bid,
          builder_icon: b ? b.icon : "🏰",
          alive,
          lives: lane ? lane.lives : st.max_lives || 20,
          max_lives: lane ? lane.max_lives : st.max_lives || 20,
          gold: lane ? lane.gold : 0,
          lumber: lane ? lane.lumber : 0,
          stacked_waves: lane ? lane.stacked_waves : 0,
          towers_rev: lane ? lane.towers_rev || 0 : 0,
          creep_count: creepCount,
          spawning_count: spawningCount,
          total_kills,
          total_damage,
          first_clears,
          eliminated_wave: eliminated_wave || 0,
          finished_game: finish_time > 0,
          finish_time: finish_time || 0,
          mmr: st.mmr || 0,
          tier_name: st.tier_name || "",
          tier_icon: st.tier_icon || "",
          tier_color: st.tier_color || "",
          mini_towers: lane ? lane.towers.map((t) => [t.col, t.row, t.slot || 1]) : [],
          mini_creeps: miniCreeps,
        });
      }
      state.standings = built;
    } else {
      for (const s of state.standings) {
        const lane = laneByPid.get(s.id);
        if (lane) {
          s.towers_rev = lane.towers_rev || 0;
          if (s.name === undefined) s.name = lane.name;
          if (s.color === undefined) s.color = lane.color;
          if (s.builder_id === undefined) s.builder_id = lane.builder_id;
          if (s.alive === undefined) s.alive = lane.alive;
          if (s.lives === undefined) s.lives = lane.lives;
          if (s.max_lives === undefined) s.max_lives = lane.max_lives;
          if (s.gold === undefined) s.gold = lane.gold;
          if (s.lumber === undefined) s.lumber = lane.lumber;
          if (s.stacked_waves === undefined) s.stacked_waves = lane.stacked_waves;
          const b = app.buildersById[s.builder_id];
          if (s.builder_name === undefined) s.builder_name = b ? b.name : s.builder_id;
          if (s.builder_icon === undefined) s.builder_icon = b ? b.icon : "🏰";
        }
        if (!s.eliminated_wave) s.eliminated_wave = 0;
        if (!s.mini_towers) {
          s.mini_towers = lane ? lane.towers.map((t) => [t.col, t.row, t.slot || 1]) : [];
        }
        if (!s.mini_creeps) {
          s.mini_creeps = [];
        }
      }
    }
    return state;
  }

  function onGameState(state) {
    const firstEnter = !app.gameState;
    if (firstEnter) resetMatchSyncCaches();
    hydrateGameState(state);
    app.gameState = state;
    const lanes = getAllLanes(state);
    const ownLane = getOwnLane(state);

    if (firstEnter) {
      app.seenEventSeq = 0;
      app.overviewActive = false;
      app.lastCameraBannerPid = null;
      document.getElementById("battle-feed").innerHTML = "";
      UI.showScreen("battle");
      setTimeout(() => {
        if (app.renderer) {
          app.renderer.resize();
          app.renderer.focusPlayer(app.clientId, true, 1.0);
          syncAoiWithServer(performance.now(), true);
        }
      }, 20);
    }

    // Build / maintain ALL players together on ONE unified 3D arena (with faction biomes)!
    if (app.renderer && lanes.length) {
      app.renderer.syncArenaSectors(lanes, app.clientId, app.buildersById);
    }

    app.uiState.isOwnLane = !!(ownLane && ownLane.player_id === app.clientId && ownLane.alive);
    if (!app.uiState.isOwnLane) {
      app.uiState.buildBlueprint = null;
    }

    // Ingest new global events
    for (const ev of state.events || []) {
      if (ev.seq <= app.seenEventSeq) continue;
      app.seenEventSeq = ev.seq;
      let cls = "sys-info";
      if (ev.kind === "first_clear") {
        cls = "sys-first";
        SFX.playFirstClear();
      } else if (ev.kind === "boss_wave") {
        cls = "sys-boss";
        SFX.playBoss();
      } else if (ev.kind === "eliminated") {
        cls = "sys-elim";
      } else if (ev.kind === "hidden_roll") {
        cls = "sys-first";
        UI.toast(ev.message);
      } else if (ev.kind === "match_end") {
        cls = "sys-first";
        SFX.playVictory();
      }
      UI.appendFeed(ev.message, cls);
    }

    // Ingest ALL players' visual FX on the unified world simultaneously!
    if (app.renderer && lanes.length) {
      app.renderer.ingestAllFx(lanes, app.clientId, state.speed, state.paused);
    }

    // Update DOM HUD
    UI.renderBattleTopBar(state, app.clientId, app.catalog);
    UI.renderStandings(state, app.clientId, app.renderer, (targetPid) => {
      // Smoothly glide camera on the unified map right over the clicked player's fortress!
      app.overviewActive = false;
      if (app.renderer) app.renderer.focusPlayer(targetPid, false, 1.0);
      syncAoiWithServer(performance.now(), true);
      document.querySelector(".battle-main")?.classList.remove("sidebar-open");
      updateCameraLocationBanner();
    });
    updateCameraLocationBanner();
    refreshCommandDock();

    if (state.status === "finished" && !app.victoryShown) {
      app.victoryShown = true;
      UI.renderVictoryModal(state, app.clientId);
      fetchLeaderboard();
    }
  }

  function refreshCommandDock() {
    if (!app.gameState || !app.catalog) return;
    UI.renderCommandDock(app.gameState, app.clientId, app.catalog, app.uiState, {
      onSelectBlueprint: (bp) => {
        if (app.uiState.buildBlueprint && app.uiState.buildBlueprint.id === bp.id) {
          app.uiState.buildBlueprint = null;
        } else {
          app.uiState.buildBlueprint = bp;
          app.uiState.selectedTowerId = null;
        }
        refreshCommandDock();
      },
      onSell: (tid) => send({ type: "sell_tower", tower_id: tid }),
      onTargetMode: (tid, mode) => send({ type: "set_target_mode", tower_id: tid, mode }),
    });
  }

  function joinRoom(code) {
    if (!code) return;
    send({ type: "join_room", room_id: code.trim().toUpperCase(), name: getNickname() });
  }

  function createRoom(opts = {}) {
    send({
      type: "create_room",
      name: getNickname(),
      title: opts.title || document.getElementById("input-room-title").value.trim(),
      max_waves: opts.max_waves || Number(document.getElementById("select-create-waves").value),
      difficulty: opts.difficulty || document.getElementById("select-create-difficulty").value,
      starting_lives: opts.starting_lives || Number(document.getElementById("select-create-lives").value),
      trigger_delay: opts.trigger_delay || Number(document.getElementById("select-create-delay").value),
      allow_hidden: opts.allow_hidden !== undefined ? opts.allow_hidden : document.getElementById("select-create-hidden").value === "1",
    });
  }

  // =========================================================================
  // 3D Viewport Raycast Pointer, Camera Orbit/Zoom & Keyboard Controls
  // =========================================================================
  function getBoardPos(ev) {
    if (!app.renderer) return null;
    return app.renderer.screenToBoard(ev.clientX, ev.clientY);
  }

  /** Shared mouse-click / touch-tap handler on the unified 3D board. */
  function handleBoardTap(clientX, clientY, opts = {}) {
    if (!app.gameState || !app.renderer) return;
    const viewport = document.getElementById("game-viewport");
    const rect = viewport.getBoundingClientRect();
    if (app.renderer.hitTestMinimap(clientX - rect.left, clientY - rect.top)) return;

    const lanes = getAllLanes();
    const ownLane = getOwnLane();
    const pos = app.renderer.screenToBoard(clientX, clientY);
    if (!pos) return;

    // 1. Build mode on YOUR OWN sector -> place tower (touch: 1st tap previews, 2nd tap on same tile builds)
    if (app.uiState.isOwnLane && app.uiState.buildBlueprint && pos.playerId === app.clientId) {
      if (opts.touch) {
        const pend = app.touchPendingTile;
        if (!pend || pend.col !== pos.col || pend.row !== pos.row) {
          app.touchPendingTile = { col: pos.col, row: pos.row };
          app.uiState.hoverTile = { playerId: pos.playerId, col: pos.col, row: pos.row };
          app.uiState.hoverPx = { x: pos.x, y: pos.y };
          UI.toast("📍 같은 칸을 한 번 더 탭하면 건설합니다");
          return;
        }
        app.touchPendingTile = null;
      }
      send({
        type: "build_tower",
        tower_id: app.uiState.buildBlueprint.id,
        col: pos.col,
        row: pos.row,
      });
      return;
    }

    // 2. Tapped an existing tower on ANY player's sector (inspect rivals or manage own!)
    if (pos.playerId) {
      const targetLane = lanes.find((l) => l.player_id === pos.playerId);
      if (targetLane) {
        const clickedTower = targetLane.towers.find((t) => t.col === pos.col && t.row === pos.row);
        if (clickedTower) {
          app.uiState.selectedTowerId = clickedTower.id;
          app.uiState.selectedTowerPid = targetLane.player_id;
          refreshCommandDock();
          return;
        }
      }
    }

    // 3. Tapped a creep on YOUR OWN sector -> Focus Fire (점사)!
    if (app.uiState.isOwnLane && ownLane) {
      let bestCreep = null;
      let bestDist = opts.touch ? 40 : 32;
      for (const c of ownLane.creeps) {
        if (c._cx === undefined) continue;
        const d = Math.hypot(pos.screenX - c._cx, pos.screenY - c._cy);
        if (d < bestDist) {
          bestDist = d;
          bestCreep = c;
        }
      }
      if (bestCreep) {
        send({ type: "set_focus", creep_id: bestCreep.id });
        UI.toast(`🎯 점사 타깃 지정: ${bestCreep.name}`);
        return;
      }
    }

    app.uiState.selectedTowerId = null;
    app.uiState.selectedTowerPid = null;
    refreshCommandDock();
  }

  function bindEvents() {
    // Home Screen Account, 8P Ranked Queue & Leaderboard Controls
    document.getElementById("btn-open-auth")?.addEventListener("click", () => openAuthModal("login"));
    document.getElementById("btn-logout")?.addEventListener("click", logoutAccount);
    document.getElementById("btn-open-profile")?.addEventListener("click", openProfileModal);
    document.getElementById("btn-open-leaderboard-home")?.addEventListener("click", () => openLeaderboardModal("rank"));
    document.getElementById("btn-open-leaderboard-home-2")?.addEventListener("click", () => openLeaderboardModal("rank"));
    document.getElementById("btn-open-leaderboard-more")?.addEventListener("click", () => openLeaderboardModal(app.homeLbTab));
    document.getElementById("btn-open-leaderboard-lobby")?.addEventListener("click", () => openLeaderboardModal("rank"));
    document.getElementById("btn-victory-leaderboard")?.addEventListener("click", () => openLeaderboardModal("rank"));

    document.querySelectorAll("[data-auth-mode]").forEach((btn) => {
      btn.addEventListener("click", () => openAuthModal(btn.dataset.authMode));
    });
    document.getElementById("auth-form")?.addEventListener("submit", submitAuthForm);

    document.querySelectorAll("[data-home-lb]").forEach((btn) => {
      btn.addEventListener("click", () => {
        app.homeLbTab = btn.dataset.homeLb;
        document.querySelectorAll("[data-home-lb]").forEach((x) => x.classList.toggle("active", x === btn));
        UI.renderHomeMiniLeaderboard(app.leaderboardCache, app.homeLbTab);
      });
    });
    document.querySelectorAll("[data-modal-lb]").forEach((btn) => {
      btn.addEventListener("click", () => {
        app.modalLbTab = btn.dataset.modalLb;
        document.querySelectorAll("[data-modal-lb]").forEach((x) => x.classList.toggle("active", x === btn));
        UI.renderLeaderboardModal(app.leaderboardCache, app.modalLbTab, app.modalLbDiff);
      });
    });
    document.querySelectorAll("[data-lb-diff]").forEach((btn) => {
      btn.addEventListener("click", () => {
        app.modalLbDiff = btn.dataset.lbDiff;
        document.querySelectorAll("[data-lb-diff]").forEach((x) => {
          x.classList.toggle("btn-primary", x === btn);
          x.classList.toggle("btn-secondary", x !== btn);
        });
        fetchLeaderboard(app.modalLbDiff);
      });
    });

    document.getElementById("btn-ranked-queue")?.addEventListener("click", () => {
      send({ type: "join_queue", name: getNickname() });
    });
    document.getElementById("btn-queue-cancel")?.addEventListener("click", () => {
      send({ type: "leave_queue" });
    });
    document.getElementById("btn-queue-start-now")?.addEventListener("click", () => {
      send({ type: "queue_start_now" });
    });

    // Home Screen: LoL Mode Hub Tabs + AI Practice + Normal Room Browser
    const setPlayModeTab = (mode) => {
      app.playModeTab = mode;
      document.querySelectorAll("[data-play-mode]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.playMode === mode);
      });
      ["ranked", "normal", "ai"].forEach((m) => {
        document.getElementById(`play-panel-${m}`)?.classList.toggle("hidden", m !== mode);
      });
    };
    document.querySelectorAll("[data-play-mode]").forEach((btn) => {
      btn.addEventListener("click", () => setPlayModeTab(btn.dataset.playMode));
    });

    document.getElementById("btn-toggle-create-room")?.addEventListener("click", () => {
      document.getElementById("create-room-panel")?.classList.toggle("hidden");
    });

    document.querySelectorAll("[data-ai-size]").forEach((card) => {
      card.addEventListener("click", () => {
        app.aiHomeSize = card.dataset.aiSize;
        document.querySelectorAll("[data-ai-size]").forEach((c) => {
          c.classList.toggle("active", c === card);
        });
      });
    });

    document.getElementById("btn-ai-launch")?.addEventListener("click", () => {
      const size = app.aiHomeSize || "4p";
      const aiDiff = document.getElementById("select-ai-home-diff")?.value || "mixed";
      const ruleDiff = document.getElementById("select-ai-home-rule")?.value || "classic";
      app.pendingQuickMode = size === "solo" ? null : { size, aiDiff };
      const label = size === "8p" ? "8인 AI전" : size === "solo" ? "솔로 75R 연습" : "4인 AI전";
      createRoom({ title: `${getNickname()}의 ${label}`, max_waves: 75, difficulty: ruleDiff, starting_lives: 20, trigger_delay: 5, allow_hidden: true });
    });

    document.getElementById("btn-quick-4p").addEventListener("click", () => {
      app.pendingQuickMode = "4p";
      createRoom({ title: `${getNickname()}의 4인 솔저타워`, max_waves: 75, starting_lives: 20, trigger_delay: 5, allow_hidden: true });
    });
    document.getElementById("btn-quick-8p").addEventListener("click", () => {
      app.pendingQuickMode = "8p";
      createRoom({ title: `${getNickname()}의 8인 배틀로얄`, max_waves: 75, starting_lives: 20, trigger_delay: 5, allow_hidden: true });
    });
    document.getElementById("btn-quick-solo").addEventListener("click", () => {
      app.pendingQuickMode = null;
      createRoom({ title: `${getNickname()}의 솔로 75R 퍼클`, max_waves: 75, starting_lives: 20, trigger_delay: 5, allow_hidden: true });
    });
    document.getElementById("btn-create-room").addEventListener("click", () => createRoom());
    document.getElementById("btn-refresh-rooms").addEventListener("click", () => send({ type: "list_rooms" }));
    document.getElementById("btn-join-code").addEventListener("click", () => {
      joinRoom(document.getElementById("input-room-code").value);
    });
    document.getElementById("input-room-code").addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") joinRoom(ev.target.value);
    });

    // Lobby Screen
    document.getElementById("btn-leave-lobby").addEventListener("click", () => send({ type: "leave_room" }));
    document.getElementById("btn-start-match").addEventListener("click", () => send({ type: "start_game" }));
    document.getElementById("btn-pick-random").addEventListener("click", () => send({ type: "select_builder", builder_id: "random" }));
    document.getElementById("lobby-room-code").addEventListener("click", (e) => {
      navigator.clipboard?.writeText(e.target.textContent).catch(() => {});
      UI.toast(`방 코드 [${e.target.textContent}] 복사됨!`);
    });
    const inviteBtn = document.getElementById("btn-copy-invite");
    if (inviteBtn) {
      inviteBtn.addEventListener("click", () => {
        if (!app.roomId) return;
        const inviteUrl = `${location.origin}/?room=${encodeURIComponent(app.roomId)}`;
        navigator.clipboard?.writeText(inviteUrl).catch(() => {});
        UI.toast(`초대 링크 복사 완료! 친구에게 붙여넣기 하세요: ${inviteUrl}`, "success");
      });
    }
    document.getElementById("btn-add-ai").addEventListener("click", () => {
      const diff = document.getElementById("select-ai-diff").value;
      send({ type: "add_ai", count: 1, difficulty: diff, builder_id: "random" });
    });
    document.getElementById("btn-fill-ai").addEventListener("click", () => {
      const diff = document.getElementById("select-ai-diff").value;
      send({ type: "add_ai", count: 8, difficulty: diff, builder_id: "random" });
    });

    const syncConfig = () => {
      send({
        type: "update_config",
        max_waves: Number(document.getElementById("cfg-waves").value),
        difficulty: document.getElementById("cfg-difficulty").value,
        starting_lives: Number(document.getElementById("cfg-lives").value),
        trigger_delay: Number(document.getElementById("cfg-delay").value),
        allow_hidden: document.getElementById("cfg-hidden").value === "1",
      });
    };
    ["cfg-waves", "cfg-difficulty", "cfg-lives", "cfg-delay", "cfg-hidden"].forEach((id) => {
      document.getElementById(id).addEventListener("change", syncConfig);
    });

    document.getElementById("lobby-chat-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const inp = document.getElementById("lobby-chat-input");
      if (inp.value.trim()) {
        send({ type: "chat", text: inp.value.trim() });
        inp.value = "";
      }
    });

    // Battle Screen Controls
    document.getElementById("battle-chat-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const inp = document.getElementById("battle-chat-input");
      if (inp.value.trim()) {
        send({ type: "chat", text: inp.value.trim() });
        inp.value = "";
      }
      inp.blur();
    });

    document.querySelectorAll(".btn-speed").forEach((btn) => {
      btn.addEventListener("click", () => send({ type: "set_speed", speed: Number(btn.dataset.speed) }));
    });
    document.getElementById("btn-skip-prep").addEventListener("click", () => send({ type: "skip_prep" }));
    const btnOverview = document.getElementById("btn-overview-cam");
    if (btnOverview) {
      btnOverview.addEventListener("click", () => {
        if (!app.renderer) return;
        app.overviewActive = !app.overviewActive;
        if (app.overviewActive) app.renderer.focusOverview(false);
        else app.renderer.focusPlayer(app.clientId, false, 1.0);
        syncAoiWithServer(performance.now(), true);
        updateCameraLocationBanner();
      });
    }
    document.getElementById("btn-reset-cam").addEventListener("click", () => {
      app.overviewActive = false;
      if (app.renderer) app.renderer.resetCamera(app.clientId);
      syncAoiWithServer(performance.now(), true);
    });
    document.getElementById("btn-pause").addEventListener("click", () => send({ type: "toggle_pause" }));
    const qualSel = document.getElementById("select-quality");
    if (qualSel && app.renderer) {
      qualSel.value = app.renderer.quality || "medium";
      qualSel.addEventListener("change", (e) => {
        if (app.renderer) {
          app.renderer.setQuality(e.target.value);
          UI.toast(`화질 설정: ${e.target.options[e.target.selectedIndex].text}`, "info");
        }
      });
    }
    document.getElementById("btn-mute").addEventListener("click", (e) => {
      const muted = SFX.toggleMute();
      e.target.textContent = muted ? "🔇" : "🔊";
    });
    document.getElementById("btn-leave-battle").addEventListener("click", () => {
      if (confirm("현재 대전에서 나가시겠습니까?")) send({ type: "leave_room" });
    });
    document.getElementById("btn-return-own").addEventListener("click", () => {
      app.overviewActive = false;
      if (app.renderer && app.clientId) app.renderer.focusPlayer(app.clientId, false, 1.0);
      syncAoiWithServer(performance.now(), true);
      updateCameraLocationBanner();
    });

    document.querySelectorAll(".btn-lumber").forEach((btn) => {
      btn.addEventListener("click", () => send({ type: "buy_lumber_upgrade", key: btn.dataset.lumber }));
    });
    document.getElementById("btn-summon-bonus").addEventListener("click", () => send({ type: "summon_bonus" }));

    // Modals
    const openModal = (id) => document.getElementById(id).classList.remove("hidden");
    document.getElementById("btn-open-matrix").addEventListener("click", () => openModal("modal-matrix"));
    document.getElementById("btn-open-matrix-lobby").addEventListener("click", () => openModal("modal-matrix"));
    document.getElementById("btn-open-help").addEventListener("click", () => openModal("modal-help"));
    document.querySelectorAll(".modal-close").forEach((btn) => {
      btn.addEventListener("click", () => btn.closest(".modal").classList.add("hidden"));
    });
    document.querySelectorAll(".modal").forEach((m) => {
      m.addEventListener("click", (e) => {
        if (e.target === m) m.classList.add("hidden");
      });
    });

    document.getElementById("btn-rematch").addEventListener("click", () => send({ type: "rematch" }));
    document.getElementById("btn-victory-home").addEventListener("click", () => send({ type: "leave_room" }));

    // 3D Viewport mouse, wheel zoom, unified map pan & orbit interactions
    const viewport = document.getElementById("game-viewport");
    viewport.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      app.overviewActive = false;
      if (app.renderer) app.renderer.zoomBy(ev.deltaY);
    }, { passive: false });

    viewport.addEventListener("mousedown", (ev) => {
      const rect = viewport.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;

      // 1. Click/drag inside Unified World Minimap -> jump camera immediately!
      if (ev.button === 0 && app.renderer) {
        const mmHit = app.renderer.hitTestMinimap(sx, sy);
        if (mmHit) {
          app.minimapDrag = true;
          app.overviewActive = false;
          app.renderer.panToWorldPoint(mmHit.wx, mmHit.wz, true);
          updateCameraLocationBanner();
          return;
        }
      }

      // 2. Right-drag or Alt+Left-drag -> 3D Orbit (rotate yaw/pitch)
      if (ev.button === 2 || (ev.button === 0 && ev.altKey)) {
        app.orbitDrag.active = true;
        app.orbitDrag.moved = false;
        app.orbitDrag.lastX = ev.clientX;
        app.orbitDrag.lastY = ev.clientY;
        return;
      }

      // 3. Middle-drag or Left-drag -> Smooth RTS Pan across the unified multi-player map!
      if (ev.button === 1 || ev.button === 0) {
        if (ev.button === 1) ev.preventDefault();
        app.panDrag.active = true;
        app.panDrag.moved = false;
        app.panDrag.startX = ev.clientX;
        app.panDrag.startY = ev.clientY;
        app.panDrag.lastX = ev.clientX;
        app.panDrag.lastY = ev.clientY;
      }
    });

    window.addEventListener("mouseup", () => {
      app.orbitDrag.active = false;
      app.panDrag.active = false;
      app.minimapDrag = false;
    });

    viewport.addEventListener("mousemove", (ev) => {
      if (app.minimapDrag && app.renderer) {
        const rect = viewport.getBoundingClientRect();
        const mmHit = app.renderer.hitTestMinimap(ev.clientX - rect.left, ev.clientY - rect.top);
        if (mmHit) {
          app.renderer.panToWorldPoint(mmHit.wx, mmHit.wz, true);
          updateCameraLocationBanner();
        }
        return;
      }
      if (app.orbitDrag.active) {
        const dx = ev.clientX - app.orbitDrag.lastX;
        const dy = ev.clientY - app.orbitDrag.lastY;
        if (Math.hypot(dx, dy) > 2) app.orbitDrag.moved = true;
        app.orbitDrag.lastX = ev.clientX;
        app.orbitDrag.lastY = ev.clientY;
        if (app.renderer) app.renderer.orbitBy(dx, dy);
        return;
      }
      if (app.panDrag.active) {
        const dx = ev.clientX - app.panDrag.lastX;
        const dy = ev.clientY - app.panDrag.lastY;
        if (!app.panDrag.moved && Math.hypot(ev.clientX - app.panDrag.startX, ev.clientY - app.panDrag.startY) > 6) {
          app.panDrag.moved = true;
          app.overviewActive = false;
        }
        app.panDrag.lastX = ev.clientX;
        app.panDrag.lastY = ev.clientY;
        if (app.panDrag.moved && app.renderer) {
          app.renderer.panByScreen(dx, dy);
          updateCameraLocationBanner();
          return;
        }
      }
      const pos = getBoardPos(ev);
      if (pos) {
        app.uiState.hoverTile = { playerId: pos.playerId, col: pos.col, row: pos.row };
        app.uiState.hoverPx = { x: pos.x, y: pos.y };
        app.uiState.hoverScreen = { x: pos.screenX, y: pos.screenY };
      }
    });

    viewport.addEventListener("mouseleave", () => {
      app.uiState.hoverTile = null;
      app.uiState.hoverPx = null;
      app.uiState.hoverScreen = null;
    });

    viewport.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      if (app.orbitDrag.moved) {
        app.orbitDrag.moved = false;
        return;
      }
      app.uiState.buildBlueprint = null;
      app.uiState.selectedTowerId = null;
      app.uiState.selectedTowerPid = null;
      refreshCommandDock();
    });

    viewport.addEventListener("click", (ev) => {
      if (app.panDrag.moved) {
        app.panDrag.moved = false;
        return; // Left-drag panned the unified map; don't accidentally click/build!
      }
      if (ev.altKey || !app.gameState) return;
      handleBoardTap(ev.clientX, ev.clientY, { touch: false });
    });

    // ---------------------------------------------------------------------
    // Mobile Touch Controls: 1-finger drag = pan, pinch = zoom, tap = select/build
    // (build needs a 2nd tap on the same tile to confirm), long-press = cancel
    // ---------------------------------------------------------------------
    const touch = { mode: null, startX: 0, startY: 0, lastX: 0, lastY: 0, moved: false, startTime: 0, pinchDist: 0, midX: 0, midY: 0, longTimer: null };
    const tDist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    viewport.addEventListener("touchstart", (ev) => {
      if (!app.renderer) return;
      ev.preventDefault();
      clearTimeout(touch.longTimer);
      if (ev.touches.length === 1) {
        const t0 = ev.touches[0];
        const rect = viewport.getBoundingClientRect();
        const mm = app.renderer.hitTestMinimap(t0.clientX - rect.left, t0.clientY - rect.top);
        touch.mode = mm ? "minimap" : "pan";
        if (mm) {
          app.overviewActive = false;
          app.renderer.panToWorldPoint(mm.wx, mm.wz, true);
          updateCameraLocationBanner();
        }
        touch.startX = touch.lastX = t0.clientX;
        touch.startY = touch.lastY = t0.clientY;
        touch.moved = false;
        touch.startTime = performance.now();
        touch.longTimer = null;
      } else if (ev.touches.length >= 2) {
        const a = ev.touches[0];
        const b = ev.touches[1];
        touch.mode = "pinch";
        touch.moved = true;
        touch.pinchDist = tDist(a, b);
        touch.midX = (a.clientX + b.clientX) / 2;
        touch.midY = (a.clientY + b.clientY) / 2;
      }
    }, { passive: false });

    viewport.addEventListener("touchmove", (ev) => {
      if (!app.renderer) return;
      ev.preventDefault();
      if (touch.mode === "minimap" && ev.touches.length === 1) {
        const rect = viewport.getBoundingClientRect();
        const mm = app.renderer.hitTestMinimap(ev.touches[0].clientX - rect.left, ev.touches[0].clientY - rect.top);
        if (mm) {
          app.renderer.panToWorldPoint(mm.wx, mm.wz, true);
          updateCameraLocationBanner();
        }
      } else if (touch.mode === "pan" && ev.touches.length === 1) {
        const t0 = ev.touches[0];
        if (!touch.moved && Math.hypot(t0.clientX - touch.startX, t0.clientY - touch.startY) > 9) {
          touch.moved = true;
          clearTimeout(touch.longTimer);
          app.overviewActive = false;
        }
        if (touch.moved) {
          app.renderer.panByScreen(t0.clientX - touch.lastX, t0.clientY - touch.lastY);
          updateCameraLocationBanner();
        }
        touch.lastX = t0.clientX;
        touch.lastY = t0.clientY;
      } else if (touch.mode === "pinch" && ev.touches.length >= 2) {
        const a = ev.touches[0];
        const b = ev.touches[1];
        const d = tDist(a, b);
        if (touch.pinchDist > 0 && d > 0) app.renderer.zoomByFactor(touch.pinchDist / d);
        touch.pinchDist = d;
        const mx = (a.clientX + b.clientX) / 2;
        const my = (a.clientY + b.clientY) / 2;
        app.renderer.panByScreen(mx - touch.midX, my - touch.midY);
        touch.midX = mx;
        touch.midY = my;
        app.overviewActive = false;
        updateCameraLocationBanner();
      }
    }, { passive: false });

    viewport.addEventListener("touchend", (ev) => {
      ev.preventDefault();
      clearTimeout(touch.longTimer);
      if (touch.mode === "pan" && !touch.moved && ev.touches.length === 0) {
        const held = performance.now() - touch.startTime;
        if (held < 550) {
          handleBoardTap(touch.startX, touch.startY, { touch: true });
        } else {
          // Long-press = right-click: cancel build mode / deselect tower
          app.uiState.buildBlueprint = null;
          app.uiState.selectedTowerId = null;
          app.uiState.selectedTowerPid = null;
          app.uiState.hoverTile = null;
          app.touchPendingTile = null;
          refreshCommandDock();
          if (navigator.vibrate) navigator.vibrate(15);
          UI.toast("선택 · 건설 모드 취소");
        }
      }
      if (ev.touches.length === 0) {
        touch.mode = null;
      } else if (ev.touches.length === 1) {
        // Lifted one finger of a pinch: keep panning with the remaining finger (never fire a tap)
        const t0 = ev.touches[0];
        touch.mode = "pan";
        touch.moved = true;
        touch.lastX = t0.clientX;
        touch.lastY = t0.clientY;
      }
    }, { passive: false });
    viewport.addEventListener("touchcancel", () => {
      clearTimeout(touch.longTimer);
      touch.mode = null;
    });

    // Mobile standings / chat drawer
    const battleMain = document.querySelector(".battle-main");
    document.getElementById("btn-toggle-standings")?.addEventListener("click", () => {
      battleMain.classList.toggle("sidebar-open");
    });
    document.getElementById("sidebar-backdrop")?.addEventListener("click", () => {
      battleMain.classList.remove("sidebar-open");
    });

    // Keyboard shortcuts (including smooth WASD / Arrow-key RTS panning across the unified world!)
    window.addEventListener("keydown", (ev) => {
      if (ev.key === "Shift") app.shiftHeld = true;

      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        if (ev.key === "Escape") document.activeElement.blur();
        return;
      }

      if (ev.key === "Tab") {
        ev.preventDefault();
        document.getElementById("modal-matrix").classList.toggle("hidden");
        return;
      }

      if (!app.gameState) return;
      const ownLane = getOwnLane();
      const lower = ev.key.toLowerCase();

      // Smooth WASD / Arrow camera pan keys
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(lower)) {
        if (lower.startsWith("arrow")) ev.preventDefault();
        app.keysHeld.add(lower);
        app.overviewActive = false;
        return;
      }

      if (ev.key === "Escape") {
        app.uiState.buildBlueprint = null;
        app.uiState.selectedTowerId = null;
        app.uiState.selectedTowerPid = null;
        document.querySelectorAll(".modal").forEach((m) => m.classList.add("hidden"));
        refreshCommandDock();
        return;
      }

      if (ev.key === " ") {
        ev.preventDefault();
        app.overviewActive = false;
        if (app.renderer && app.clientId) app.renderer.focusPlayer(app.clientId, false, 1.0);
        updateCameraLocationBanner();
        return;
      }

      if (lower === "g") {
        if (app.renderer) {
          app.overviewActive = !app.overviewActive;
          if (app.overviewActive) app.renderer.focusOverview(false);
          else app.renderer.focusPlayer(app.clientId, false, 1.0);
          updateCameraLocationBanner();
        }
        return;
      }

      if (ev.key === "Enter") {
        document.getElementById("battle-chat-input").focus();
        return;
      }

      if (lower === "r") {
        app.overviewActive = false;
        if (app.renderer) app.renderer.resetCamera(app.clientId);
        return;
      }

      if (!app.uiState.isOwnLane || !ownLane) return;

      // 1..6 faction build hotkeys + 7..8 shared utility unit hotkeys
      if (ev.key >= "1" && ev.key <= "8") {
        const slot = Number(ev.key);
        const builder = ownLane.builder || app.buildersById[ownLane.builder_id];
        const bp =
          slot <= 6
            ? builder && builder.towers.find((t) => t.slot === slot)
            : (app.catalog?.shared_towers || []).find((t) => t.slot === slot);
        if (bp) {
          app.uiState.buildBlueprint = app.uiState.buildBlueprint?.id === bp.id ? null : bp;
          app.uiState.selectedTowerId = null;
          app.uiState.selectedTowerPid = null;
          refreshCommandDock();
        }
        return;
      }

      const ownTowerSelected = app.uiState.selectedTowerId && (!app.uiState.selectedTowerPid || app.uiState.selectedTowerPid === app.clientId);
      if ((lower === "x" || ev.key === "Delete" || ev.key === "Backspace") && ownTowerSelected) {
        send({ type: "sell_tower", tower_id: app.uiState.selectedTowerId });
      } else if (lower === "b") {
        send({ type: "summon_bonus" });
      }
    });

    window.addEventListener("keyup", (ev) => {
      if (ev.key === "Shift") app.shiftHeld = false;
      app.keysHeld.delete(ev.key.toLowerCase());
    });

    window.addEventListener("blur", () => {
      app.keysHeld.clear();
      app.panDrag.active = false;
      app.orbitDrag.active = false;
      app.minimapDrag = false;
    });
  }

  function renderLoop(now) {
    const dt = Math.min(0.08, (now - app.lastFrameTime) / 1000);
    app.lastFrameTime = now;
    if (app.gameState && app.renderer) {
      // Smooth continuous WASD / Arrow-key panning across the unified arena
      if (app.keysHeld.size > 0) {
        const ax = (app.keysHeld.has("d") || app.keysHeld.has("arrowright") ? 1 : 0) -
                   (app.keysHeld.has("a") || app.keysHeld.has("arrowleft") ? 1 : 0);
        const az = (app.keysHeld.has("s") || app.keysHeld.has("arrowdown") ? 1 : 0) -
                   (app.keysHeld.has("w") || app.keysHeld.has("arrowup") ? 1 : 0);
        if (ax || az) {
          app.renderer.panByKeys(ax, az, dt);
          updateCameraLocationBanner();
        }
      }
      const lanes = getAllLanes();
      const ownLane = getOwnLane();
      app.renderer.render(lanes, app.uiState, dt, {
        ownLane,
        standings: app.gameState.standings || [],
        myPid: app.clientId,
        buildersById: app.buildersById,
      });
      syncAoiWithServer(now, false);
    }
    requestAnimationFrame(renderLoop);
  }

  window.addEventListener("DOMContentLoaded", () => {
    app.renderer = new window.BattlefieldRenderer3D(
      document.getElementById("game-viewport"),
      document.getElementById("hud-overlay")
    );
    const isTouch =
      (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) || "ontouchstart" in window || navigator.maxTouchPoints > 0;
    app.isTouch = !!isTouch;
    app.renderer.isTouchUI = app.isTouch;
    document.body.classList.toggle("touch-ui", app.isTouch);
    bindEvents();
    restoreSessionOnBoot();
    fetchLeaderboard();
    connectWS();
    requestAnimationFrame(renderLoop);
  });
})();
