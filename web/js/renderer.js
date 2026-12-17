/**
 * HD 60 FPS Warcraft III Fantasy Canvas Renderer for Soldier Tower.
 *
 * Features:
 * - Offscreen pre-baked Warcraft III citadel/ashenvale terrain with 3D cliff shadows & cobblestones
 * - High-DPI (devicePixelRatio) crisp vector rendering
 * - 10 custom animated architectural tower turrets with recoil kickback, muzzle flashes & mastery orbs
 * - Directional Warcraft III creep silhouettes (flapping Air, riveted Fortified, horned Bosses, Golden Goblin)
 * - Full debuff VFX (ice crystals, rotating stun stars, armor-shred break ring, arcane immunity dome, fire/poison)
 * - Rich particle system (sparks, smoke, shockwaves, chain lightning, golden kill coins) + Creep Hover Tooltip
 */
(function () {
  const ATTACK_COLORS = {
    normal: "#e2e8f0",
    piercing: "#38bdf8",
    siege: "#f97316",
    magic: "#c084fc",
    chaos: "#facc15",
  };

  const ARMOR_KO = {
    unarmored: "무장",
    light: "경장",
    medium: "중장",
    heavy: "헤비",
    fortified: "견고",
    hero: "영웅",
  };

  const TRAIT_KO = {
    air: "공중",
    magic_immune: "마법면역",
    boss: "보스",
    final_boss: "최종보스",
    fast: "신속",
    swarm: "물량",
    regen: "재생",
    evasion: "회피",
  };

  // Deterministic PRNG for steady procedural terrain detail
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class BattlefieldRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.cols = 24;
      this.rows = 18;
      this.tileSize = 40;
      this.mapW = 960;
      this.mapH = 720;
      this.dpr = Math.min(2, window.devicePixelRatio || 1);

      this.waypointsPx = [];
      this.waypointsTiles = [];
      this.pathTileSet = new Set();
      this.pathOrderedSteps = [];
      this.crossroadSet = new Set();
      this.enclosedPocketSet = new Set();
      this.segLens = [];
      this.segAngles = [];

      // Offscreen pre-baked static terrain canvas
      this.terrainCanvas = null;

      // Ambient drifting fireflies
      this.ambientMotes = [];
      for (let i = 0; i < 28; i++) {
        this.ambientMotes.push({
          x: Math.random() * 1040,
          y: Math.random() * 720,
          vx: (Math.random() - 0.5) * 10,
          vy: -4 - Math.random() * 8,
          phase: Math.random() * Math.PI * 2,
          size: 1.1 + Math.random() * 1.4,
        });
      }

      // Transient animated visual VFX
      this.projectiles = [];
      this.explosions = [];
      this.chains = [];
      this.particles = [];
      this.floats = [];
      this.recoilMap = new Map(); // tower_id -> { t, dur, color }
      this.leakFlash = 0;

      this.lastSnapTime = performance.now();
      this.simSpeed = 1.0;
      this.paused = false;
    }

    initMap(gridMeta) {
      this.cols = gridMeta.cols;
      this.rows = gridMeta.rows;
      this.tileSize = gridMeta.tile_size;
      this.mapW = this.cols * this.tileSize;
      this.mapH = this.rows * this.tileSize;
      this.waypointsPx = gridMeta.waypoints_px;
      this.waypointsTiles = gridMeta.waypoints_tiles;

      // Setup crisp High-DPI backing store
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.canvas.width = Math.round(this.mapW * this.dpr);
      this.canvas.height = Math.round(this.mapH * this.dpr);
      this.canvas.style.aspectRatio = `${this.mapW} / ${this.mapH}`;

      this.pathTileSet.clear();
      this.pathOrderedSteps = [];
      this.crossroadSet = new Set((gridMeta.crossroads || []).map(([c, r]) => `${c},${r}`));
      const wt = this.waypointsTiles;
      for (let i = 0; i < wt.length - 1; i++) {
        let [c, r] = wt[i];
        const [c2, r2] = wt[i + 1];
        const dc = c === c2 ? 0 : c2 > c ? 1 : -1;
        const dr = r === r2 ? 0 : r2 > r ? 1 : -1;
        let first = true;
        while (true) {
          if (i === 0 || !first) {
            this.pathTileSet.add(`${c},${r}`);
            this.pathOrderedSteps.push([c, r]);
          }
          first = false;
          if (c === c2 && r === r2) break;
          c += dc;
          r += dr;
        }
      }

      // Flood-fill from outer border to detect enclosed Kill-Pocket islands!
      const outer = new Set();
      const queue = [];
      for (let c = 0; c < this.cols; c++) {
        for (const r of [0, this.rows - 1]) {
          const k = `${c},${r}`;
          if (!this.pathTileSet.has(k) && !outer.has(k)) {
            outer.add(k);
            queue.push([c, r]);
          }
        }
      }
      for (let r = 0; r < this.rows; r++) {
        for (const c of [0, this.cols - 1]) {
          const k = `${c},${r}`;
          if (!this.pathTileSet.has(k) && !outer.has(k)) {
            outer.add(k);
            queue.push([c, r]);
          }
        }
      }
      while (queue.length) {
        const [cx, cy] = queue.shift();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || nx >= this.cols || ny < 0 || ny >= this.rows) continue;
          const k = `${nx},${ny}`;
          if (!this.pathTileSet.has(k) && !outer.has(k)) {
            outer.add(k);
            queue.push([nx, ny]);
          }
        }
      }
      this.enclosedPocketSet.clear();
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const k = `${c},${r}`;
          if (!this.pathTileSet.has(k) && !outer.has(k)) {
            this.enclosedPocketSet.add(k);
          }
        }
      }

      this.segLens = [];
      this.segAngles = [];
      for (let i = 0; i < this.waypointsPx.length - 1; i++) {
        const [x1, y1] = this.waypointsPx[i];
        const [x2, y2] = this.waypointsPx[i + 1];
        this.segLens.push(Math.hypot(x2 - x1, y2 - y1));
        this.segAngles.push(Math.atan2(y2 - y1, x2 - x1));
      }

      this._bakeTerrain();
    }

    isBuildable(col, row) {
      return col >= 0 && col < this.cols && row >= 0 && row < this.rows && !this.pathTileSet.has(`${col},${row}`);
    }

    poseAlongPath(dist) {
      if (!this.waypointsPx.length) return [0, 0, 0];
      if (dist <= 0) return [this.waypointsPx[0][0], this.waypointsPx[0][1], this.segAngles[0] || 0];
      let rem = dist;
      for (let i = 0; i < this.segLens.length; i++) {
        const len = this.segLens[i];
        if (rem <= len || i === this.segLens.length - 1) {
          const t = len > 0 ? Math.min(1, Math.max(0, rem / len)) : 1;
          const [x1, y1] = this.waypointsPx[i];
          const [x2, y2] = this.waypointsPx[i + 1];
          return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, this.segAngles[i] || 0];
        }
        rem -= len;
      }
      const last = this.waypointsPx[this.waypointsPx.length - 1];
      return [last[0], last[1], this.segAngles[this.segAngles.length - 1] || 0];
    }

    // =========================================================================
    // Offscreen Pre-Baked Warcraft III Soldier TD Icecrown Glacier Citadel
    // (Faithful to Soldier TD v7.5 Frosted Blue-Slate Terrace + Obsidian Trenches!)
    // =========================================================================
    _bakeTerrain() {
      const cv = document.createElement("canvas");
      cv.width = Math.round(this.mapW * this.dpr);
      cv.height = Math.round(this.mapH * this.dpr);
      const ctx = cv.getContext("2d");
      ctx.scale(this.dpr, this.dpr);

      const ts = this.tileSize;
      const rand = mulberry32(20260755);

      // 1. Icecrown Frosted Citadel backdrop gradient
      const bg = ctx.createLinearGradient(0, 0, this.mapW, this.mapH);
      bg.addColorStop(0, "#122234");
      bg.addColorStop(0.5, "#172d42");
      bg.addColorStop(1, "#112030");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, this.mapW, this.mapH);

      // 2. Buildable Ice-Stone Terraces & Highlighted Enclosed Kill-Pockets!
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const key = `${c},${r}`;
          if (this.pathTileSet.has(key)) continue;
          const x = c * ts;
          const y = r * ts;
          const isPocket = this.enclosedPocketSet.has(key);
          const shade = (c + r) % 2 === 0 ? 0 : 1;

          // Enclosed Kill-Pockets glow with royal Icecrown frost-gold stone!
          if (isPocket) {
            ctx.fillStyle = shade ? "#23425c" : "#274a66";
          } else {
            ctx.fillStyle = shade ? "#172b3e" : "#1a3147";
          }
          ctx.fillRect(x, y, ts, ts);

          // Frosted snow/glacier stone grain patches
          for (let p = 0; p < 2; p++) {
            ctx.fillStyle = isPocket
              ? (rand() > 0.5 ? "rgba(186, 230, 253, 0.08)" : "rgba(250, 204, 21, 0.045)")
              : (rand() > 0.5 ? "rgba(148, 197, 235, 0.055)" : "rgba(7, 14, 26, 0.14)");
            ctx.beginPath();
            ctx.ellipse(
              x + 6 + rand() * (ts - 12),
              y + 6 + rand() * (ts - 12),
              5 + rand() * 8,
              3 + rand() * 6,
              rand() * Math.PI,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }

          // Crisp carved citadel tile seam
          ctx.strokeStyle = isPocket ? "rgba(250, 204, 21, 0.22)" : "rgba(125, 211, 252, 0.10)";
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, ts - 1, ts - 1);

          // Subtle golden tactical corner dots on enclosed Kill-Pocket tiles!
          if (isPocket) {
            ctx.fillStyle = "rgba(250, 204, 21, 0.26)";
            ctx.fillRect(x + 2, y + 2, 3, 3);
            ctx.fillRect(x + ts - 5, y + ts - 5, 3, 3);
          }

          // Subtle glacier crystal glints on outer snow tiles
          if (!isPocket && rand() < 0.14) {
            ctx.fillStyle = "rgba(224, 242, 254, 0.20)";
            ctx.beginPath();
            ctx.arc(x + 6 + rand() * (ts - 12), y + 6 + rand() * (ts - 12), 1.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // 3. Deep Recessed Obsidian Cobblestone Road Trenches + 3D Ice-Cliff Walls!
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const key = `${c},${r}`;
          if (!this.pathTileSet.has(key)) continue;
          const x = c * ts;
          const y = r * ts;
          const isCross = this.crossroadSet.has(key);

          // Dark recessed obsidian-trench floor (high contrast just like w3r_std.jpg!)
          ctx.fillStyle = isCross ? "#1c1f2e" : "#111622";
          ctx.fillRect(x, y, ts, ts);

          // Weathered dark paving stones
          const cell = ts / 3;
          for (let sy = 0; sy < 3; sy++) {
            for (let sx = 0; sx < 3; sx++) {
              const bx = x + sx * cell + 1.4;
              const by = y + sy * cell + 1.4;
              const bw = cell - 2.6;
              const bh = cell - 2.6;
              const lum = 26 + Math.floor(rand() * 14);
              ctx.fillStyle = `rgb(${lum}, ${lum + 5}, ${lum + 15})`;
              ctx.beginPath();
              ctx.roundRect(bx, by, bw, bh, 2.2);
              ctx.fill();
            }
          }

          // Glowing Golden Crossroads Sigil at all 4 Figure-8 intersections!
          if (isCross) {
            const cx = x + ts * 0.5;
            const cy = y + ts * 0.5;
            ctx.strokeStyle = "rgba(250, 204, 21, 0.52)";
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(cx, cy, 13, 0, Math.PI * 2);
            ctx.stroke();
            ctx.strokeStyle = "rgba(250, 204, 21, 0.30)";
            ctx.beginPath();
            ctx.moveTo(cx - 10, cy);
            ctx.lineTo(cx + 10, cy);
            ctx.moveTo(cx, cy - 10);
            ctx.lineTo(cx, cy + 10);
            ctx.stroke();
          }

          // Crisp 3D Frosted Ice-Cliff Curbs & Cast Shadows
          const upWall = !this.pathTileSet.has(`${c},${r - 1}`);
          const downWall = !this.pathTileSet.has(`${c},${r + 1}`);
          const leftWall = !this.pathTileSet.has(`${c - 1},${r}`);
          const rightWall = !this.pathTileSet.has(`${c + 1},${r}`);

          if (upWall) {
            const g = ctx.createLinearGradient(x, y, x, y + 10);
            g.addColorStop(0, "rgba(0, 0, 0, 0.72)");
            g.addColorStop(1, "transparent");
            ctx.fillStyle = g;
            ctx.fillRect(x, y, ts, 10);
            ctx.fillStyle = "#67a4cc";
            ctx.fillRect(x, y, ts, 2.5);
          }
          if (leftWall) {
            const g = ctx.createLinearGradient(x, y, x + 9, y);
            g.addColorStop(0, "rgba(0, 0, 0, 0.58)");
            g.addColorStop(1, "transparent");
            ctx.fillStyle = g;
            ctx.fillRect(x, y, 9, ts);
            ctx.fillStyle = "#538db5";
            ctx.fillRect(x, y, 2.2, ts);
          }
          if (downWall) {
            ctx.fillStyle = "#487aa0";
            ctx.fillRect(x, y + ts - 2.5, ts, 2.5);
          }
          if (rightWall) {
            ctx.fillStyle = "#487aa0";
            ctx.fillRect(x + ts - 2.2, y, 2.2, ts);
          }
        }
      }

      // 4. Golden Turn Chevrons at every waypoint bend
      for (let i = 1; i < this.waypointsPx.length - 1; i++) {
        const [wx, wy] = this.waypointsPx[i];
        const nextAng = this.segAngles[i] || 0;
        ctx.save();
        ctx.translate(wx, wy);
        ctx.rotate(nextAng);
        ctx.strokeStyle = "rgba(250, 204, 21, 0.48)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-6, -6.5);
        ctx.lineTo(5, 0);
        ctx.lineTo(-6, 6.5);
        ctx.stroke();
        ctx.restore();
      }

      this.terrainCanvas = cv;
    }

    // =========================================================================
    // FX Ingestion & Particles
    // =========================================================================
    ingestFx(fxList, speed, paused) {
      this.lastSnapTime = performance.now();
      this.simSpeed = speed || 1.0;
      this.paused = !!paused;
      if (!fxList || !fxList.length) return;

      for (const ev of fxList) {
        if (ev.kind === "proj") {
          const isInstant = ev.style === "beam" || ev.style === "lightning";
          this.projectiles.push({
            x1: ev.x1,
            y1: ev.y1,
            x2: ev.x2,
            y2: ev.y2,
            style: ev.style,
            color: ev.color,
            crit: ev.crit,
            t: 0,
            dur: isInstant ? 0.15 : ev.style === "cannon" ? 0.22 : 0.16,
          });
          // Trigger turret recoil & muzzle flash!
          if (ev.tid) {
            this.recoilMap.set(ev.tid, { t: 0, dur: 0.14, color: ev.color });
          }
          // Impact splash shockwave + sparks
          if (ev.splash > 0) {
            this.explosions.push({
              x: ev.x2,
              y: ev.y2,
              r: ev.splash,
              color: ev.color,
              t: 0,
              dur: 0.32,
            });
            this._spawnBurst(ev.x2, ev.y2, ev.color, 7, 75);
          } else if (ev.crit) {
            this._spawnBurst(ev.x2, ev.y2, "#facc15", 6, 65);
          }
          if (window.SoundEngine) window.SoundEngine.playShot(ev.style);
        } else if (ev.kind === "chain") {
          this.chains.push({
            points: ev.points,
            color: ev.color,
            t: 0,
            dur: 0.24,
          });
        } else if (ev.kind === "upgrade") {
          this.explosions.push({
            x: ev.x,
            y: ev.y,
            r: 44,
            color: "#facc15",
            t: 0,
            dur: 0.42,
          });
          this._spawnBurst(ev.x, ev.y, "#fde047", 12, 80);
        } else if (ev.kind === "gold" || ev.kind === "crit" || ev.kind === "text" || ev.kind === "leak") {
          this.floats.push({
            x: ev.x + (Math.random() - 0.5) * 14,
            y: ev.y,
            text: ev.text,
            color: ev.color,
            big: ev.kind === "crit" || ev.kind === "leak",
            t: 0,
            dur: ev.kind === "crit" ? 0.72 : 0.85,
          });
          if (ev.kind === "gold") {
            this._spawnBurst(ev.x, ev.y, "#facc15", 4, 48);
          } else if (ev.kind === "leak") {
            this.leakFlash = 0.45;
            if (window.SoundEngine) window.SoundEngine.playLeak();
          }
        }
      }

      if (this.projectiles.length > 150) this.projectiles.splice(0, this.projectiles.length - 150);
      if (this.particles.length > 220) this.particles.splice(0, this.particles.length - 220);
      if (this.floats.length > 85) this.floats.splice(0, this.floats.length - 85);
    }

    _spawnBurst(x, y, color, count, speed) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = speed * (0.35 + Math.random() * 0.75);
        this.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          color,
          size: 1.8 + Math.random() * 2.2,
          t: 0,
          dur: 0.25 + Math.random() * 0.25,
        });
      }
    }

    clearFx() {
      this.projectiles.length = 0;
      this.explosions.length = 0;
      this.chains.length = 0;
      this.particles.length = 0;
      this.floats.length = 0;
      this.recoilMap.clear();
      this.leakFlash = 0;
    }

    // =========================================================================
    // Main 60 FPS Render Pipeline
    // =========================================================================
    render(lane, uiState, dtSec) {
      const ctx = this.ctx;
      const now = performance.now();

      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      // 1. Pre-baked terrain
      if (this.terrainCanvas) {
        ctx.drawImage(this.terrainCanvas, 0, 0, this.mapW, this.mapH);
      } else {
        ctx.fillStyle = "#0b1423";
        ctx.fillRect(0, 0, this.mapW, this.mapH);
      }

      // 2. Animated flow chevrons + Spawn Hellgate & Sanctuary Crystal
      this._drawRoadFlowAndPortals(ctx, now);

      if (!lane) {
        ctx.restore();
        return;
      }

      // 3. Build mode subtle grid glow + placement ghost
      if (uiState.isOwnLane && uiState.buildBlueprint) {
        this._drawBuildGridHints(ctx, lane);
        if (uiState.hoverTile) {
          this._drawBuildGhost(ctx, lane, uiState.buildBlueprint, uiState.hoverTile);
        }
      }

      // 4. Passive Aura Ground Rings (drawn cleanly beneath towers)
      for (const t of lane.towers) {
        if (t.ability && t.ability.aura_range) {
          this._drawPassiveAuraRing(ctx, t, now);
        }
      }

      // 5. Selected tower range & aura preview
      const selectedTower = uiState.selectedTowerId
        ? lane.towers.find((t) => t.id === uiState.selectedTowerId)
        : null;
      if (selectedTower) {
        this._drawTowerRange(ctx, selectedTower);
      }

      // 6. Update recoils & Draw all towers
      for (const [tid, rec] of this.recoilMap.entries()) {
        rec.t += dtSec;
        if (rec.t >= rec.dur) this.recoilMap.delete(tid);
      }
      for (const t of lane.towers) {
        this._drawTower(ctx, t, selectedTower && selectedTower.id === t.id, now);
      }

      // 7. Smoothly interpolate & draw creeps (ground first, air & bosses on top)
      const elapsedSinceSnap = this.paused ? 0 : Math.min(0.14, (now - this.lastSnapTime) / 1000) * this.simSpeed;
      const sortedCreeps = [...lane.creeps].sort((a, b) => {
        const za = (a.traits.includes("air") ? 2 : 0) + (a.traits.includes("boss") || a.traits.includes("final_boss") ? 3 : 0);
        const zb = (b.traits.includes("air") ? 2 : 0) + (b.traits.includes("boss") || b.traits.includes("final_boss") ? 3 : 0);
        return za - zb;
      });

      let hoveredCreep = null;
      const hpPx = uiState.hoverPx;
      let bestHoverDist = 24;

      for (const c of sortedCreeps) {
        const interpDist = c.stun ? c.dist : c.dist + c.spd * elapsedSinceSnap;
        const [ix, iy, heading] = this.poseAlongPath(interpDist);
        c._rx = ix;
        c._ry = iy;
        c._ang = heading;
        this._drawCreep(ctx, c, lane.focus_creep_id === c.id, now);

        if (hpPx) {
          const d = Math.hypot(hpPx.x - ix, hpPx.y - iy);
          if (d < bestHoverDist) {
            bestHoverDist = d;
            hoveredCreep = c;
          }
        }
      }

      // 8. Combat VFX (explosions, chains, projectiles, particles, floating text)
      this._updateAndDrawFx(ctx, dtSec);

      // 9. Ambient drifting forest fireflies
      this._drawAmbientMotes(ctx, dtSec, now);

      // 10. Stacked wave / leak screen-edge danger vignette
      if (lane.stacked_waves >= 2 || this.leakFlash > 0) {
        if (this.leakFlash > 0) this.leakFlash = Math.max(0, this.leakFlash - dtSec);
        const pulse = lane.stacked_waves >= 2 ? 0.22 + 0.16 * Math.sin(now * 0.008) : 0;
        const alpha = Math.max(pulse, this.leakFlash * 0.85);
        ctx.strokeStyle = `rgba(239, 68, 68, ${alpha})`;
        ctx.lineWidth = 10;
        ctx.strokeRect(5, 5, this.mapW - 10, this.mapH - 10);
      }

      // 11. Tactical Hover Creep Tooltip (top-right corner of canvas)
      if (hoveredCreep) {
        this._drawCreepTooltip(ctx, hoveredCreep);
      }

      ctx.restore();
    }

    _drawRoadFlowAndPortals(ctx, now) {
      if (this.waypointsPx.length < 2) return;

      // Subtle animated golden light-flow along track
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(this.waypointsPx[0][0], this.waypointsPx[0][1]);
      for (let i = 1; i < this.waypointsPx.length; i++) {
        ctx.lineTo(this.waypointsPx[i][0], this.waypointsPx[i][1]);
      }
      ctx.strokeStyle = "rgba(250, 204, 21, 0.11)";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 15]);
      ctx.lineDashOffset = -(now * 0.028);
      ctx.stroke();
      ctx.restore();

      // Spawn Hellgate Portal (Start)
      const [sx, sy] = this.waypointsPx[0];
      this._drawHellgatePortal(ctx, sx, sy, now);

      // Sanctuary Crystal Core (Exit)
      const [ex, ey] = this.waypointsPx[this.waypointsPx.length - 1];
      this._drawSanctuaryCrystal(ctx, ex, ey, now);
    }

    _drawHellgatePortal(ctx, x, y, now) {
      ctx.save();
      const pulse = 1 + 0.08 * Math.sin(now * 0.006);
      const grad = ctx.createRadialGradient(x, y, 2, x, y, 24 * pulse);
      grad.addColorStop(0, "rgba(254, 202, 202, 0.95)");
      grad.addColorStop(0.35, "rgba(239, 68, 68, 0.78)");
      grad.addColorStop(0.75, "rgba(153, 27, 27, 0.35)");
      grad.addColorStop(1, "transparent");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, 24 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Swirling dark portal arcs
      ctx.strokeStyle = "#fca5a5";
      ctx.lineWidth = 2;
      for (let k = 0; k < 2; k++) {
        const a0 = now * 0.0035 + k * Math.PI;
        ctx.beginPath();
        ctx.arc(x, y, 13 - k * 4, a0, a0 + Math.PI * 1.15);
        ctx.stroke();
      }

      // Twin obsidian gate pillars
      ctx.fillStyle = "#1e293b";
      ctx.strokeStyle = "#f97316";
      ctx.lineWidth = 1.2;
      ctx.fillRect(x - 16, y - 16, 6, 12);
      ctx.strokeRect(x - 16, y - 16, 6, 12);
      ctx.fillRect(x - 16, y + 4, 6, 12);
      ctx.strokeRect(x - 16, y + 4, 6, 12);

      ctx.fillStyle = "#fef2f2";
      ctx.font = "bold 9px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("소환문", x + 2, y + 23);
      ctx.restore();
    }

    _drawSanctuaryCrystal(ctx, x, y, now) {
      ctx.save();
      const pulse = 1 + 0.08 * Math.sin(now * 0.005);
      const grad = ctx.createRadialGradient(x, y, 2, x, y, 24 * pulse);
      grad.addColorStop(0, "rgba(224, 242, 254, 0.95)");
      grad.addColorStop(0.4, "rgba(56, 189, 248, 0.72)");
      grad.addColorStop(0.8, "rgba(29, 78, 216, 0.25)");
      grad.addColorStop(1, "transparent");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, 24 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Rotating arcane rune ring
      ctx.strokeStyle = "rgba(125, 211, 252, 0.85)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(x, y, 15, -now * 0.0025, -now * 0.0025 + Math.PI * 1.5);
      ctx.stroke();

      // Faceted diamond crystal
      ctx.fillStyle = "#7dd3fc";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y - 11);
      ctx.lineTo(x + 8, y);
      ctx.lineTo(x, y + 11);
      ctx.lineTo(x - 8, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#e0f2fe";
      ctx.font = "bold 9px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("방어선", x + 2, y + 23);
      ctx.restore();
    }

    _drawBuildGridHints(ctx, lane) {
      const ts = this.tileSize;
      const occupied = new Set(lane.towers.map((t) => `${t.col},${t.row}`));
      ctx.save();
      ctx.strokeStyle = "rgba(74, 222, 128, 0.16)";
      ctx.lineWidth = 1;
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const k = `${c},${r}`;
          if (this.pathTileSet.has(k) || occupied.has(k)) continue;
          ctx.strokeRect(c * ts + 2, r * ts + 2, ts - 4, ts - 4);
        }
      }
      ctx.restore();
    }

    _drawBuildGhost(ctx, lane, bp, tile) {
      const ts = this.tileSize;
      const x = tile.col * ts;
      const y = tile.row * ts;
      const cx = x + ts * 0.5;
      const cy = y + ts * 0.5;

      const occupied = lane.towers.some((t) => t.col === tile.col && t.row === tile.row);
      const valid = this.isBuildable(tile.col, tile.row) && !occupied && lane.gold >= bp.cost && lane.lumber >= bp.lumber_cost;

      ctx.save();
      // Attack range preview
      ctx.beginPath();
      ctx.arc(cx, cy, bp.range, 0, Math.PI * 2);
      ctx.fillStyle = valid ? "rgba(56, 189, 248, 0.12)" : "rgba(239, 68, 68, 0.14)";
      ctx.fill();
      ctx.strokeStyle = valid ? "rgba(125, 211, 252, 0.8)" : "rgba(248, 113, 113, 0.8)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.stroke();

      if (bp.ability && bp.ability.aura_range) {
        ctx.beginPath();
        ctx.arc(cx, cy, bp.ability.aura_range, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(250, 204, 21, 0.75)";
        ctx.stroke();
      }
      ctx.setLineDash([]);

      ctx.fillStyle = valid ? "rgba(34, 197, 94, 0.32)" : "rgba(239, 68, 68, 0.38)";
      ctx.beginPath();
      ctx.roundRect(x + 2, y + 2, ts - 4, ts - 4, 6);
      ctx.fill();
      ctx.strokeStyle = valid ? "#4ade80" : "#f87171";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Ghost turret preview
      ctx.globalAlpha = 0.82;
      this._drawTurretSprite(ctx, cx, cy, 0, bp.projectile_style || "bolt", bp.color, bp.is_ultimate ? 3 : 1, 0, performance.now(), 0);
      ctx.globalAlpha = 1.0;

      // Live strategic coverage badge: counts exact path steps within this tower's range!
      if (this.isBuildable(tile.col, tile.row) && !occupied) {
        const r2 = bp.range * bp.range;
        let coveredSteps = 0;
        for (const [pc, pr] of this.pathOrderedSteps) {
          const px = pc * ts + ts * 0.5;
          const py = pr * ts + ts * 0.5;
          if ((cx - px) * (cx - px) + (cy - py) * (cy - py) <= r2) {
            coveredSteps++;
          }
        }
        const isPrime = coveredSteps >= 18;
        const isGood = coveredSteps >= 11;
        const badgeLabel = isPrime
          ? `★ 명당 (${coveredSteps}칸)`
          : isGood
          ? `요충지 (${coveredSteps}칸)`
          : `외곽 (${coveredSteps}칸)`;
        const bx = Math.max(48, Math.min(this.mapW - 48, cx));
        const by = cy < 42 ? cy + 32 : cy - 28;
        ctx.fillStyle = "rgba(8, 14, 26, 0.92)";
        ctx.strokeStyle = isPrime ? "#facc15" : isGood ? "#38bdf8" : "#64748b";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(bx - 44, by - 10, 88, 19, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isPrime ? "#fde047" : isGood ? "#7dd3fc" : "#94a3b8";
        ctx.font = "bold 10px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(badgeLabel, bx, by);
      }

      ctx.restore();
    }

    _drawPassiveAuraRing(ctx, t, now) {
      const ab = t.ability;
      const color = ab.aura_armor_shred > 0 ? "239, 68, 68" : ab.aura_dmg_pct > 0 ? "250, 204, 21" : "56, 189, 248";
      ctx.save();
      ctx.strokeStyle = `rgba(${color}, 0.17)`;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([8, 8]);
      ctx.lineDashOffset = -(now * 0.015);
      ctx.beginPath();
      ctx.arc(t.x, t.y, ab.aura_range, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    _drawTowerRange(ctx, t) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.range, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(250, 204, 21, 0.08)";
      ctx.fill();
      ctx.strokeStyle = "rgba(250, 204, 21, 0.82)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.stroke();

      if (t.ability && t.ability.aura_range) {
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.ability.aura_range, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(74, 222, 128, 0.75)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    // =========================================================================
    // Custom Procedural Warcraft III Architectural Towers
    // =========================================================================
    _drawTower(ctx, t, isSelected, now) {
      const ts = this.tileSize;
      const x = t.col * ts;
      const y = t.row * ts;
      const cx = t.x;
      const cy = t.y;
      const atkColor = ATTACK_COLORS[t.attack_type] || "#cbd5e1";
      const rec = this.recoilMap.get(t.id);
      const recoilNorm = rec ? Math.sin((1 - rec.t / rec.dur) * Math.PI) : 0;

      ctx.save();

      // 1. Grounded drop shadow
      ctx.fillStyle = "rgba(0, 0, 0, 0.48)";
      ctx.beginPath();
      ctx.ellipse(cx + 2, cy + 4, 16, 14, 0, 0, Math.PI * 2);
      ctx.fill();

      // 2. Ultimate Apex Radiant Rotating Rune Dais
      if (t.is_ultimate) {
        const pulse = 0.45 + 0.25 * Math.sin(now * 0.006 + t.id);
        ctx.strokeStyle = `rgba(250, 204, 21, ${pulse})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(cx, cy, 19, now * 0.002, now * 0.002 + Math.PI * 1.45);
        ctx.stroke();
      }

      // 3. Tiered Stone Bastion Base
      const pad = 4;
      const bw = ts - pad * 2;
      const baseGrad = ctx.createLinearGradient(x + pad, y + pad, x + pad + bw, y + pad + bw);
      if (t.is_ultimate) {
        baseGrad.addColorStop(0, "#4c2c0a");
        baseGrad.addColorStop(1, "#231204");
      } else if (t.tier >= 3) {
        baseGrad.addColorStop(0, "#334155");
        baseGrad.addColorStop(1, "#172033");
      } else if (t.tier === 2) {
        baseGrad.addColorStop(0, "#2b394f");
        baseGrad.addColorStop(1, "#141d2e");
      } else {
        baseGrad.addColorStop(0, "#243044");
        baseGrad.addColorStop(1, "#111927");
      }

      ctx.fillStyle = baseGrad;
      ctx.strokeStyle = isSelected ? "#facc15" : t.is_ultimate ? "#f59e0b" : t.tier >= 3 ? "#eab308" : "#475569";
      ctx.lineWidth = isSelected ? 2.4 : t.is_ultimate ? 2.0 : 1.4;

      if (t.tier >= 2 || t.is_ultimate) {
        // Octagonal fortified bastion for T2 / T3 / Ultimate
        this._traceOctagon(ctx, cx, cy, 16.5);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.roundRect(x + pad, y + pad, bw, bw, 6);
        ctx.fill();
        ctx.stroke();
      }

      // Corner battlement merlons for T2/T3
      if (t.tier >= 2) {
        ctx.fillStyle = t.is_ultimate ? "#facc15" : t.tier >= 3 ? "#cbd5e1" : "#64748b";
        for (const [ox, oy] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) {
          ctx.fillRect(cx + ox - 2, cy + oy - 2, 4, 4);
        }
      }

      // Inner recessed mounting ring with attack-type elemental rim
      ctx.fillStyle = "#0b1220";
      ctx.beginPath();
      ctx.arc(cx, cy, 11.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = atkColor + "aa";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Buffed by allied Aura subtle emerald shimmer ring
      if (t.aura_dmg_bonus > 0 || t.aura_spd_bonus > 0) {
        ctx.strokeStyle = "rgba(74, 222, 128, 0.7)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(cx, cy, 14.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 4. Custom Rotating Weapon Turret Sprite!
      this._drawTurretSprite(
        ctx,
        cx,
        cy,
        t.angle || 0,
        t.style || "bolt",
        t.color || atkColor,
        t.tier,
        t.mastery,
        now + t.id * 97,
        recoilNorm
      );

      // Muzzle flash glow when firing
      if (recoilNorm > 0.35) {
        const mx = cx + Math.cos(t.angle || 0) * 14;
        const my = cy + Math.sin(t.angle || 0) * 14;
        const mg = ctx.createRadialGradient(mx, my, 1, mx, my, 9);
        mg.addColorStop(0, "#ffffff");
        mg.addColorStop(0.5, (t.color || "#facc15") + "cc");
        mg.addColorStop(1, "transparent");
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(mx, my, 9, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Orbiting Mastery Orbs (+1..+6)
      if (t.mastery > 0) {
        const orbCount = Math.min(6, t.mastery);
        for (let i = 0; i < orbCount; i++) {
          const a = now * 0.0032 + (i * Math.PI * 2) / orbCount;
          const ox = cx + Math.cos(a) * 17.5;
          const oy = cy + Math.sin(a) * 17.5;
          ctx.fillStyle = t.mastery >= 4 ? "#facc15" : "#c084fc";
          ctx.beginPath();
          ctx.arc(ox, oy, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 6. Crisp Tier / Mastery Pill Badge (bottom-right)
      const badge = t.mastery > 0 ? `+${t.mastery}` : ["I", "II", "III"][Math.min(2, t.tier - 1)];
      ctx.fillStyle = t.mastery > 0 ? "#9333ea" : t.is_ultimate ? "#d97706" : t.tier === 3 ? "#ca8a04" : t.tier === 2 ? "#1d4ed8" : "#334155";
      ctx.beginPath();
      ctx.roundRect(x + ts - 18, y + ts - 12, 16, 10, 3);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 8px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(badge, x + ts - 10, y + ts - 6.8);

      ctx.restore();
    }

    _traceOctagon(ctx, cx, cy, r) {
      const k = r * 0.42;
      ctx.beginPath();
      ctx.moveTo(cx - k, cy - r);
      ctx.lineTo(cx + k, cy - r);
      ctx.lineTo(cx + r, cy - k);
      ctx.lineTo(cx + r, cy + k);
      ctx.lineTo(cx + k, cy + r);
      ctx.lineTo(cx - k, cy + r);
      ctx.lineTo(cx - r, cy + k);
      ctx.lineTo(cx - r, cy - k);
      ctx.closePath();
    }

    _drawTurretSprite(ctx, cx, cy, angle, style, color, tier, mastery, now, recoilNorm) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      const kick = -recoilNorm * 3.2;
      ctx.translate(kick, 0);

      if (style === "bullet") {
        // Armored twin-barrel gun / marine turret
        ctx.fillStyle = "#94a3b8";
        ctx.fillRect(2, -4.5, 13, 3);
        ctx.fillRect(2, 1.5, 13, 3);
        ctx.fillStyle = "#334155";
        ctx.fillRect(11, -5, 2.5, 10);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(-1, 0, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(-1, 0, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (style === "cannon") {
        // Heavy siege mortar / tank barrel
        ctx.fillStyle = "#475569";
        ctx.beginPath();
        ctx.roundRect(-5, -5.5, 19, 11, 3);
        ctx.fill();
        ctx.strokeStyle = "#1e293b";
        ctx.lineWidth = 1.2;
        ctx.stroke();
        // Brass cannon bands
        ctx.fillStyle = "#d97706";
        ctx.fillRect(3, -5.8, 2.5, 11.6);
        ctx.fillRect(10.5, -6, 3, 12);
        // Breech cap
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(-3, 0, 6.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (style === "arrow") {
        // Elven / Hunter Ballista Bow
        ctx.strokeStyle = "#b45309";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(1, 0, 10, -1.15, 1.15);
        ctx.stroke();
        // Bowstring
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(5, -9);
        ctx.lineTo(-4, 0);
        ctx.lineTo(5, 9);
        ctx.stroke();
        // Glowing arrow shaft
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.lineTo(13, 0);
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(15, 0);
        ctx.lineTo(10, -3);
        ctx.lineTo(10, 3);
        ctx.closePath();
        ctx.fill();
      } else if (style === "frost") {
        // Faceted glowing Ice Crystal Spire
        ctx.rotate(-angle); // Crystals spin majestically
        const rot = now * 0.0014;
        ctx.rotate(rot);
        ctx.fillStyle = "#38bdf8";
        ctx.strokeStyle = "#e0f2fe";
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 4; i++) {
          ctx.rotate(Math.PI * 0.5);
          ctx.beginPath();
          ctx.moveTo(0, -11);
          ctx.lineTo(4, -3);
          ctx.lineTo(0, 0);
          ctx.lineTo(-4, -3);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (style === "fire") {
        // Blazing Brazier / Phoenix Core
        ctx.rotate(-angle);
        ctx.fillStyle = "#451a03";
        ctx.strokeStyle = "#f97316";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        const flick = Math.sin(now * 0.015) * 2.2;
        const fg = ctx.createRadialGradient(0, -1, 1, 0, 0, 9.5 + flick * 0.5);
        fg.addColorStop(0, "#fef9c3");
        fg.addColorStop(0.5, "#f97316");
        fg.addColorStop(1, "rgba(220, 38, 38, 0)");
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(0, 0, 10 + flick * 0.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (style === "lightning") {
        // Storm Totem Twin Tesla Coils
        ctx.fillStyle = "#1e3a5f";
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#7dd3fc";
        ctx.beginPath();
        ctx.arc(4, -6, 3.2, 0, Math.PI * 2);
        ctx.arc(4, 6, 3.2, 0, Math.PI * 2);
        ctx.fill();
        // Crackling spark between coils
        ctx.strokeStyle = "#e0f2fe";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(4, -6);
        ctx.lineTo(7 + Math.sin(now * 0.04) * 2, 0);
        ctx.lineTo(4, 6);
        ctx.stroke();
      } else if (style === "poison") {
        // Alchemical Venom Cauldron / Spider Fang Nozzle
        ctx.fillStyle = "#14532d";
        ctx.strokeStyle = "#4ade80";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(-1, 0, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#86efac";
        ctx.fillRect(5, -2.5, 8, 5);
        // Bubbling acid core
        const bub = 2.5 + Math.sin(now * 0.01) * 1.2;
        ctx.fillStyle = "#a3e635";
        ctx.beginPath();
        ctx.arc(-1, 0, bub, 0, Math.PI * 2);
        ctx.fill();
      } else if (style === "glaive") {
        // Spinning Night Elf / Demon Hunter Moon-Glaive
        ctx.rotate(now * 0.007);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        for (let i = 0; i < 3; i++) {
          ctx.rotate((Math.PI * 2) / 3);
          ctx.beginPath();
          ctx.arc(4, 0, 7, -0.9, 1.0);
          ctx.stroke();
        }
        ctx.fillStyle = "#f8fafc";
        ctx.beginPath();
        ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (style === "beam") {
        // Focusing Prism Emitter (Ghost / Battlecruiser / Arcane)
        ctx.fillStyle = "#cbd5e1";
        ctx.fillRect(-3, -6.5, 13, 2.5);
        ctx.fillRect(-3, 4, 13, 2.5);
        const pulse = 4.5 + Math.sin(now * 0.01) * 1.1;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(4, 0, pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(4, 0, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Dark Arcane / Melee Knight Crest ("orb" or "bolt")
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(13, 0);
        ctx.lineTo(-4, -7);
        ctx.lineTo(-1, 0);
        ctx.lineTo(-4, 7);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#f8fafc";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.restore();
    }

    // =========================================================================
    // Custom Procedural Warcraft III Creep Units
    // =========================================================================
    _drawCreep(ctx, c, isFocused, now) {
      const x = c._rx !== undefined ? c._rx : c.x;
      const y = c._ry !== undefined ? c._ry : c.y;
      const ang = c._ang || 0;
      const isFinal = c.traits.includes("final_boss");
      const isBoss = c.traits.includes("boss") || isFinal;
      const isAir = c.traits.includes("air");
      const isImmune = c.traits.includes("magic_immune");
      const isSwarm = c.traits.includes("swarm");
      const isFast = c.traits.includes("fast");
      const isFort = c.armor_type === "fortified";

      const radius = isFinal ? 17.5 : isBoss ? 14.5 : c.bonus ? 12.5 : isSwarm ? 8.5 : 10.5;
      const stride = c.stun ? 0 : Math.sin(now * (isFast ? 0.022 : 0.014) + c.id) * 1.8;
      const hoverY = isAir ? -10 + Math.sin(now * 0.009 + c.id) * 2.8 : stride * 0.6;
      const cy = y + hoverY;

      ctx.save();

      // 1. Ground Shadow (displaced cleanly beneath Air units!)
      ctx.fillStyle = isAir ? "rgba(0, 0, 0, 0.36)" : "rgba(0, 0, 0, 0.5)";
      ctx.beginPath();
      ctx.ellipse(x + (isAir ? 4 : 1), y + radius * 0.65 + (isAir ? 5 : 1), radius * 0.9, radius * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();

      // 2. Boss Crimson/Gold Ground Presence Ring
      if (isBoss) {
        const bp = 0.5 + 0.3 * Math.sin(now * 0.007);
        ctx.strokeStyle = isFinal ? `rgba(250, 204, 21, ${bp})` : `rgba(239, 68, 68, ${bp})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(x, y + 6, radius + 6, (radius + 6) * 0.55, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 3. Armor Shred (방깎) Cracked Red Ring Beneath Feet
      if (c.shred) {
        ctx.strokeStyle = "rgba(244, 63, 94, 0.85)";
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(x, cy, radius + 4.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 4. Focus-Fire Tactical Crosshair Reticle
      if (isFocused) {
        const fr = radius + 8 + Math.sin(now * 0.016) * 1.8;
        ctx.strokeStyle = "#ef4444";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, cy, fr, 0, Math.PI * 2);
        ctx.stroke();
        // 4 reticle ticks
        for (let k = 0; k < 4; k++) {
          const a = now * 0.004 + k * (Math.PI * 0.5);
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(a) * (fr - 3), cy + Math.sin(a) * (fr - 3));
          ctx.lineTo(x + Math.cos(a) * (fr + 4), cy + Math.sin(a) * (fr + 4));
          ctx.stroke();
        }
      }

      // 5. Fast wind-streak trails
      if (isFast && !c.stun) {
        ctx.strokeStyle = "rgba(253, 186, 116, 0.45)";
        ctx.lineWidth = 1.4;
        for (const off of [-4, 0, 4]) {
          const bx = x - Math.cos(ang) * (radius + 9) - Math.sin(ang) * off;
          const by = cy - Math.sin(ang) * (radius + 9) + Math.cos(ang) * off;
          ctx.beginPath();
          ctx.moveTo(x - Math.cos(ang) * radius, cy - Math.sin(ang) * radius);
          ctx.lineTo(bx, by);
          ctx.stroke();
        }
      }

      // 6. Directional Multi-Part Unit Silhouette!
      const bodyColor = c.slow ? "#38bdf8" : c.burn ? "#f97316" : c.color;
      ctx.save();
      ctx.translate(x, cy);
      ctx.rotate(ang);

      if (c.bonus) {
        // Golden Treasure Goblin!
        ctx.fillStyle = "#ca8a04";
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(-4, 0, 8.5, 0, Math.PI * 2); // Gold sack on back
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#4ade80";
        ctx.beginPath();
        ctx.arc(5, 0, 5.5, 0, Math.PI * 2); // Goblin head
        ctx.fill();
        // Sparkle gleam
        ctx.fillStyle = "#fef9c3";
        ctx.beginPath();
        ctx.arc(-5, -3, 2.2 + Math.sin(now * 0.02) * 0.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (isAir) {
        // Flapping Winged Air Unit (Gryphon / Wyrm / Dragon!)
        const flap = Math.sin(now * 0.018 + c.id) * 6;
        ctx.fillStyle = bodyColor;
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.3;
        // Left & Right Swept Wings
        ctx.beginPath();
        ctx.moveTo(4, 0);
        ctx.lineTo(-5, -radius - 5 + flap);
        ctx.lineTo(-10, -4);
        ctx.lineTo(-12, 0);
        ctx.lineTo(-10, 4);
        ctx.lineTo(-5, radius + 5 - flap);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Fuselage / Dragon Head
        ctx.fillStyle = "#f8fafc";
        ctx.beginPath();
        ctx.ellipse(3, 0, radius * 0.72, radius * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = bodyColor;
        ctx.beginPath();
        ctx.ellipse(2, 0, radius * 0.55, radius * 0.28, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (isFort) {
        // Heavy Riveted Iron Siege Tank / Armored Golem
        ctx.fillStyle = "#334155";
        ctx.fillRect(-radius, -radius * 0.88, radius * 2, 4); // Treads
        ctx.fillRect(-radius, radius * 0.88 - 4, radius * 2, 4);
        ctx.fillStyle = bodyColor;
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-radius * 0.85, -radius * 0.72, radius * 1.75, radius * 1.44, 3);
        ctx.fill();
        ctx.stroke();
        // Front armored ram + furnace slit
        ctx.fillStyle = "#f97316";
        ctx.fillRect(radius * 0.2, -3, 5, 6);
      } else if (isBoss) {
        // Imposing Horned Warlord / Dread Boss!
        ctx.fillStyle = "#1e1b2e";
        ctx.beginPath();
        ctx.ellipse(-4, 0, radius * 0.9, radius * 1.05, 0, 0, Math.PI * 2); // Broad armored shoulders
        ctx.fill();
        ctx.fillStyle = bodyColor;
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.86, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Spiked Crown Horns
        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.moveTo(2, -radius * 0.6);
        ctx.lineTo(radius + 3, -radius * 0.95);
        ctx.lineTo(6, -2);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(2, radius * 0.6);
        ctx.lineTo(radius + 3, radius * 0.95);
        ctx.lineTo(6, 2);
        ctx.closePath();
        ctx.fill();
        // Glowing eyes
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(6, -3.2, 2, 0, Math.PI * 2);
        ctx.arc(6, 3.2, 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (isSwarm) {
        // Rapid Scuttling Spider / Swarm Critter
        ctx.strokeStyle = bodyColor;
        ctx.lineWidth = 1.4;
        const legWig = Math.sin(now * 0.03 + c.id) * 2.5;
        for (const s of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(3 + legWig, s * (radius + 3));
          ctx.moveTo(-2, 0);
          ctx.lineTo(-5 - legWig, s * (radius + 2));
          ctx.stroke();
        }
        ctx.fillStyle = bodyColor;
        ctx.strokeStyle = "#0f172a";
        ctx.beginPath();
        ctx.ellipse(0, 0, radius, radius * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        // Classic Warcraft Armored Soldier / Beast
        // Weapon / Shield arm
        ctx.fillStyle = "#94a3b8";
        ctx.fillRect(3, 5, 9, 2.5); // Weapon
        ctx.fillStyle = "#475569";
        ctx.beginPath();
        ctx.ellipse(4, -7, 4.5, 2.5, 0.3, 0, Math.PI * 2); // Shield
        ctx.fill();
        // Armored Pauldrons
        ctx.fillStyle = bodyColor;
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(-1, 0, radius * 0.75, radius * 0.95, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Helmet Crest
        ctx.fillStyle = "#f1f5f9";
        ctx.beginPath();
        ctx.arc(2.5, 0, radius * 0.44, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();

      // 7. Magic Immune Hexagonal Arcane Barrier Dome
      if (isImmune) {
        ctx.strokeStyle = "rgba(216, 180, 254, 0.9)";
        ctx.fillStyle = "rgba(168, 85, 247, 0.14)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = now * 0.002 + (i * Math.PI) / 3;
          const hx = x + Math.cos(a) * (radius + 3.5);
          const hy = cy + Math.sin(a) * (radius + 3.5);
          if (i === 0) ctx.moveTo(hx, hy);
          else ctx.lineTo(hx, hy);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // 8. Slow Ice Shards / Stun Orbiting Stars / Regen Emerald Glow
      if (c.slow) {
        ctx.fillStyle = "rgba(186, 230, 253, 0.85)";
        ctx.beginPath();
        ctx.moveTo(x - radius, cy + 2);
        ctx.lineTo(x - radius + 4, cy - 5);
        ctx.lineTo(x - radius + 7, cy + 3);
        ctx.closePath();
        ctx.fill();
      }
      if (c.stun) {
        ctx.fillStyle = "#fde047";
        for (let i = 0; i < 3; i++) {
          const sa = now * 0.01 + (i * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.arc(x + Math.cos(sa) * 9, cy - radius - 2 + Math.sin(sa) * 3, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (c.traits.includes("regen") && c.hp < c.max_hp) {
        ctx.fillStyle = "rgba(74, 222, 128, 0.75)";
        const ry = cy - ((now * 0.02 + c.id * 7) % 14);
        ctx.fillRect(x + 6, ry, 2, 5);
        ctx.fillRect(x + 4.5, ry + 1.5, 5, 2);
      }

      // 9. Crisp Warcraft III Health Bar
      const barW = isFinal ? 46 : isBoss ? 38 : c.bonus ? 32 : 24;
      const barH = isBoss ? 5 : 3.5;
      const bx = x - barW * 0.5;
      const by = cy - radius - 9;
      const ratio = Math.max(0, Math.min(1, c.hp / Math.max(1, c.max_hp)));

      ctx.fillStyle = "rgba(4, 8, 16, 0.9)";
      ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
      if (isBoss) {
        ctx.strokeStyle = "#facc15";
        ctx.lineWidth = 0.8;
        ctx.strokeRect(bx - 1, by - 1, barW + 2, barH + 2);
      }
      ctx.fillStyle = ratio > 0.55 ? "#22c55e" : ratio > 0.25 ? "#eab308" : "#ef4444";
      ctx.fillRect(bx, by, barW * ratio, barH);

      if (isBoss || c.bonus) {
        ctx.fillStyle = "#fef08a";
        ctx.font = "bold 9px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(c.bonus ? "BONUS" : isFinal ? "FINAL BOSS" : `BOSS W${c.w}`, x, by - 4);
      }

      ctx.restore();
    }

    _drawCreepTooltip(ctx, c) {
      const boxW = 215;
      const boxH = 82;
      const bx = this.mapW - boxW - 12;
      const by = 12;

      ctx.save();
      ctx.fillStyle = "rgba(8, 14, 26, 0.92)";
      ctx.strokeStyle = "#c9973e";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#facc15";
      ctx.font = "bold 12px sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(`${c.icon || ""} ${c.name} ${c.bonus ? "(보너스)" : `(W${c.w})`}`, bx + 10, by + 20);

      ctx.fillStyle = "#e2e8f0";
      ctx.font = "11px sans-serif";
      ctx.fillText(`HP: ${c.hp.toLocaleString()} / ${c.max_hp.toLocaleString()}`, bx + 10, by + 38);

      const armKo = ARMOR_KO[c.armor_type] || c.armor_type;
      const shredDiff = c.base_armor - c.eff_armor;
      const armTxt =
        shredDiff > 0.1
          ? `방어: ${armKo} ${c.base_armor} → ${c.eff_armor} (방깎!)`
          : `방어: ${armKo} ${c.eff_armor}`;
      ctx.fillStyle = shredDiff > 0.1 ? "#fda4af" : "#93c5fd";
      ctx.fillText(armTxt, bx + 10, by + 54);

      const trList = (c.traits || []).map((t) => TRAIT_KO[t] || t);
      ctx.fillStyle = "#94a3b8";
      ctx.font = "10.5px sans-serif";
      ctx.fillText(trList.length ? `특성: ${trList.join(" · ")}` : "클릭 시 🎯 점사 타깃 지정", bx + 10, by + 70);
      ctx.restore();
    }

    // =========================================================================
    // Projectiles, Shockwaves, Chain Lightning, Particles & Floating Numbers
    // =========================================================================
    _updateAndDrawFx(ctx, dt) {
      // 1. Shockwaves / Explosions
      for (let i = this.explosions.length - 1; i >= 0; i--) {
        const e = this.explosions[i];
        e.t += dt;
        if (e.t >= e.dur) {
          this.explosions.splice(i, 1);
          continue;
        }
        const p = e.t / e.dur;
        ctx.save();
        ctx.globalAlpha = 1 - p;
        const rad = e.r * (0.2 + 0.8 * p);
        const g = ctx.createRadialGradient(e.x, e.y, rad * 0.2, e.x, e.y, rad);
        g.addColorStop(0, "transparent");
        g.addColorStop(0.7, e.color + "44");
        g.addColorStop(1, e.color + "00");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(e.x, e.y, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = e.color;
        ctx.lineWidth = 2.6 * (1 - p);
        ctx.beginPath();
        ctx.arc(e.x, e.y, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 2. Jagged Double-Pass Chain Lightning
      for (let i = this.chains.length - 1; i >= 0; i--) {
        const ch = this.chains[i];
        ch.t += dt;
        if (ch.t >= ch.dur) {
          this.chains.splice(i, 1);
          continue;
        }
        const alpha = 1 - ch.t / ch.dur;
        ctx.save();
        ctx.globalAlpha = alpha;
        const pathPts = [];
        for (let j = 0; j < ch.points.length; j++) {
          const [px, py] = ch.points[j];
          if (j > 0) {
            const [prevX, prevY] = ch.points[j - 1];
            pathPts.push([
              (prevX + px) * 0.5 + (Math.random() - 0.5) * 16,
              (prevY + py) * 0.5 + (Math.random() - 0.5) * 16,
            ]);
          }
          pathPts.push([px, py]);
        }
        // Outer bloom
        ctx.strokeStyle = ch.color || "#38bdf8";
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        pathPts.forEach(([x, y], idx) => (idx === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.stroke();
        // Bright white lightning core
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }

      // 3. Rich Styled Projectiles
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        pr.t += dt;
        if (pr.t >= pr.dur) {
          this.projectiles.splice(i, 1);
          continue;
        }
        const p = pr.t / pr.dur;
        const ang = Math.atan2(pr.y2 - pr.y1, pr.x2 - pr.x1);
        ctx.save();

        if (pr.style === "beam" || pr.style === "lightning") {
          ctx.globalAlpha = 1 - p;
          ctx.strokeStyle = pr.color;
          ctx.lineWidth = pr.crit ? 5 : 3.5;
          ctx.beginPath();
          ctx.moveTo(pr.x1, pr.y1);
          ctx.lineTo(pr.x2, pr.y2);
          ctx.stroke();
          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 1.3;
          ctx.stroke();
        } else {
          // Slight mortar arc for cannon shells!
          const arcLift = pr.style === "cannon" ? Math.sin(p * Math.PI) * 18 : 0;
          const cx = pr.x1 + (pr.x2 - pr.x1) * p;
          const cy = pr.y1 + (pr.y2 - pr.y1) * p - arcLift;

          if (pr.style === "glaive") {
            ctx.translate(cx, cy);
            ctx.rotate(p * 14);
            ctx.strokeStyle = pr.crit ? "#facc15" : pr.color;
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(0, 0, 5.5, -1.1, 1.3);
            ctx.stroke();
          } else if (pr.style === "arrow") {
            ctx.translate(cx, cy);
            ctx.rotate(ang);
            ctx.strokeStyle = pr.crit ? "#facc15" : pr.color;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-7, 0);
            ctx.lineTo(5, 0);
            ctx.stroke();
            ctx.fillStyle = "#fff";
            ctx.beginPath();
            ctx.moveTo(7, 0);
            ctx.lineTo(3, -2.5);
            ctx.lineTo(3, 2.5);
            ctx.closePath();
            ctx.fill();
          } else {
            const sz = pr.style === "cannon" ? 5.2 : pr.style === "fire" ? 4.4 : pr.crit ? 4.2 : 3.1;
            const prevP = Math.max(0, p - 0.28);
            const px0 = pr.x1 + (pr.x2 - pr.x1) * prevP;
            const py0 = pr.y1 + (pr.y2 - pr.y1) * prevP - (pr.style === "cannon" ? Math.sin(prevP * Math.PI) * 18 : 0);
            ctx.strokeStyle = pr.color + "88";
            ctx.lineWidth = sz * 0.9;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(px0, py0);
            ctx.lineTo(cx, cy);
            ctx.stroke();

            ctx.fillStyle = pr.crit ? "#fef08a" : pr.color;
            ctx.beginPath();
            ctx.arc(cx, cy, sz, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#ffffff";
            ctx.beginPath();
            ctx.arc(cx, cy, sz * 0.45, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // 4. Particles (sparks, embers, kill gold coins)
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.t += dt;
        if (pt.t >= pt.dur) {
          this.particles.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vx *= 0.94;
        pt.vy *= 0.94;
        const alpha = 1 - pt.t / pt.dur;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * alpha, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 5. Floating Damage / Crit / Gold Texts
      for (let i = this.floats.length - 1; i >= 0; i--) {
        const fl = this.floats[i];
        fl.t += dt;
        if (fl.t >= fl.dur) {
          this.floats.splice(i, 1);
          continue;
        }
        const p = fl.t / fl.dur;
        const popScale = fl.big && p < 0.2 ? 1.28 - p * 1.4 : 1.0;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - Math.pow(p, 1.5));
        ctx.translate(fl.x, fl.y - p * 28);
        ctx.scale(popScale, popScale);
        ctx.font = fl.big ? "900 13px sans-serif" : "700 10.5px sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(0,0,0,0.85)";
        ctx.fillText(fl.text, 1, 1);
        ctx.fillStyle = fl.color;
        ctx.fillText(fl.text, 0, 0);
        ctx.restore();
      }
    }

    _drawAmbientMotes(ctx, dt, now) {
      ctx.save();
      for (const m of this.ambientMotes) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.y < -5) {
          m.y = this.mapH + 5;
          m.x = Math.random() * this.mapW;
        }
        if (m.x < 0) m.x = this.mapW;
        if (m.x > this.mapW) m.x = 0;
        const alpha = 0.12 + 0.14 * Math.sin(now * 0.002 + m.phase);
        ctx.fillStyle = `rgba(253, 224, 71, ${alpha})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    /** Draw compact live radar mini-map for each rival player card */
    drawMiniMap(canvas, playerStanding) {
      const ctx = canvas.getContext("2d");
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = "#0a1718";
      ctx.fillRect(0, 0, w, h);

      if (this.waypointsPx.length >= 2) {
        ctx.strokeStyle = "#334155";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo((this.waypointsPx[0][0] / this.mapW) * w, (this.waypointsPx[0][1] / this.mapH) * h);
        for (let i = 1; i < this.waypointsPx.length; i++) {
          ctx.lineTo((this.waypointsPx[i][0] / this.mapW) * w, (this.waypointsPx[i][1] / this.mapH) * h);
        }
        ctx.stroke();
      }

      ctx.fillStyle = playerStanding.color || "#38bdf8";
      for (const [col, row, lvl] of playerStanding.mini_towers || []) {
        const tx = ((col + 0.5) / this.cols) * w;
        const ty = ((row + 0.5) / this.rows) * h;
        const s = lvl >= 4 ? 2.6 : 1.9;
        ctx.fillRect(tx - s * 0.5, ty - s * 0.5, s, s);
      }

      for (const [nx, ny, kind] of playerStanding.mini_creeps || []) {
        ctx.fillStyle = kind === 1 ? "#facc15" : kind === 2 ? "#4ade80" : "#ef4444";
        ctx.beginPath();
        ctx.arc(nx * w, ny * h, kind === 1 ? 2.4 : 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  window.BattlefieldRenderer = BattlefieldRenderer;
})();
