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
    roomId: null,
    role: "player",
    lobbyState: null,
    gameState: null,
    victoryShown: false,
    pendingQuickMode: null,

    uiState: {
      buildBlueprint: null,
      selectedTowerId: null,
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

    renderer: null,
    lastFrameTime: performance.now(),
    seenEventSeq: 0,
  };

  function connectWS() {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${location.host}/ws`;
    const ws = new WebSocket(url);
    app.ws = ws;

    ws.onopen = () => {
      const savedName = localStorage.getItem("std_nickname");
      const nameInput = document.getElementById("input-nickname");
      if (savedName && !nameInput.value) nameInput.value = savedName;
      if (nameInput.value.trim()) {
        send({ type: "set_name", name: nameInput.value.trim() });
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
    const inp = document.getElementById("input-nickname");
    const val = (inp.value || "").trim() || `지휘관_${(app.clientId || "00").slice(-3)}`;
    localStorage.setItem("std_nickname", val);
    return val;
  }

  function handleMessage(msg) {
    switch (msg.type) {
      case "welcome":
        app.clientId = msg.client_id;
        app.catalog = msg.catalog;
        app.renderer.initMap(msg.catalog.grid);
        UI.renderMatrixModal(msg.catalog);
        UI.renderRoomList(msg.rooms, joinRoom);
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
        break;

      case "joined_room":
        app.roomId = msg.room_id;
        app.role = msg.role;
        app.victoryShown = false;
        if (app.pendingQuickMode) {
          const mode = app.pendingQuickMode;
          app.pendingQuickMode = null;
          if (mode === "4p") {
            send({ type: "add_ai", count: 1, difficulty: "easy", builder_id: "random" });
            send({ type: "add_ai", count: 1, difficulty: "normal", builder_id: "random" });
            send({ type: "add_ai", count: 1, difficulty: "hard", builder_id: "random" });
          } else if (mode === "8p") {
            send({ type: "add_ai", count: 2, difficulty: "easy", builder_id: "random" });
            send({ type: "add_ai", count: 2, difficulty: "normal", builder_id: "random" });
            send({ type: "add_ai", count: 2, difficulty: "hard", builder_id: "random" });
            send({ type: "add_ai", count: 1, difficulty: "pro", builder_id: "random" });
          }
        }
        break;

      case "left_room":
        app.roomId = null;
        app.lobbyState = null;
        app.gameState = null;
        app.uiState.buildBlueprint = null;
        app.uiState.selectedTowerId = null;
        app.renderer.clearFx();
        document.getElementById("modal-victory").classList.add("hidden");
        UI.showScreen("home");
        UI.renderRoomList(msg.rooms, joinRoom);
        break;

      case "lobby_state":
        app.lobbyState = msg;
        app.gameState = null;
        app.victoryShown = false;
        app.uiState.buildBlueprint = null;
        app.uiState.selectedTowerId = null;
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
        } else if (msg.action === "upgrade_tower") {
          SFX.playUpgrade();
        } else if (msg.action === "sell_tower") {
          SFX.playSell();
          app.uiState.selectedTowerId = null;
        }
        break;

      case "toast":
      case "error":
        UI.toast(msg.message, msg.level || "error");
        break;
    }
  }

  function onGameState(state) {
    const firstEnter = !app.gameState;
    app.gameState = state;
    if (firstEnter) {
      app.seenEventSeq = 0;
      document.getElementById("battle-feed").innerHTML = "";
      UI.showScreen("battle");
      setTimeout(() => app.renderer && app.renderer.resize(), 20);
    }

    const lane = state.view_lane;
    app.uiState.isOwnLane = !!(lane && lane.player_id === app.clientId && lane.alive);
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

    // Ingest lane visual FX
    if (lane) {
      app.renderer.ingestFx(lane.fx, state.speed, state.paused);
    }

    // Update DOM HUD
    UI.renderBattleTopBar(state, app.clientId, app.catalog);
    UI.renderStandings(state, app.clientId, app.renderer, (targetPid) => {
      app.renderer.clearFx();
      app.uiState.selectedTowerId = null;
      send({ type: "set_view_lane", player_id: targetPid });
    });
    refreshCommandDock();

    if (state.status === "finished" && !app.victoryShown) {
      app.victoryShown = true;
      UI.renderVictoryModal(state, app.clientId);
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
      onUpgrade: (tid) => send({ type: "upgrade_tower", tower_id: tid }),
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

  function bindEvents() {
    // Home Screen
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
    document.getElementById("btn-reset-cam").addEventListener("click", () => app.renderer && app.renderer.resetCamera());
    document.getElementById("btn-pause").addEventListener("click", () => send({ type: "toggle_pause" }));
    document.getElementById("btn-mute").addEventListener("click", (e) => {
      const muted = SFX.toggleMute();
      e.target.textContent = muted ? "🔇" : "🔊";
    });
    document.getElementById("btn-leave-battle").addEventListener("click", () => {
      if (confirm("현재 대전에서 나가시겠습니까?")) send({ type: "leave_room" });
    });
    document.getElementById("btn-return-own").addEventListener("click", () => {
      if (app.clientId) send({ type: "set_view_lane", player_id: app.clientId });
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

    // 3D Viewport mouse, wheel zoom & orbit interactions
    const viewport = document.getElementById("game-viewport");
    viewport.addEventListener("wheel", (ev) => {
      ev.preventDefault();
      if (app.renderer) app.renderer.zoomBy(ev.deltaY);
    }, { passive: false });

    viewport.addEventListener("mousedown", (ev) => {
      if (ev.button === 1 || ev.button === 2 || (ev.button === 0 && ev.altKey)) {
        app.orbitDrag.active = true;
        app.orbitDrag.moved = false;
        app.orbitDrag.lastX = ev.clientX;
        app.orbitDrag.lastY = ev.clientY;
      }
    });

    window.addEventListener("mouseup", () => {
      app.orbitDrag.active = false;
    });

    viewport.addEventListener("mousemove", (ev) => {
      if (app.orbitDrag.active) {
        const dx = ev.clientX - app.orbitDrag.lastX;
        const dy = ev.clientY - app.orbitDrag.lastY;
        if (Math.hypot(dx, dy) > 2) app.orbitDrag.moved = true;
        app.orbitDrag.lastX = ev.clientX;
        app.orbitDrag.lastY = ev.clientY;
        if (app.renderer) app.renderer.orbitBy(dx, dy);
        return;
      }
      const pos = getBoardPos(ev);
      if (pos) {
        app.uiState.hoverTile = { col: pos.col, row: pos.row };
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
        return; // Right-drag rotated 3D camera; don't clear selection!
      }
      app.uiState.buildBlueprint = null;
      app.uiState.selectedTowerId = null;
      refreshCommandDock();
    });

    viewport.addEventListener("click", (ev) => {
      if (ev.altKey || !app.gameState || !app.gameState.view_lane) return;
      const lane = app.gameState.view_lane;
      const pos = getBoardPos(ev);
      if (!pos) return;

      // 1. If in build mode on own lane -> place tower!
      if (app.uiState.isOwnLane && app.uiState.buildBlueprint) {
        send({
          type: "build_tower",
          tower_id: app.uiState.buildBlueprint.id,
          col: pos.col,
          row: pos.row,
        });
        return;
      }

      // 2. Check if clicked an existing tower
      const clickedTower = lane.towers.find((t) => t.col === pos.col && t.row === pos.row);
      if (clickedTower) {
        app.uiState.selectedTowerId = clickedTower.id;
        refreshCommandDock();
        return;
      }

      // 3. Check if clicked a 3D creep on own lane (projected screen distance!) -> set Focus Fire (점사)!
      if (app.uiState.isOwnLane) {
        let bestCreep = null;
        let bestDist = 32;
        for (const c of lane.creeps) {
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
      refreshCommandDock();
    });

    // Keyboard shortcuts
    window.addEventListener("keydown", (ev) => {
      if (ev.key === "Shift") app.shiftHeld = true;

      // Ignore hotkeys when typing in an input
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
      const lane = app.gameState.view_lane;

      if (ev.key === "Escape") {
        app.uiState.buildBlueprint = null;
        app.uiState.selectedTowerId = null;
        document.querySelectorAll(".modal").forEach((m) => m.classList.add("hidden"));
        refreshCommandDock();
        return;
      }

      if (ev.key === " ") {
        ev.preventDefault();
        if (app.clientId && lane && lane.player_id !== app.clientId) {
          send({ type: "set_view_lane", player_id: app.clientId });
        }
        return;
      }

      if (ev.key === "Enter") {
        document.getElementById("battle-chat-input").focus();
        return;
      }

      if (ev.key.toLowerCase() === "r") {
        if (app.renderer) app.renderer.resetCamera();
        return;
      }

      if (!app.uiState.isOwnLane || !lane) return;

      // 1..6 build hotkeys
      if (ev.key >= "1" && ev.key <= "6") {
        const slot = Number(ev.key);
        const bp = lane.builder.towers.find((t) => t.slot === slot);
        if (bp) {
          app.uiState.buildBlueprint = app.uiState.buildBlueprint?.id === bp.id ? null : bp;
          app.uiState.selectedTowerId = null;
          refreshCommandDock();
        }
        return;
      }

      const lower = ev.key.toLowerCase();
      if (lower === "u" && app.uiState.selectedTowerId) {
        send({ type: "upgrade_tower", tower_id: app.uiState.selectedTowerId });
      } else if (lower === "s" && app.uiState.selectedTowerId) {
        send({ type: "sell_tower", tower_id: app.uiState.selectedTowerId });
      } else if (lower === "b") {
        send({ type: "summon_bonus" });
      }
    });

    window.addEventListener("keyup", (ev) => {
      if (ev.key === "Shift") app.shiftHeld = false;
    });
  }

  function renderLoop(now) {
    const dt = Math.min(0.08, (now - app.lastFrameTime) / 1000);
    app.lastFrameTime = now;
    if (app.gameState && app.renderer) {
      app.renderer.render(app.gameState.view_lane, app.uiState, dt);
    }
    requestAnimationFrame(renderLoop);
  }

  window.addEventListener("DOMContentLoaded", () => {
    app.renderer = new window.BattlefieldRenderer3D(
      document.getElementById("game-viewport"),
      document.getElementById("hud-overlay")
    );
    bindEvents();
    connectWS();
    requestAnimationFrame(renderLoop);
  });
})();
