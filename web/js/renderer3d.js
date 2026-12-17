/**
 * AAA 3D Isometric WebGL2 PBR Renderer for Soldier Tower (Warcraft III Reforged Aesthetic).
 *
 * Uses local offline Three.js + Hand-Painted PBR Textures + Real-Time Soft Shadow Maps +
 * Dynamic Point Lights + 3D Multi-Mesh Towers/Creeps + Synced High-DPI 2D Tactical HUD Overlay.
 */
(function () {
  const ATTACK_COLORS = {
    normal: 0xe2e8f0,
    piercing: 0x38bdf8,
    siege: 0xf97316,
    magic: 0xc084fc,
    chaos: 0xfacc15,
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

  const TERRACE_H = 14; // Height of elevated buildable islands above the recessed cobblestone road (y=0)

  class BattlefieldRenderer3D {
    constructor(viewportEl, hudCanvas) {
      this.viewportEl = viewportEl;
      this.hudCanvas = hudCanvas;
      this.hudCtx = hudCanvas.getContext("2d");

      this.cols = 26;
      this.rows = 23;
      this.tileSize = 36;
      this.mapW = 936;
      this.mapH = 828;

      this.waypointsPx = [];
      this.waypointsTiles = [];
      this.pathTileSet = new Set();
      this.pathOrderedSteps = [];
      this.crossroadSet = new Set();
      this.voidTileSet = new Set();
      this.enclosedPocketSet = new Set();
      this.segLens = [];
      this.segAngles = [];

      // Camera orbit/zoom state (classic WC3 Reforged elevated isometric angle!)
      this.camTarget = new THREE.Vector3(468, 6, 418);
      this.camZoom = 1.0;        // 0.52 (close-up) .. 1.22 (overview)
      this.camYaw = 0.0;         // radians around Y
      this.camPitch = 0.96;      // ~55 deg elevation (classic WC3 camera)
      this.shakeTime = 0;
      this.shakeAmp = 0;

      // Three.js scene objects
      this._initThree();
      this._loadTextures();
      this._buildSharedGeometries();

      // Dynamic registries
      this.terrainGroup = new THREE.Group();
      this.scene.add(this.terrainGroup);

      this.towerMeshes = new Map(); // id -> { group, billboard, spritePivot, spriteMesh, muzzleFlash, masteryGroup, animParts, recoil, sig, baseH, weaponY, spriteSize, animStyle }
      this.creepMeshes = new Map(); // id -> { group, bodyGroup, bodyMat, hitFlash, ... }
      this._spriteTexCache = new Map(); // bp_id -> THREE.Texture (crisp nearest-neighbor pixel art!)
      this._spriteLoader = new THREE.TextureLoader();
      this.fxGroup = new THREE.Group();
      this.scene.add(this.fxGroup);

      // Build ghost & range rings
      this._buildHelpers();

      // Animated FX pools
      this.projectiles = [];
      this.explosions = [];
      this.shockwaves = [];
      this.slashes = [];
      this.chains = [];
      this.particles = [];
      this.floats = [];
      this.leakFlash = 0;
      this.crossroadRings = [];
      this.portalObjects = [];
      this.propBillboards = [];
      this.torchLights = [];

      // Reusable orientation vectors for volumetric 3D beams/bolts
      this._upVec = new THREE.Vector3(0, 1, 0);
      this._dirVec = new THREE.Vector3();
      this._midVec = new THREE.Vector3();
      this._quat = new THREE.Quaternion();

      // Reusable raycaster & math helpers
      this.raycaster = new THREE.Raycaster();
      this.ndc = new THREE.Vector2();
      this.buildPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TERRACE_H);
      this.roadPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      this._tmpVec = new THREE.Vector3();

      this.lastSnapTime = performance.now();
      this.simSpeed = 1.0;
      this.paused = false;

      // Resize observer for crisp full-stage fit
      this.resize();
      window.addEventListener("resize", () => this.resize());
    }

    _initThree() {
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x0f1922);
      this.scene.fog = new THREE.FogExp2(0x111e26, 0.00038);

      this.camera = new THREE.PerspectiveCamera(42, 4 / 3, 20, 3200);

      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
      });
      this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.16;
      if (THREE.sRGBEncoding) this.renderer.outputEncoding = THREE.sRGBEncoding;

      this.renderer.domElement.className = "webgl-canvas";
      this.viewportEl.insertBefore(this.renderer.domElement, this.hudCanvas);

      // Warm Classic Korean MMORPG / HD-2D Octopath Twilight Lighting Rig!
      const hemi = new THREE.HemisphereLight(0xfef3c7, 0x1d2b24, 0.84);
      this.scene.add(hemi);

      // Warm Golden Sunlight Key Light with 2048x2048 Soft Shadows
      this.dirLight = new THREE.DirectionalLight(0xfff1d6, 1.12);
      this.dirLight.position.set(160, 620, 110);
      this.dirLight.target.position.set(480, 0, 360);
      this.dirLight.castShadow = true;
      this.dirLight.shadow.mapSize.width = 2048;
      this.dirLight.shadow.mapSize.height = 2048;
      this.dirLight.shadow.camera.near = 100;
      this.dirLight.shadow.camera.far = 1600;
      const d = 640;
      this.dirLight.shadow.camera.left = -d;
      this.dirLight.shadow.camera.right = d;
      this.dirLight.shadow.camera.top = d;
      this.dirLight.shadow.camera.bottom = -d;
      this.dirLight.shadow.bias = -0.0007;
      this.scene.add(this.dirLight);
      this.scene.add(this.dirLight.target);

      // Subtle Forest-Amber Rim Backlight
      const rim = new THREE.DirectionalLight(0xf59e0b, 0.36);
      rim.position.set(920, 320, 760);
      this.scene.add(rim);

      // Pooled dynamic explosion/spell flash light
      this.flashLight = new THREE.PointLight(0xf97316, 0, 220, 1.8);
      this.flashLight.position.set(480, 60, 360);
      this.scene.add(this.flashLight);

      // Drifting Golden RPG Fireflies / Atmospheric Pixel Motes!
      this._buildSnowField();
    }

    _buildSnowField() {
      const count = 180;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = Math.random() * 1240 - 140;
        positions[i * 3 + 1] = 10 + Math.random() * 260;
        positions[i * 3 + 2] = Math.random() * 960 - 120;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        color: 0xfde68a,
        size: 3.6,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      });
      this.snowPoints = new THREE.Points(geo, mat);
      this.scene.add(this.snowPoints);
    }

    _loadTextures() {
      const loader = new THREE.TextureLoader();
      const loadPixelTiled = (url, rx, ry) => {
        const tex = loader.load(url);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(rx, ry);
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
        return tex;
      };
      this.texIceStone = loadPixelTiled("/assets/tex_pixel_ground.jpg?v=13", 0.5, 0.5);
      this.texGoldPocket = loadPixelTiled("/assets/tex_pixel_pocket.jpg?v=13", 0.25, 0.25);
      this.texRoadStone = loadPixelTiled("/assets/tex_pixel_road.jpg?v=13", 0.5, 0.5);
    }

    _getWorldSpriteTexture(name) {
      const key = "world:" + name;
      let tex = this._spriteTexCache.get(key);
      if (tex) return tex;
      tex = this._spriteLoader.load(`/assets/world/${name}.png?v=13`);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      this._spriteTexCache.set(key, tex);
      return tex;
    }

    _addPixelPropBillboard(propName, x, y, z, sizeW, sizeH = sizeW) {
      const holder = new THREE.Group();
      holder.position.set(x, y, z);
      const tilt = new THREE.Group();
      tilt.rotation.x = -0.52;
      holder.add(tilt);
      const mat = new THREE.MeshBasicMaterial({
        map: this._getWorldSpriteTexture(propName),
        transparent: true,
        alphaTest: 0.16,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.geo.plane1, mat);
      mesh.position.y = sizeH * 0.48;
      mesh.scale.set(sizeW, sizeH, 1);
      tilt.add(mesh);
      this.terrainGroup.add(holder);
      this.propBillboards.push({ holder, tilt, x, z });
      return { holder, tilt, mesh };
    }

    _buildSharedGeometries() {
      this.geo = {
        box1: new THREE.BoxGeometry(1, 1, 1),
        cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
        cyl12: new THREE.CylinderGeometry(1, 1, 1, 12),
        cone6: new THREE.ConeGeometry(1, 1, 6),
        octa: new THREE.OctahedronGeometry(1, 0),
        icosa: new THREE.IcosahedronGeometry(1, 1),
        sphere: new THREE.SphereGeometry(1, 12, 10),
        torus: new THREE.TorusGeometry(1, 0.14, 8, 28),
        slashArc: new THREE.TorusGeometry(1, 0.11, 6, 16, Math.PI * 0.95),
        plane1: new THREE.PlaneGeometry(1, 1),
        ring: new THREE.RingGeometry(0.86, 1.0, 48),
      };
      this.matDarkIron = new THREE.MeshStandardMaterial({ color: 0x263143, roughness: 0.45, metalness: 0.72 });
      this.matSteel = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.8 });
      this.matGold = new THREE.MeshStandardMaterial({
        color: 0xf5b942,
        roughness: 0.32,
        metalness: 0.85,
        emissive: 0x3b2202,
      });
      this.matStone = new THREE.MeshStandardMaterial({ color: 0x475a72, roughness: 0.78, metalness: 0.15 });
      this.matDarkStone = new THREE.MeshStandardMaterial({ color: 0x1c2536, roughness: 0.82, metalness: 0.2 });
    }

    _buildHelpers() {
      // Hover tile placement cursor + range ring + aura ring
      this.hoverBox = new THREE.Mesh(
        new THREE.BoxGeometry(38, 3, 38),
        new THREE.MeshBasicMaterial({ color: 0x4ade80, transparent: true, opacity: 0.42 })
      );
      this.hoverBox.visible = false;
      this.scene.add(this.hoverBox);

      const makeCircleLine = (color, opacity = 0.85) => {
        const pts = [];
        for (let i = 0; i <= 64; i++) {
          const a = (i / 64) * Math.PI * 2;
          pts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
        }
        const g = new THREE.BufferGeometry().setFromPoints(pts);
        const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
        line.visible = false;
        this.scene.add(line);
        return line;
      };
      this.rangeCircle = makeCircleLine(0xfacc15, 0.88);
      this.auraCircle = makeCircleLine(0x4ade80, 0.75);

      this.rangeDisk = new THREE.Mesh(
        new THREE.CircleGeometry(1, 48),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.11, side: THREE.DoubleSide, depthWrite: false })
      );
      this.rangeDisk.rotation.x = -Math.PI * 0.5;
      this.rangeDisk.visible = false;
      this.scene.add(this.rangeDisk);

      // Selected tower base ring
      this.selectRing = new THREE.Mesh(
        new THREE.RingGeometry(17, 21, 32),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
      );
      this.selectRing.rotation.x = -Math.PI * 0.5;
      this.selectRing.visible = false;
      this.scene.add(this.selectRing);
    }

    resize() {
      const rect = this.viewportEl.getBoundingClientRect();
      const w = Math.max(320, Math.floor(rect.width));
      const h = Math.max(240, Math.floor(rect.height));
      this.viewW = w;
      this.viewH = h;

      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.hudDpr = dpr;
      this.hudCanvas.width = Math.round(w * dpr);
      this.hudCanvas.height = Math.round(h * dpr);
      this._updateCamera();
    }

    _updateCamera() {
      // Base distance calibrated so the entire 26x23 Soldier TD v7.5 sector fills the viewport dramatically!
      const baseDist = (this.viewW / Math.max(1, this.viewH) < 1.32 ? 1020 : 915) * this.camZoom;
      const horiz = baseDist * Math.cos(this.camPitch);
      const vy = baseDist * Math.sin(this.camPitch);
      const sx = this.shakeTime > 0 ? (Math.random() - 0.5) * this.shakeAmp : 0;
      const sz = this.shakeTime > 0 ? (Math.random() - 0.5) * this.shakeAmp : 0;

      this.camera.position.set(
        this.camTarget.x + Math.sin(this.camYaw) * horiz + sx,
        this.camTarget.y + vy,
        this.camTarget.z + Math.cos(this.camYaw) * horiz + sz
      );
      this.camera.lookAt(this.camTarget);
    }

    zoomBy(deltaY) {
      this.camZoom = Math.max(0.52, Math.min(1.28, this.camZoom + deltaY * 0.0008));
      this._updateCamera();
    }

    orbitBy(dx, dy) {
      this.camYaw -= dx * 0.006;
      this.camPitch = Math.max(0.52, Math.min(1.38, this.camPitch + dy * 0.005));
      this._updateCamera();
    }

    resetCamera() {
      this.camTarget.set(this.mapW * 0.5, 6, this.mapH * 0.5 + 8);
      this.camZoom = 1.0;
      this.camYaw = 0.0;
      this.camPitch = 0.96;
      this._updateCamera();
    }

    /** Raycast mouse client coordinates to exact 3D board tile & world (x, z). */
    screenToBoard(clientX, clientY) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.ndc, this.camera);

      const hit = new THREE.Vector3();
      if (!this.raycaster.ray.intersectPlane(this.buildPlane, hit)) {
        return null;
      }
      const col = Math.floor(hit.x / this.tileSize);
      const row = Math.floor(hit.z / this.tileSize);
      return {
        x: hit.x,
        y: hit.z, // logical 2D y maps to 3D Z!
        col,
        row,
        screenX: clientX - rect.left,
        screenY: clientY - rect.top,
      };
    }

    projectToScreen(wx, wy, wz) {
      this._tmpVec.set(wx, wy, wz).project(this.camera);
      return [
        (this._tmpVec.x * 0.5 + 0.5) * this.viewW,
        (-this._tmpVec.y * 0.5 + 0.5) * this.viewH,
        this._tmpVec.z,
      ];
    }

    // =========================================================================
    // Map Initialization & 3D Icecrown Fortress Construction
    // =========================================================================
    initMap(gridMeta) {
      this.cols = gridMeta.cols;
      this.rows = gridMeta.rows;
      this.tileSize = gridMeta.tile_size;
      this.mapW = this.cols * this.tileSize;
      this.mapH = this.rows * this.tileSize;
      this.waypointsPx = gridMeta.waypoints_px;
      this.waypointsTiles = gridMeta.waypoints_tiles;

      this.pathTileSet.clear();
      this.pathOrderedSteps = [];
      this.crossroadSet = new Set((gridMeta.crossroads || []).map(([c, r]) => `${c},${r}`));
      this.voidTileSet = new Set((gridMeta.void_tiles || []).map(([c, r]) => `${c},${r}`));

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

      // Flood-fill outer tiles (including void boundary) to detect ALL 5 Enclosed Kill-Pocket Islands!
      const outer = new Set();
      const queue = [];
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const k = `${c},${r}`;
          const isEdge = c === 0 || c === this.cols - 1 || r === 0 || r === this.rows - 1 || this.voidTileSet.has(k);
          if (isEdge && !this.pathTileSet.has(k) && !outer.has(k)) {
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
          if (!this.pathTileSet.has(k) && !this.voidTileSet.has(k) && !outer.has(k)) {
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

      // Sync hover box to tileSize
      this.hoverBox.scale.set((this.tileSize - 2) / 38, 1, (this.tileSize - 2) / 38);

      this.resetCamera();
      this._build3DTerrain();
    }

    isBuildable(col, row) {
      const k = `${col},${row}`;
      return col >= 0 && col < this.cols && row >= 0 && row < this.rows && !this.pathTileSet.has(k) && !this.voidTileSet.has(k);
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

    _build3DTerrain() {
      // Clear previous terrain
      while (this.terrainGroup.children.length) {
        this.terrainGroup.remove(this.terrainGroup.children[0]);
      }
      this.crossroadRings = [];
      this.portalObjects = [];
      this.propBillboards = [];
      this.torchLights = [];

      const ts = this.tileSize;

      // 1. Deep Abyssal Frozen Chasm surrounding the floating citadel
      const abyss = new THREE.Mesh(
        new THREE.PlaneGeometry(3400, 3400),
        new THREE.MeshStandardMaterial({ color: 0x050b16, roughness: 0.95, metalness: 0.05 })
      );
      abyss.rotation.x = -Math.PI * 0.5;
      abyss.position.set(this.mapW * 0.5, -42, this.mapH * 0.5);
      this.terrainGroup.add(abyss);

      // 2. Stepped Icecrown Fortress Foundation & Recessed Obsidian Road Tiles (honoring diagonal sector bevel!)
      const dummy = new THREE.Object3D();
      const roadTiles = [];
      const outerTiles = [];
      const pocketTiles = [];
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const k = `${c},${r}`;
          if (this.voidTileSet.has(k)) continue;
          if (this.pathTileSet.has(k)) {
            roadTiles.push([c, r]);
          } else if (this.enclosedPocketSet.has(k)) {
            pocketTiles.push([c, r]);
          } else {
            outerTiles.push([c, r]);
          }
        }
      }

      // Instanced pixel-art cobblestone road trench plinths!
      const roadGeo = new THREE.BoxGeometry(ts, 42, ts);
      const roadMat = new THREE.MeshStandardMaterial({
        map: this.texRoadStone,
        roughness: 0.90,
        metalness: 0.05,
        color: 0xd4c9be,
      });
      this.texRoadStone.repeat.set(0.5, 0.5);
      if (roadTiles.length) {
        const instRoad = new THREE.InstancedMesh(roadGeo, roadMat, roadTiles.length);
        instRoad.receiveShadow = true;
        roadTiles.forEach(([c, r], idx) => {
          dummy.position.set(c * ts + ts * 0.5, -21, r * ts + ts * 0.5);
          dummy.updateMatrix();
          instRoad.setMatrixAt(idx, dummy.matrix);
        });
        this.terrainGroup.add(instRoad);
      }

      // Elevated 3D Pixel-Art Mossy Castle Stone Terraces & Ornate Golden Sanctum Kill-Pockets!
      const tileGeo = new THREE.BoxGeometry(ts - 0.35, TERRACE_H + 42, ts - 0.35);
      const outerMat = new THREE.MeshStandardMaterial({
        map: this.texIceStone,
        roughness: 0.82,
        metalness: 0.08,
        color: 0xddd7cd,
      });
      const pocketMat = new THREE.MeshStandardMaterial({
        map: this.texGoldPocket,
        roughness: 0.62,
        metalness: 0.25,
        color: 0xffe9b0,
        emissive: 0x261704,
        emissiveIntensity: 0.55,
      });

      if (outerTiles.length) {
        const instOuter = new THREE.InstancedMesh(tileGeo, outerMat, outerTiles.length);
        instOuter.castShadow = true;
        instOuter.receiveShadow = true;
        outerTiles.forEach(([c, r], idx) => {
          dummy.position.set(c * ts + ts * 0.5, (TERRACE_H - 42) * 0.5, r * ts + ts * 0.5);
          dummy.updateMatrix();
          instOuter.setMatrixAt(idx, dummy.matrix);
        });
        this.terrainGroup.add(instOuter);
      }
      if (pocketTiles.length) {
        const instPocket = new THREE.InstancedMesh(tileGeo, pocketMat, pocketTiles.length);
        instPocket.castShadow = true;
        instPocket.receiveShadow = true;
        pocketTiles.forEach(([c, r], idx) => {
          dummy.position.set(c * ts + ts * 0.5, (TERRACE_H - 42) * 0.5 + 0.8, r * ts + ts * 0.5);
          dummy.updateMatrix();
          instPocket.setMatrixAt(idx, dummy.matrix);
        });
        this.terrainGroup.add(instPocket);
      }

      // Iconic Soldier TD Central Bonus Chamber Monument (HD-2D Pixel Golden Treasure Altar!)
      const bonusX = this.mapW - 115;
      const bonusZ = this.mapH - 115;
      const bonusDais = new THREE.Mesh(new THREE.CylinderGeometry(52, 62, 16, 8), this.matDarkStone);
      bonusDais.position.set(bonusX, -34, bonusZ);
      bonusDais.receiveShadow = true;
      this.terrainGroup.add(bonusDais);
      const bonusRim = new THREE.Mesh(new THREE.TorusGeometry(46, 2.4, 8, 28), this.matGold);
      bonusRim.rotation.x = Math.PI * 0.5;
      bonusRim.position.set(bonusX, -25, bonusZ);
      this.terrainGroup.add(bonusRim);
      const bonusProp = this._addPixelPropBillboard("prop_altar", bonusX, -24, bonusZ, 88, 88);
      const bonusLight = new THREE.PointLight(0xfacc15, 1.8, 220, 1.5);
      bonusLight.position.set(bonusX, 26, bonusZ);
      this.terrainGroup.add(bonusLight);
      this.portalObjects.push({ kind: "exit", mesh: bonusProp.mesh, halo: bonusRim, light: bonusLight, baseY: 42 });

      // 5. Glowing Golden Crossroads Sigils at all 5 Figure-8 Intersections!
      for (const key of this.crossroadSet) {
        const [c, r] = key.split(",").map(Number);
        const cx = c * ts + ts * 0.5;
        const cz = r * ts + ts * 0.5;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(11, 15.5, 24),
          new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
        );
        ring.rotation.x = -Math.PI * 0.5;
        ring.position.set(cx, 0.8, cz);
        this.terrainGroup.add(ring);
        this.crossroadRings.push(ring);
      }

      // 6. Subtle Animated Path Waypoint Flow Ribbon along the Road Trench
      if (this.waypointsPx.length >= 2) {
        const pts = this.waypointsPx.map(([x, y]) => new THREE.Vector3(x, 1.2, y));
        const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const lineMat = new THREE.LineDashedMaterial({
          color: 0xfacc15,
          dashSize: 10,
          gapSize: 14,
          transparent: true,
          opacity: 0.35,
        });
        const pathLine = new THREE.Line(lineGeo, lineMat);
        pathLine.computeLineDistances();
        this.terrainGroup.add(pathLine);
      }

      // 7. Retro Pixel-Art Castle Watchtowers & Flaming Torch Braziers at Citadel Corners!
      for (const [cx, cz] of [
        [-22, -20],
        [this.mapW + 22, -20],
        [-22, this.mapH + 12],
      ]) {
        this._addPixelPropBillboard("prop_tower", cx, -10, cz, 86, 108);
      }
      for (const [bx, bz] of [
        [240, -24],
        [680, -24],
        [-24, 380],
        [this.mapW + 24, 240],
      ]) {
        const br = this._addPixelPropBillboard("prop_brazier", bx, -2, bz, 50, 62);
        const light = new THREE.PointLight(0xff8c2b, 1.5, 240, 1.6);
        light.position.set(bx, 50, bz);
        this.terrainGroup.add(light);
        this.torchLights.push({ light, flame: br.mesh, phase: bx + bz, isSprite: true });
      }

      // 8. HD-2D Pixel Demon Spawn Portal Gate & Pixel Crystal Exit Shrine!
      if (this.waypointsPx.length >= 2) {
        const [sx, sz] = this.waypointsPx[0];
        this._buildSpawnHellgate(sx, sz);
        const [ex, ez] = this.waypointsPx[this.waypointsPx.length - 1];
        this._buildSanctuaryCore(ex, ez);
      }

      // 9. Retro Pixel-Art RPG Evergreen Forest & Cliffs Framing the Citadel!
      this._buildNorthrendScenery();
    }

    _buildNorthrendScenery() {
      // Crisp HD-2D Retro RPG Pixel Pine Forest framing the stone fortress (replaces smooth low-poly cones!)
      const trees = [
        [-68, 25, 86], [-118, 95, 102], [-64, 175, 82], [-125, 255, 98], [-72, 330, 88],
        [-115, 455, 104], [-68, 535, 84], [-118, 635, 96], [-70, 725, 88],
        [1002, 25, 86], [1055, 105, 102], [1006, 185, 84], [1062, 295, 98],
        [1012, 395, 88], [1058, 495, 96], [1004, 595, 84],
        [65, -72, 92], [155, -88, 104], [345, -78, 96], [465, -86, 106],
        [585, -76, 94], [785, -84, 102], [875, -70, 90],
      ];
      for (const [tx, tz, sz] of trees) {
        this._addPixelPropBillboard("prop_pine", tx, -30, tz, sz, sz * 1.15);
      }
      // Subtle dark mossy valley floor beneath the fortress cliff
      const valley = new THREE.Mesh(
        new THREE.PlaneGeometry(2400, 2000),
        new THREE.MeshStandardMaterial({ color: 0x0d1b18, roughness: 0.96, metalness: 0.02 })
      );
      valley.rotation.x = -Math.PI * 0.5;
      valley.position.set(this.mapW * 0.5, -43, this.mapH * 0.5);
      valley.receiveShadow = true;
      this.terrainGroup.add(valley);
    }

    _buildSpawnHellgate(x, z) {
      const prop = this._addPixelPropBillboard("prop_portal", x + 12, 0, z, 72, 78);
      const light = new THREE.PointLight(0xef4444, 2.4, 240, 1.5);
      light.position.set(x - 10, 34, z);
      this.terrainGroup.add(light);
      this.portalObjects.push({ kind: "spawn", mesh: prop.mesh, light });
    }

    _buildSanctuaryCore(x, z) {
      const prop = this._addPixelPropBillboard("prop_exit", x, 0, z - 6, 66, 78);
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(18, 1.1, 8, 32),
        new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
      );
      halo.rotation.x = Math.PI * 0.5;
      halo.position.set(x, 4, z - 6);
      this.terrainGroup.add(halo);
      const light = new THREE.PointLight(0x38bdf8, 2.4, 240, 1.5);
      light.position.set(x, 42, z);
      this.terrainGroup.add(light);
      this.portalObjects.push({ kind: "exit", mesh: prop.mesh, halo, light, baseY: 37 });
    }

    /** Load & cache crisp nearest-neighbor pixel-art hero sprite texture */
    _getHeroSpriteTexture(bpId) {
      if (!bpId) return null;
      let tex = this._spriteTexCache.get(bpId);
      if (tex) return tex;
      tex = this._spriteLoader.load(`/assets/sprites/${bpId}.png?v=11`);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      this._spriteTexCache.set(bpId, tex);
      return tex;
    }

    // =========================================================================
    // HD-2D Retro Korean MMORPG Pixel-Art Hero Units on 3D Faction Rune Bases!
    // =========================================================================
    _createTower3D(t) {
      const root = new THREE.Group();
      root.position.set(t.x, TERRACE_H + (this.enclosedPocketSet.has(`${t.col},${t.row}`) ? 0.8 : 0), t.y);

      const atkHex = ATTACK_COLORS[t.attack_type] || 0x94a3b8;
      const accentHex = new THREE.Color(t.color || "#60a5fa").getHex();
      const theme = t.theme || "scifi_bunker";
      const pedH = t.is_ultimate ? 5.6 : t.tier >= 3 ? 4.8 : 3.8;
      const spriteSize = t.is_ultimate ? 72 : t.tier === 3 ? 60 : t.tier === 2 ? 54 : 48;
      const animParts = [];

      // 1. Compact Low 3D Heroic Faction Rune Pedestal & Signature Orbiting Props
      this._buildHeroBase3D(root, theme, pedH, t.tier, t.is_ultimate, accentHex, animParts);

      // Attack-type crisp glowing ring around hero's boots
      const footRing = new THREE.Mesh(
        new THREE.RingGeometry(13.0, 15.6, 28),
        new THREE.MeshBasicMaterial({ color: atkHex, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
      );
      footRing.rotation.x = -Math.PI * 0.5;
      footRing.position.y = 0.65;
      root.add(footRing);

      // Soft dark grounded contact shadow right beneath the pixel-art character's boots (HD-2D grounding!)
      const shadowDisk = new THREE.Mesh(
        new THREE.CircleGeometry(t.is_ultimate ? 13.5 : 10.5, 18),
        new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.42 })
      );
      shadowDisk.rotation.x = -Math.PI * 0.5;
      shadowDisk.position.y = pedH + 0.18;
      root.add(shadowDisk);

      // Ultimate Hero Radiant Halo + Dedicated PointLight!
      let ultHalo = null;
      if (t.is_ultimate) {
        ultHalo = new THREE.Mesh(
          new THREE.TorusGeometry(20, 1.35, 8, 32),
          new THREE.MeshBasicMaterial({ color: 0xfacc15 })
        );
        ultHalo.rotation.x = Math.PI * 0.5;
        ultHalo.position.y = pedH + spriteSize * 0.94;
        root.add(ultHalo);

        const uLight = new THREE.PointLight(accentHex, 1.9, 195, 1.5);
        uLight.position.y = pedH + spriteSize * 0.65;
        root.add(uLight);
      }

      // 2. HD-2D Camera-Facing Retro Pixel-Art Hero Character Billboard!
      const billboard = new THREE.Group();
      billboard.position.y = pedH;
      root.add(billboard);

      const tiltGroup = new THREE.Group();
      tiltGroup.rotation.x = -0.58; // crisp upright HD-2D billboard pitch matching 55° isometric camera!
      billboard.add(tiltGroup);

      const spritePivot = new THREE.Group();
      tiltGroup.add(spritePivot);

      const tex = this._getHeroSpriteTexture(t.bp_id);
      const spriteMat = new THREE.MeshBasicMaterial({
        map: tex,
        color: 0xffffff,
        transparent: true,
        alphaTest: 0.16,
        side: THREE.DoubleSide,
      });
      const spriteMesh = new THREE.Mesh(this.geo.plane1, spriteMat);
      spriteMesh.position.y = spriteSize * 0.48;
      spriteMesh.scale.set(spriteSize, spriteSize, 1);
      spritePivot.add(spriteMesh);

      // Volumetric 3D Muzzle / Cast Flash Star right in front of the pixel-art character's weapon!
      const muzzleFlash = new THREE.Group();
      muzzleFlash.position.set(spriteSize * 0.36, spriteSize * 0.45, 3.0);
      const mfCore = new THREE.Mesh(this.geo.octa, new THREE.MeshBasicMaterial({ color: 0xffffff }));
      mfCore.scale.set(5.4, 4.8, 4.8);
      const mfOuter = new THREE.Mesh(
        this.geo.octa,
        new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: 0.86 })
      );
      mfOuter.scale.set(11.5, 8.2, 8.2);
      mfOuter.rotation.x = Math.PI * 0.25;
      muzzleFlash.add(mfCore, mfOuter);
      muzzleFlash.visible = false;
      tiltGroup.add(muzzleFlash);

      // 3. Orbiting 3D Mastery Crystals (+1..+6) circling hero shoulders
      const masteryGroup = new THREE.Group();
      masteryGroup.position.y = pedH + spriteSize * 0.45;
      if (t.mastery > 0) {
        const cnt = Math.min(6, t.mastery);
        const mColor = t.mastery >= 4 ? 0xfacc15 : 0xc084fc;
        const mMat = new THREE.MeshBasicMaterial({ color: mColor });
        for (let i = 0; i < cnt; i++) {
          const a = (i * Math.PI * 2) / cnt;
          const orb = new THREE.Mesh(this.geo.octa, mMat);
          orb.scale.setScalar(2.6);
          orb.position.set(Math.cos(a) * 18.5, Math.sin(i * 1.3) * 2.8, Math.sin(a) * 18.5);
          masteryGroup.add(orb);
        }
      }
      root.add(masteryGroup);

      // Passive Aura Ground Ring
      if (t.ability && t.ability.aura_range) {
        const auraCol = t.ability.aura_armor_shred > 0 ? 0xef4444 : t.ability.aura_dmg_pct > 0 ? 0xfacc15 : 0x38bdf8;
        const aRing = new THREE.Mesh(
          new THREE.RingGeometry(t.ability.aura_range - 2.4, t.ability.aura_range, 48),
          new THREE.MeshBasicMaterial({ color: auraCol, transparent: true, opacity: 0.24, side: THREE.DoubleSide })
        );
        aRing.rotation.x = -Math.PI * 0.5;
        aRing.position.y = 0.5;
        root.add(aRing);
      }

      const st = t.style || "bullet";
      const animStyle =
        st === "slash" || st === "glaive"
          ? "slash"
          : st === "ki" || st === "beam"
          ? "ki"
          : st === "bullet" || st === "cannon" || st === "arrow"
          ? "gun"
          : "cast";

      const weaponY = pedH + spriteSize * 0.46;
      return {
        group: root,
        turret: billboard,
        billboard,
        tiltGroup,
        spritePivot,
        spriteMesh,
        spriteMat,
        muzzleFlash,
        masteryGroup,
        ultHalo,
        animParts,
        recoil: 0,
        baseH: pedH,
        weaponY,
        spriteSize,
        animStyle,
        faceSign: 1,
      };
    }

    /** Compact low heroic rune stand + faction ground aura/props under the character's feet */
    _buildHeroBase3D(root, theme, pedH, tier, isUlt, accentHex, animParts) {
      const baseColorMap = {
        scifi_bunker: 0x263143,
        astral_pylon: 0xd9a032,
        bio_hive: 0x4c1d6e,
        pirate_deck: 0x7c3f1d,
        eastern_shrine: 0x991b1b,
        frost_necro: 0x1e293b,
        shadow_throne: 0x110a24,
        hextech_clock: 0x1e3a5f,
        tribal_totem: 0x6b3a1e,
        dragon_altar: 0x291a1a,
        moon_spire: 0xdbeafe,
        gold_cartel: 0xd9a032,
        cursed_domain: 0x141322,
        cosmic_ki: 0x4b5563,
        astral_hero: 0x334155,
        abyss_legion: 0x2a0f14,
      };
      const baseMat = new THREE.MeshStandardMaterial({
        color: baseColorMap[theme] || 0x263143,
        roughness: theme === "astral_pylon" || theme === "gold_cartel" ? 0.3 : 0.65,
        metalness: theme === "astral_pylon" || theme === "gold_cartel" || theme === "astral_hero" ? 0.72 : 0.28,
      });

      const sides = theme === "eastern_shrine" || theme === "cursed_domain" ? 4 : 8;
      const disk = new THREE.Mesh(new THREE.CylinderGeometry(12.2, 14.0, pedH, sides), baseMat);
      disk.position.y = pedH * 0.5;
      if (sides === 4) disk.rotation.y = Math.PI * 0.25;
      disk.castShadow = true;
      disk.receiveShadow = true;
      root.add(disk);

      // Gold trim ring for Tier 2+ / Ult
      if (tier >= 2 || isUlt) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(12.6, 0.95, 6, 20), this.matGold);
        rim.rotation.x = Math.PI * 0.5;
        rim.position.y = pedH + 0.1;
        root.add(rim);
      }

      // Signature Faction Ambient Props circling the Character!
      if (theme === "hextech_clock" || theme === "gold_cartel") {
        // Rotating brass cogwheel right under the character's boots!
        const gear = new THREE.Group();
        gear.position.y = pedH * 0.55;
        const gRim = new THREE.Mesh(new THREE.TorusGeometry(13.6, 1.1, 6, 16), this.matGold);
        gRim.rotation.x = Math.PI * 0.5;
        gear.add(gRim);
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3;
          const tooth = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.8, 3.0), this.matGold);
          tooth.position.set(Math.cos(a) * 15.0, 0, Math.sin(a) * 15.0);
          gear.add(tooth);
        }
        root.add(gear);
        animParts.push({ mesh: gear, kind: "spinY", speed: 1.5 });
      } else if (theme === "cursed_domain") {
        // Vivid purple domain ground ring + orbiting crimson & cyan energy spheres around the sorcerer!
        const dRing = new THREE.Mesh(new THREE.TorusGeometry(15.2, 1.0, 8, 24), new THREE.MeshBasicMaterial({ color: 0xa855f7 }));
        dRing.rotation.x = Math.PI * 0.5;
        dRing.position.y = pedH + 0.6;
        root.add(dRing);
        const orbit = new THREE.Group();
        orbit.position.y = pedH + 17;
        const redBall = new THREE.Mesh(this.geo.sphere, new THREE.MeshBasicMaterial({ color: 0xef4444 }));
        redBall.scale.setScalar(3.6);
        redBall.position.set(16, 0, 0);
        const blueBall = new THREE.Mesh(this.geo.sphere, new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
        blueBall.scale.setScalar(3.6);
        blueBall.position.set(-16, 0, 0);
        orbit.add(redBall, blueBall);
        root.add(orbit);
        animParts.push({ mesh: orbit, kind: "spinY", speed: 3.5 });
      } else if (theme === "cosmic_ki") {
        // Rising translucent golden super-aura cylinder + levitating dojo pebbles!
        const aura = new THREE.Mesh(
          new THREE.CylinderGeometry(11, 15.5, 34, 12, 1, true),
          new THREE.MeshBasicMaterial({ color: isUlt ? 0xe0f2fe : 0xfacc15, transparent: true, opacity: 0.28, side: THREE.DoubleSide })
        );
        aura.position.y = pedH + 16;
        root.add(aura);
        const rocks = new THREE.Group();
        rocks.position.y = pedH + 9;
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2;
          const rk = new THREE.Mesh(this.geo.octa, this.matStone);
          rk.scale.setScalar(2.4);
          rk.position.set(Math.cos(a) * 15.5, (k % 2) * 5, Math.sin(a) * 15.5);
          rocks.add(rk);
        }
        root.add(rocks);
        animParts.push({ mesh: rocks, kind: "spinY", speed: 1.9 });
      } else if (theme === "astral_hero") {
        // Glowing cyan core ring + 6 orbiting cosmic gems on Tier 2+/Ult!
        const cRing = new THREE.Mesh(new THREE.TorusGeometry(13.2, 0.9, 6, 20), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
        cRing.rotation.x = Math.PI * 0.5;
        cRing.position.y = pedH + 0.5;
        root.add(cRing);
        if (tier >= 2 || isUlt) {
          const gems = new THREE.Group();
          gems.position.y = pedH + 15;
          const cols = [0xef4444, 0x3b82f6, 0x22c55e, 0xfacc15, 0xa855f7, 0xf97316];
          cols.forEach((col, idx) => {
            const a = (idx * Math.PI * 2) / cols.length;
            const gm = new THREE.Mesh(this.geo.octa, new THREE.MeshBasicMaterial({ color: col }));
            gm.scale.setScalar(2.1);
            gm.position.set(Math.cos(a) * 16.2, 0, Math.sin(a) * 16.2);
            gems.add(gm);
          });
          root.add(gems);
          animParts.push({ mesh: gems, kind: "spinY", speed: 2.3 });
        }
      } else if (theme === "astral_pylon") {
        const pRing = new THREE.Mesh(new THREE.TorusGeometry(13.8, 0.9, 6, 20), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
        pRing.rotation.x = Math.PI * 0.5;
        pRing.position.y = pedH + 1.0;
        root.add(pRing);
        animParts.push({ mesh: pRing, kind: "bob", baseY: pedH + 1.4, amp: 1.2 });
      } else if (theme === "shadow_throne") {
        const sHalo = new THREE.Mesh(new THREE.TorusGeometry(14.2, 1.0, 6, 20), new THREE.MeshBasicMaterial({ color: 0xa855f7 }));
        sHalo.rotation.x = Math.PI * 0.5;
        sHalo.position.y = pedH + 1.2;
        root.add(sHalo);
        animParts.push({ mesh: sHalo, kind: "bob", baseY: pedH + 1.8, amp: 1.6 });
      } else if (theme === "bio_hive") {
        const sacMat = new THREE.MeshBasicMaterial({ color: 0xa3e635 });
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2 + 0.4;
          const sac = new THREE.Mesh(this.geo.sphere, sacMat);
          sac.scale.setScalar(2.4);
          sac.position.set(Math.cos(a) * 12.2, pedH + 0.5, Math.sin(a) * 12.2);
          root.add(sac);
        }
      } else if (theme === "frost_necro" || theme === "abyss_legion") {
        const gCol = theme === "abyss_legion" ? 0x22c55e : 0x38bdf8;
        const rune = new THREE.Mesh(new THREE.TorusGeometry(13.6, 0.9, 6, 18), new THREE.MeshBasicMaterial({ color: gCol }));
        rune.rotation.x = Math.PI * 0.5;
        rune.position.y = pedH + 0.4;
        root.add(rune);
      } else if (theme === "pirate_deck") {
        // Gleaming brass ship-deck ring around pirate hero's boots
        const brassRing = new THREE.Mesh(new THREE.TorusGeometry(13.2, 1.0, 6, 18), this.matGold);
        brassRing.rotation.x = Math.PI * 0.5;
        brassRing.position.y = pedH + 0.2;
        root.add(brassRing);
      } else if (theme === "tribal_totem") {
        const tuskMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.5 });
        for (const s of [-1, 1]) {
          const tusk = new THREE.Mesh(new THREE.ConeGeometry(1.9, 9.5, 5), tuskMat);
          tusk.position.set(10.5, pedH + 2.5, s * 8.5);
          tusk.rotation.z = -0.5;
          root.add(tusk);
        }
      }
    }

    /** Palette & costume blueprint for each of the 16 factions' 3D Hero Characters */
    _getFactionCharConfig(theme, slot, tier, isUlt, accentHex) {
      const cfg = {
        skin: 0xf6c6a0,
        outfit: 0x334155,
        trim: accentHex,
        hair: 0x1e293b,
        eye: 0xffffff,
        cape: null,
        wings: null,
        headgear: "spiky", // helmet | psi_crown | straw_hat | spiky | frost_crown | shadow_hood | goggles | horns | crescent | sorcerer | super_hair | hero_mask | bio_crest | demon_horns | tophat
        armorBulk: 1.0,
      };
      if (theme === "scifi_bunker") {
        cfg.skin = 0x1e293b;
        cfg.outfit = 0x3b5998;
        cfg.hair = 0x475569;
        cfg.eye = 0x38bdf8;
        cfg.headgear = "helmet";
        cfg.armorBulk = 1.25;
      } else if (theme === "astral_pylon") {
        cfg.skin = 0x7dd3fc;
        cfg.outfit = 0xeab308;
        cfg.hair = 0xf5b942;
        cfg.eye = 0x38bdf8;
        cfg.headgear = "psi_crown";
        cfg.cape = 0x0284c7;
        cfg.armorBulk = 1.12;
      } else if (theme === "bio_hive") {
        cfg.skin = 0x6b21a8;
        cfg.outfit = 0x3b0764;
        cfg.hair = 0xd6c7b2;
        cfg.eye = 0xa3e635;
        cfg.headgear = "bio_crest";
        cfg.wings = isUlt || slot >= 5 ? 0x9333ea : null;
        cfg.armorBulk = 1.08;
      } else if (theme === "pirate_deck") {
        cfg.skin = 0xf4c29f;
        cfg.outfit = slot === 6 || slot === 1 ? 0xdc2626 : 0x1e293b;
        cfg.hair = 0x111827;
        cfg.eye = 0xfef08a;
        cfg.headgear = slot === 4 || (isUlt && tier >= 3) ? "tricorne" : "straw_hat";
        cfg.cape = 0xb91c1c;
      } else if (theme === "eastern_shrine") {
        cfg.skin = 0xfde2c8;
        cfg.outfit = 0x18181b;
        cfg.hair = slot === 1 ? 0xfacc15 : slot === 4 || slot === 6 ? 0xdc2626 : 0x1e1b4b;
        cfg.eye = accentHex;
        cfg.headgear = "spiky";
        cfg.cape = accentHex;
      } else if (theme === "frost_necro") {
        cfg.skin = 0x93c5fd;
        cfg.outfit = 0x1e293b;
        cfg.hair = 0x0f172a;
        cfg.eye = 0x38bdf8;
        cfg.headgear = "frost_crown";
        cfg.cape = 0x1d4ed8;
        cfg.armorBulk = 1.15;
      } else if (theme === "shadow_throne") {
        cfg.skin = 0x1e1b4b;
        cfg.outfit = 0x090612;
        cfg.hair = 0x0f0a1f;
        cfg.eye = 0xc084fc;
        cfg.headgear = "shadow_hood";
        cfg.cape = 0x581c87;
      } else if (theme === "hextech_clock") {
        cfg.skin = 0xf5cba7;
        cfg.outfit = 0x1e3a5f;
        cfg.hair = slot % 2 === 0 ? 0x38bdf8 : 0x7c2d12;
        cfg.eye = 0x2dd4bf;
        cfg.headgear = "goggles";
        cfg.cape = 0x0f766e;
      } else if (theme === "tribal_totem") {
        cfg.skin = 0x4d7c0f;
        cfg.outfit = 0x7c2d12;
        cfg.hair = 0x1c1917;
        cfg.eye = 0xfacc15;
        cfg.headgear = "horns";
        cfg.cape = 0x991b1b;
        cfg.armorBulk = 1.24;
      } else if (theme === "dragon_altar") {
        cfg.skin = 0x7f1d1d;
        cfg.outfit = 0x291a1a;
        cfg.hair = 0xf59e0b;
        cfg.eye = 0xfde047;
        cfg.headgear = "horns";
        cfg.wings = accentHex;
        cfg.armorBulk = 1.14;
      } else if (theme === "moon_spire") {
        cfg.skin = 0xe9d5ff;
        cfg.outfit = 0xf1f5f9;
        cfg.hair = 0xe2e8f0;
        cfg.eye = 0x34d399;
        cfg.headgear = "crescent";
        cfg.cape = 0x059669;
      } else if (theme === "gold_cartel") {
        cfg.skin = 0x65a30d;
        cfg.outfit = 0xca8a04;
        cfg.hair = 0x1e293b;
        cfg.eye = 0xfef08a;
        cfg.headgear = "tophat";
        cfg.armorBulk = 1.1;
      } else if (theme === "cursed_domain") {
        cfg.skin = 0xfde6d2;
        cfg.outfit = 0x0f172a;
        cfg.hair = slot === 6 ? 0xf8fafc : slot === 1 || slot === 5 ? 0xfb7185 : 0x1e293b;
        cfg.eye = slot === 6 ? 0x38bdf8 : 0xf43f5e;
        cfg.headgear = "sorcerer";
        cfg.cape = 0x312e81;
      } else if (theme === "cosmic_ki") {
        cfg.skin = 0xf5c6a5;
        cfg.outfit = slot === 2 ? 0x6d28d9 : slot === 4 ? 0x1d4ed8 : 0xea580c;
        cfg.hair = isUlt ? 0xe0f2fe : tier >= 2 || slot >= 4 ? 0xfacc15 : 0x111827;
        cfg.eye = isUlt ? 0xe0f2fe : 0x38bdf8;
        cfg.headgear = "super_hair";
      } else if (theme === "astral_hero") {
        cfg.skin = 0xf5c6a5;
        cfg.outfit = accentHex;
        cfg.hair = 0xf59e0b;
        cfg.eye = 0x38bdf8;
        cfg.headgear = "hero_mask";
        cfg.cape = slot === 6 || slot === 3 ? 0xdc2626 : 0x1d4ed8;
        cfg.armorBulk = slot === 4 ? 1.38 : 1.1;
      } else if (theme === "abyss_legion") {
        cfg.skin = 0x991b1b;
        cfg.outfit = 0x18181b;
        cfg.hair = 0xf97316;
        cfg.eye = 0x4ade80;
        cfg.headgear = "demon_horns";
        cfg.wings = 0xdc2626;
        cfg.armorBulk = 1.25;
      }
      return cfg;
    }

    /** Build an expressive, articulated 3D Hero Character facing +X */
    _buildCharacterUnit3D(parent, style, theme, slot, accentMat, accentHex, tier, isUlt, unitScale, animParts) {
      const cfg = this._getFactionCharConfig(theme, slot, tier, isUlt, accentHex);
      const unit = new THREE.Group();
      unit.scale.setScalar(unitScale);
      parent.add(unit);

      const skinMat = new THREE.MeshStandardMaterial({ color: cfg.skin, roughness: 0.62, metalness: 0.08 });
      const outfitMat = new THREE.MeshStandardMaterial({ color: cfg.outfit, roughness: 0.48, metalness: 0.32 });
      const hairMat = new THREE.MeshStandardMaterial({
        color: cfg.hair,
        roughness: 0.42,
        metalness: theme === "astral_pylon" || theme === "scifi_bunker" ? 0.72 : 0.18,
        emissive: theme === "cosmic_ki" && (tier >= 2 || isUlt) ? cfg.hair : 0x000000,
        emissiveIntensity: theme === "cosmic_ki" ? 0.45 : 0.0,
      });
      const eyeMat = new THREE.MeshBasicMaterial({ color: cfg.eye });
      const bootMat = this.matDarkStone;

      // 1. Sturdy Battle-Stance Legs & Boots (y = 0..8)
      const leftLeg = new THREE.Group();
      leftLeg.position.set(0.8, 8.0, -3.1);
      const rightLeg = new THREE.Group();
      rightLeg.position.set(-0.8, 8.0, 3.1);
      for (const leg of [leftLeg, rightLeg]) {
        const thigh = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 1.9, 6.2, 7), outfitMat);
        thigh.position.y = -3.1;
        thigh.castShadow = true;
        const boot = new THREE.Mesh(new THREE.BoxGeometry(5.2, 3.0, 3.6), bootMat);
        boot.position.set(1.0, -6.6, 0);
        boot.castShadow = true;
        leg.add(thigh, boot);
        unit.add(leg);
      }

      // 2. Upper Body / Torso Group (breathes & twists on sword slash!)
      const torsoGroup = new THREE.Group();
      torsoGroup.position.y = 8.2;
      unit.add(torsoGroup);

      const b = cfg.armorBulk;
      // Waist belt + Chest armor
      const belt = new THREE.Mesh(new THREE.CylinderGeometry(4.6 * b, 4.8 * b, 2.4, 8), this.matGold);
      belt.position.y = 1.2;
      torsoGroup.add(belt);

      const chest = new THREE.Mesh(new THREE.BoxGeometry(7.2 * b, 9.2, 10.6 * b), outfitMat);
      chest.position.y = 6.2;
      chest.castShadow = true;
      torsoGroup.add(chest);

      // Glowing Chest Emblem / Sash / Armor Core on front (+X)
      const emblem = new THREE.Mesh(new THREE.BoxGeometry(1.4, 4.2, 4.6), accentMat);
      emblem.position.set(3.5 * b, 6.8, 0);
      torsoGroup.add(emblem);

      // Shoulder Pauldrons (grow grander on Tier 2 / Tier 3 / Ultimate!)
      const pauldronSz = (tier >= 2 || isUlt ? 3.5 : 2.7) * b;
      const pauldronMat = tier >= 3 || isUlt ? this.matGold : accentMat;
      for (const s of [-1, 1]) {
        const pld = new THREE.Mesh(this.geo.sphere, pauldronMat);
        pld.scale.set(pauldronSz * 1.05, pauldronSz * 0.88, pauldronSz * 1.15);
        pld.position.set(0, 10.0, s * (6.2 * b));
        pld.castShadow = true;
        torsoGroup.add(pld);
      }

      // Optional Flowing Cape on back (-X)
      if (cfg.cape !== null) {
        const capeMat = new THREE.MeshStandardMaterial({
          color: cfg.cape,
          roughness: 0.72,
          side: THREE.DoubleSide,
        });
        const cape = new THREE.Mesh(new THREE.BoxGeometry(1.4, 13.5, 10.5), capeMat);
        cape.position.set(-4.6 * b, 3.8, 0);
        cape.rotation.z = -0.26;
        cape.castShadow = true;
        torsoGroup.add(cape);
      }

      // Optional Articulated Flapping Wings (Dragon / Abyssal / Bio / Astral Ult!)
      let leftWing = null;
      let rightWing = null;
      if (cfg.wings !== null || (isUlt && (theme === "astral_pylon" || theme === "scifi_bunker"))) {
        const wCol = cfg.wings !== null ? cfg.wings : accentHex;
        const wMat = new THREE.MeshStandardMaterial({
          color: wCol,
          roughness: 0.4,
          metalness: 0.35,
          emissive: wCol,
          emissiveIntensity: 0.25,
        });
        leftWing = new THREE.Mesh(new THREE.BoxGeometry(2.4, 13.5, 11.5), wMat);
        leftWing.position.set(-5.2 * b, 9.5, -8.5);
        leftWing.rotation.x = -0.35;
        leftWing.rotation.y = 0.35;
        leftWing.castShadow = true;

        rightWing = new THREE.Mesh(new THREE.BoxGeometry(2.4, 13.5, 11.5), wMat);
        rightWing.position.set(-5.2 * b, 9.5, 8.5);
        rightWing.rotation.x = 0.35;
        rightWing.rotation.y = -0.35;
        rightWing.castShadow = true;
        torsoGroup.add(leftWing, rightWing);
      } else if (theme === "scifi_bunker" || theme === "hextech_clock" || theme === "gold_cartel") {
        // Armored Thruster / Steampunk Backpack
        const pack = new THREE.Mesh(new THREE.BoxGeometry(4.2, 7.6, 7.8), this.matSteel);
        pack.position.set(-4.8 * b, 6.8, 0);
        pack.castShadow = true;
        torsoGroup.add(pack);
      }

      // 3. Stylized Heroic Head + Glowing Eyes + Faction Headgear (y = 14.5 above waist)
      const headGroup = new THREE.Group();
      headGroup.position.set(0.4, 14.8, 0);
      torsoGroup.add(headGroup);

      const head = new THREE.Mesh(new THREE.SphereGeometry(5.5, 12, 10), cfg.headgear === "helmet" ? outfitMat : skinMat);
      head.castShadow = true;
      headGroup.add(head);

      // Crisp Glowing Eyes / Visor on front (+X)
      if (cfg.headgear === "helmet" || cfg.headgear === "goggles") {
        const visor = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 7.2), eyeMat);
        visor.position.set(4.5, 0.5, 0);
        headGroup.add(visor);
      } else if (cfg.headgear === "sorcerer") {
        // Iconic sleek dark eye-band across eyes (+ glowing slit on Ult!)
        const band = new THREE.Mesh(new THREE.CylinderGeometry(5.65, 5.65, 2.5, 12), this.matDarkStone);
        band.position.y = 0.6;
        headGroup.add(band);
        if (isUlt || tier >= 3) {
          for (const sz of [-2.0, 2.0]) {
            const glow = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.0, 1.8), eyeMat);
            glow.position.set(5.2, 0.6, sz);
            headGroup.add(glow);
          }
        }
      } else {
        for (const sz of [-2.0, 2.0]) {
          const eye = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.6), eyeMat);
          eye.position.set(4.8, 0.4, sz);
          headGroup.add(eye);
        }
      }

      // Sculpted Faction Hair / Hat / Helmet / Horns!
      this._buildCharacterHeadgear3D(headGroup, cfg.headgear, hairMat, accentMat, accentHex, tier, isUlt);

      // 4. Articulated Left & Right Arms + Weapon Models tailored to projectile style!
      const leftArm = new THREE.Group();
      leftArm.position.set(0.5, 9.5, -(6.8 * b));
      const rightArm = new THREE.Group();
      rightArm.position.set(0.5, 9.5, 6.8 * b);

      for (const arm of [leftArm, rightArm]) {
        const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.65, 7.5, 7), outfitMat);
        sleeve.position.y = -3.7;
        sleeve.castShadow = true;
        const hand = new THREE.Mesh(new THREE.SphereGeometry(2.0, 8, 6), cfg.headgear === "helmet" ? this.matSteel : skinMat);
        hand.position.y = -7.6;
        arm.add(sleeve, hand);
        torsoGroup.add(arm);
      }

      const wInfo = this._equipCharacterWeapon3D(leftArm, rightArm, style, accentMat, accentHex, tier, isUlt);

      // Default combat stance
      leftArm.rotation.z = wInfo.leftBaseZ;
      rightArm.rotation.z = wInfo.rightBaseZ;
      leftArm.rotation.y = wInfo.leftBaseY || 0;
      rightArm.rotation.y = wInfo.rightBaseY || 0;

      return {
        unit,
        torsoGroup,
        headGroup,
        leftArm,
        rightArm,
        leftWing,
        rightWing,
        animStyle: wInfo.animStyle,
        leftBaseZ: wInfo.leftBaseZ,
        rightBaseZ: wInfo.rightBaseZ,
        leftBaseY: wInfo.leftBaseY || 0,
        rightBaseY: wInfo.rightBaseY || 0,
        muzzleOffset: wInfo.muzzleOffset,
      };
    }

    _buildCharacterHeadgear3D(headGroup, kind, hairMat, accentMat, accentHex, tier, isUlt) {
      if (kind === "straw_hat") {
        // Iconic Wide-Brimmed Golden Straw Hat + Crimson Ribbon!
        const strawMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.65 });
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(10.2, 10.6, 1.2, 14), strawMat);
        brim.position.y = 3.2;
        brim.castShadow = true;
        const dome = new THREE.Mesh(new THREE.SphereGeometry(5.7, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), strawMat);
        dome.position.y = 3.2;
        const band = new THREE.Mesh(new THREE.CylinderGeometry(5.85, 5.85, 1.6, 12), new THREE.MeshBasicMaterial({ color: 0xdc2626 }));
        band.position.y = 4.2;
        headGroup.add(brim, dome, band);
      } else if (kind === "tricorne") {
        const hatMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6 });
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 9.6, 1.5, 3), hatMat);
        brim.position.y = 3.6;
        const crown = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 5.6, 4.2, 8), hatMat);
        crown.position.y = 5.5;
        const plume = new THREE.Mesh(new THREE.ConeGeometry(2.0, 8, 5), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
        plume.position.set(-2, 7.5, 3);
        plume.rotation.z = 0.6;
        headGroup.add(brim, crown, plume);
      } else if (kind === "super_hair" || kind === "sorcerer" || kind === "spiky") {
        // Dramatic Spiky Anime Warrior Hair!
        const cap = new THREE.Mesh(new THREE.SphereGeometry(5.8, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
        cap.position.set(-0.5, 0.8, 0);
        headGroup.add(cap);
        const tall = kind === "super_hair" ? 10.5 : kind === "sorcerer" ? 8.2 : 7.0;
        const spikes = kind === "super_hair" ? 7 : 5;
        for (let k = 0; k < spikes; k++) {
          const a = (k / spikes) * Math.PI * 2;
          const sp = new THREE.Mesh(new THREE.ConeGeometry(2.3, tall, 5), hairMat);
          sp.position.set(Math.cos(a) * 3.0 - 0.8, 5.2 + (k % 2) * 1.4, Math.sin(a) * 3.2);
          sp.rotation.z = kind === "super_hair" ? 0.22 - Math.cos(a) * 0.35 : 0.45;
          sp.rotation.x = Math.sin(a) * 0.4;
          headGroup.add(sp);
        }
      } else if (kind === "helmet") {
        // Heavy Sci-Fi Marine Helmet Crest + Antenna
        const ridge = new THREE.Mesh(new THREE.BoxGeometry(8.5, 2.4, 3.0), accentMat);
        ridge.position.set(-0.5, 5.2, 0);
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 7.5, 5), this.matSteel);
        ant.position.set(-2.5, 6.8, -4.5);
        headGroup.add(ridge, ant);
      } else if (kind === "psi_crown") {
        // Curved Golden Templar Psi-Crest Crown!
        const crest = new THREE.Mesh(new THREE.TorusGeometry(6.2, 1.3, 6, 14, Math.PI * 1.1), this.matGold);
        crest.rotation.y = Math.PI * 0.5;
        crest.position.set(-1.5, 3.8, 0);
        const fin = new THREE.Mesh(new THREE.ConeGeometry(2.6, 9.5, 4), this.matGold);
        fin.position.set(-2.0, 7.2, 0);
        fin.rotation.z = 0.4;
        headGroup.add(crest, fin);
      } else if (kind === "frost_crown" || kind === "demon_horns" || kind === "horns") {
        // Spiked Ice Crown / Swept Warlord or Demon Horns!
        const hMat = kind === "frost_crown" ? new THREE.MeshBasicMaterial({ color: 0x7dd3fc }) : kind === "demon_horns" ? this.matDarkStone : new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 });
        const crownBand = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 5.8, 2.8, 8), this.matDarkIron);
        crownBand.position.y = 3.5;
        headGroup.add(crownBand);
        const hLen = kind === "demon_horns" || isUlt ? 11.5 : 8.5;
        for (const s of [-1, 1]) {
          const horn = new THREE.Mesh(new THREE.ConeGeometry(1.9, hLen, 5), hMat);
          horn.position.set(0.5, 6.2, s * 5.2);
          horn.rotation.x = s * 0.65;
          horn.rotation.z = -0.25;
          headGroup.add(horn);
        }
        if (kind === "frost_crown") {
          const centerSpire = new THREE.Mesh(new THREE.ConeGeometry(1.6, 7.5, 4), hMat);
          centerSpire.position.set(2.5, 7.2, 0);
          headGroup.add(centerSpire);
        }
      } else if (kind === "shadow_hood") {
        // Dark Shadow Sovereign Hood + Floating Violet Crown Flame!
        const hood = new THREE.Mesh(new THREE.ConeGeometry(7.2, 10.5, 7), hairMat);
        hood.position.set(-1.6, 3.2, 0);
        hood.rotation.z = 0.32;
        const glowFlame = new THREE.Mesh(new THREE.ConeGeometry(2.5, 7.5, 5), new THREE.MeshBasicMaterial({ color: 0xa855f7 }));
        glowFlame.position.set(-1.0, 8.2, 0);
        headGroup.add(hood, glowFlame);
      } else if (kind === "crescent") {
        // Silver Crescent Moon Diadem + Flowing Silver Hair!
        const hairBack = new THREE.Mesh(new THREE.ConeGeometry(5.4, 11, 7), hairMat);
        hairBack.position.set(-4.2, -1.5, 0);
        hairBack.rotation.z = -0.45;
        const moon = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.9, 6, 14, Math.PI * 1.25), this.matGold);
        moon.position.set(1.5, 6.6, 0);
        moon.rotation.y = Math.PI * 0.5;
        moon.rotation.z = -Math.PI * 0.62;
        headGroup.add(hairBack, moon);
      } else if (kind === "tophat") {
        // Golden Tycoon Top Hat + Brass Rim!
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 8.2, 1.1, 12), this.matDarkStone);
        brim.position.y = 4.0;
        const top = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 5.0, 6.8, 12), this.matDarkStone);
        top.position.y = 7.4;
        const band = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 1.8, 12), this.matGold);
        band.position.y = 5.2;
        headGroup.add(brim, top, band);
      } else if (kind === "goggles") {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(5.7, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), hairMat);
        cap.position.y = 0.9;
        const gog = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 7.8), this.matGold);
        gog.position.set(4.4, 2.8, 0);
        headGroup.add(cap, gog);
      } else if (kind === "hero_mask") {
        // Sleek Hero Mask + Twin Winged Temple Fins!
        const cap = new THREE.Mesh(new THREE.SphereGeometry(5.7, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), accentMat);
        cap.position.y = 0.6;
        headGroup.add(cap);
        for (const s of [-1, 1]) {
          const fin = new THREE.Mesh(new THREE.BoxGeometry(4.5, 5.5, 1.0), this.matGold);
          fin.position.set(-0.5, 4.5, s * 5.6);
          fin.rotation.x = s * 0.35;
          headGroup.add(fin);
        }
      } else if (kind === "bio_crest") {
        // Alien Predator Carapace Crest Swept Back
        const crest = new THREE.Mesh(new THREE.ConeGeometry(5.4, 13.5, 6), hairMat);
        crest.position.set(-4.5, 3.8, 0);
        crest.rotation.z = 1.05;
        headGroup.add(crest);
      }
    }

    /** Equip oversized, unmistakable 3D hero weapons onto leftArm & rightArm */
    _equipCharacterWeapon3D(leftArm, rightArm, style, accentMat, accentHex, tier, isUlt) {
      const glowMat = new THREE.MeshBasicMaterial({ color: accentHex });
      const brightBladeMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: accentHex,
        emissiveIntensity: 0.85,
        roughness: 0.15,
        metalness: 0.9,
      });

      if (style === "slash") {
        // Gleaming Katana / Elemental Greatblade (Dual-Wield on T2+/Ult!)
        const makeSword = (len) => {
          const g = new THREE.Group();
          const guard = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 5.2), this.matGold);
          const blade = new THREE.Mesh(new THREE.BoxGeometry(2.2, len, 1.0), brightBladeMat);
          blade.position.y = len * 0.5;
          blade.castShadow = true;
          g.add(guard, blade);
          g.position.set(0.5, -7.8, 0);
          g.rotation.z = -Math.PI * 0.34; // heroic forward-upward katana guard stance!
          return g;
        };
        rightArm.add(makeSword(isUlt ? 24 : 19));
        if (tier >= 2 || isUlt) leftArm.add(makeSword(isUlt ? 21 : 16));
        return { animStyle: "slash", leftBaseZ: 0.85, rightBaseZ: 1.35, muzzleOffset: { x: 16, y: 17, z: 0 } };
      }

      if (style === "ki" || style === "beam") {
        // Two-Handed Energy Palm Blast / Glowing Psi-Gauntlets + Levitating Core Orb!
        for (const arm of [leftArm, rightArm]) {
          const gaunt = new THREE.Mesh(new THREE.SphereGeometry(3.2, 8, 6), glowMat);
          gaunt.position.set(0, -8.2, 0);
          arm.add(gaunt);
        }
        const chargeOrb = new THREE.Mesh(this.geo.sphere, new THREE.MeshBasicMaterial({ color: 0xffffff }));
        chargeOrb.scale.setScalar(isUlt ? 4.4 : 3.2);
        chargeOrb.position.set(0, -10.5, -5.5);
        rightArm.add(chargeOrb);
        return { animStyle: "ki", leftBaseZ: 1.32, rightBaseZ: 1.32, leftBaseY: -0.28, rightBaseY: 0.28, muzzleOffset: { x: 14, y: 16, z: 0 } };
      }

      if (style === "bullet") {
        // Heavy Sci-Fi Pulse Rifle / Twin Vulcan Blasters!
        const gun = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(4.0, 14, 3.6), this.matDarkIron);
        body.position.y = -5.5;
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 12, 8), this.matSteel);
        barrel.position.y = -15.5;
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.3, 4.5, 3.9), glowMat);
        stripe.position.y = -7.0;
        gun.add(body, barrel, stripe);
        gun.position.set(0, -7.2, 0);
        rightArm.add(gun);
        return { animStyle: "gun", leftBaseZ: 1.15, rightBaseZ: 1.48, leftBaseY: -0.35, muzzleOffset: { x: 20, y: 16, z: 4 } };
      }

      if (style === "cannon") {
        // Massive Shoulder Siege Cannon / Naval Rocket Launcher!
        const cannon = new THREE.Group();
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.8, 22, 10), this.matDarkStone);
        tube.position.y = -7.0;
        tube.castShadow = true;
        const muzzleRing = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.85, 6, 12), this.matGold);
        muzzleRing.rotation.x = Math.PI * 0.5;
        muzzleRing.position.y = -17.5;
        cannon.add(tube, muzzleRing);
        cannon.position.set(0, -4.5, 1.5);
        rightArm.add(cannon);
        return { animStyle: "cannon", leftBaseZ: 1.05, rightBaseZ: 1.52, muzzleOffset: { x: 22, y: 18, z: 5 } };
      }

      if (style === "arrow") {
        // Ornate Glowing Longbow in Left Arm (curves forward along -Y, spans vertically along +-X!) + Luminous Arrow!
        const bow = new THREE.Mesh(new THREE.TorusGeometry(9.5, 1.35, 6, 16, Math.PI * 1.05), this.matGold);
        bow.position.set(0, -7.0, 0);
        bow.rotation.z = Math.PI;
        const arrow = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 17, 6), glowMat);
        arrow.position.set(0, -11.5, 0);
        leftArm.add(bow, arrow);
        return { animStyle: "bow", leftBaseZ: 1.52, rightBaseZ: 1.12, rightBaseY: 0.45, muzzleOffset: { x: 18, y: 17, z: -2 } };
      }

      if (style === "glaive") {
        // Giant Spinning Crescent Moon-Glaive / Hero Throwing Shield!
        const disc = new THREE.Mesh(new THREE.TorusGeometry(7.0, 1.4, 6, 16), glowMat);
        disc.rotation.x = Math.PI * 0.5;
        disc.position.set(0, -9.5, 0);
        const hub = new THREE.Mesh(new THREE.SphereGeometry(2.8, 8, 6), this.matGold);
        hub.position.set(0, -9.5, 0);
        rightArm.add(disc, hub);
        return { animStyle: "slash", leftBaseZ: 0.6, rightBaseZ: 1.25, muzzleOffset: { x: 15, y: 16, z: 4 } };
      }

      // Default Magic / Elemental / Thunder / Poison -> Tall Upright Ornate Heroic Mage Staff or Storm Hammer!
      const staff = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 25, 7), this.matGold);
      shaft.position.y = 7.5;
      staff.add(shaft);

      if (style === "lightning") {
        // Crackling Storm Hammer Head held high!
        const head = new THREE.Mesh(new THREE.BoxGeometry(7.2, 6.2, 10.5), this.matSteel);
        head.position.y = 19.5;
        const spark = new THREE.Mesh(this.geo.octa, new THREE.MeshBasicMaterial({ color: 0x7dd3fc }));
        spark.scale.setScalar(4.8);
        spark.position.y = 19.5;
        staff.add(head, spark);
      } else if (style === "fire") {
        const flame = new THREE.Mesh(new THREE.ConeGeometry(4.6, 11.5, 6), new THREE.MeshBasicMaterial({ color: 0xf97316 }));
        flame.position.y = 22.0;
        const inner = new THREE.Mesh(new THREE.ConeGeometry(2.5, 7.2, 5), new THREE.MeshBasicMaterial({ color: 0xfef08a }));
        inner.position.y = 21.0;
        staff.add(flame, inner);
      } else if (style === "frost") {
        const ice = new THREE.Mesh(new THREE.OctahedronGeometry(5.0, 0), new THREE.MeshBasicMaterial({ color: 0xbae6fd }));
        ice.scale.set(0.85, 1.8, 0.85);
        ice.position.y = 21.5;
        staff.add(ice);
      } else {
        const orb = new THREE.Mesh(this.geo.sphere, glowMat);
        orb.scale.setScalar(4.4);
        orb.position.y = 21.0;
        staff.add(orb);
      }
      // Angle staff upright (+X in arm space = +Y vertical in world space!)
      staff.position.set(0, -7.2, 0);
      staff.rotation.z = -Math.PI * 0.44;
      rightArm.add(staff);
      return { animStyle: "cast", leftBaseZ: 0.72, rightBaseZ: 1.24, muzzleOffset: { x: 14, y: 26, z: 6 } };
    }

    // =========================================================================
    // HD-2D Retro Pixel-Art Enemy Monster Sprites (12 Matching RPG Archetypes!)
    // =========================================================================
    _pickCreepSpriteKey(c) {
      if (c.bonus) return "creep_goblin";
      const tr = c.traits || [];
      if (tr.includes("final_boss")) return "creep_final";
      if (tr.includes("boss")) return tr.includes("air") ? "creep_dragon_boss" : "creep_boss";
      if (tr.includes("air")) return "creep_flyer";
      if (tr.includes("magic_immune")) return "creep_immune";
      if (c.armor_type === "fortified") return "creep_tank";
      if (tr.includes("evasion")) return "creep_phantom";
      if (tr.includes("regen")) return "creep_troll";
      if (tr.includes("fast")) return "creep_wolf";
      if (c.armor_type === "heavy" || c.armor_type === "medium") return "creep_knight";
      return "creep_grunt";
    }

    _createCreep3D(c) {
      const root = new THREE.Group();
      const isFinal = c.traits.includes("final_boss");
      const isBoss = c.traits.includes("boss") || isFinal;
      const isAir = c.traits.includes("air");
      const isImmune = c.traits.includes("magic_immune");
      const isSwarm = c.traits.includes("swarm");

      const spriteKey = this._pickCreepSpriteKey(c);
      const spriteSize = isFinal ? 78 : isBoss ? 62 : c.bonus ? 44 : isSwarm ? 31 : 39;

      // Ground contact shadow beneath monster boots (or beneath flying monster)
      const shadowDisk = new THREE.Mesh(
        new THREE.CircleGeometry(isBoss ? 15 : isSwarm ? 7 : 10, 14),
        new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: isAir ? 0.30 : 0.48 })
      );
      shadowDisk.rotation.x = -Math.PI * 0.5;
      shadowDisk.position.y = 0.6;
      root.add(shadowDisk);

      // Boss glowing crimson/gold ground aura ring
      if (isBoss || c.bonus) {
        const aura = new THREE.Mesh(
          new THREE.RingGeometry(isFinal ? 20 : 14, isFinal ? 24 : 17.5, 28),
          new THREE.MeshBasicMaterial({
            color: c.bonus || isFinal ? 0xfacc15 : 0xef4444,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.85,
          })
        );
        aura.rotation.x = -Math.PI * 0.5;
        aura.position.y = 0.9;
        root.add(aura);
      }

      // HD-2D Billboard Holder for Pixel-Art Monster Sprite!
      const bodyGroup = new THREE.Group();
      root.add(bodyGroup);
      const tiltGroup = new THREE.Group();
      tiltGroup.rotation.x = -0.58;
      bodyGroup.add(tiltGroup);

      const bodyMat = new THREE.MeshBasicMaterial({
        map: this._getWorldSpriteTexture(spriteKey),
        color: 0xffffff,
        transparent: true,
        alphaTest: 0.16,
        side: THREE.DoubleSide,
      });
      const spriteMesh = new THREE.Mesh(this.geo.plane1, bodyMat);
      spriteMesh.position.y = spriteSize * 0.48;
      spriteMesh.scale.set(spriteSize, spriteSize, 1);
      tiltGroup.add(spriteMesh);

      // Crisp white hit-flash overlay sprite (blinks cleanly on impact!)
      const flashMat = new THREE.MeshBasicMaterial({
        map: this._getWorldSpriteTexture(spriteKey),
        color: 0xffffff,
        transparent: true,
        opacity: 0.0,
        alphaTest: 0.18,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const flashMesh = new THREE.Mesh(this.geo.plane1, flashMat);
      flashMesh.position.set(0, spriteSize * 0.48, 0.4);
      flashMesh.scale.set(spriteSize * 1.04, spriteSize * 1.04, 1);
      flashMesh.visible = false;
      tiltGroup.add(flashMesh);

      // Magic Immune violet translucent rune ring
      if (isImmune) {
        const dome = new THREE.Mesh(
          new THREE.RingGeometry(isBoss ? 16 : 11, isBoss ? 19 : 13.5, 20),
          new THREE.MeshBasicMaterial({ color: 0xc084fc, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
        );
        dome.rotation.x = -Math.PI * 0.5;
        dome.position.y = 1.1;
        root.add(dome);
      }

      // 3D Status VFX attached to creep (toggled on/off cleanly!)
      const slowMesh = new THREE.Mesh(
        new THREE.RingGeometry(isBoss ? 15 : 10, isBoss ? 18 : 12.5, 18),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
      );
      slowMesh.rotation.x = -Math.PI * 0.5;
      slowMesh.position.y = 1.25;
      slowMesh.visible = false;
      root.add(slowMesh);

      const shredRing = new THREE.Mesh(
        new THREE.RingGeometry(isBoss ? 18 : 12.5, isBoss ? 21 : 15, 18),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.88, side: THREE.DoubleSide })
      );
      shredRing.rotation.x = -Math.PI * 0.5;
      shredRing.position.y = 1.5;
      shredRing.visible = false;
      root.add(shredRing);

      const stunGroup = new THREE.Group();
      stunGroup.position.y = isFinal ? 72 : isBoss ? 58 : 38;
      const starMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        const st = new THREE.Mesh(this.geo.octa, starMat);
        st.scale.setScalar(2.4);
        st.position.set(Math.cos(a) * 9, 0, Math.sin(a) * 9);
        stunGroup.add(st);
      }
      stunGroup.visible = false;
      root.add(stunGroup);

      return {
        group: root,
        bodyGroup,
        tiltGroup,
        spriteMesh,
        flashMesh,
        flashMat,
        bodyMat,
        spriteSize,
        faceSign: 1,
        hitFlash: 0,
        slowMesh,
        shredRing,
        stunGroup,
        isAir,
        isBoss,
        isFinal,
      };
    }

    /** Build a thick volumetric 3D beam cylinder between two 3D points (fixes WebGL 1px line limit!) */
    _createVolumetricSegment(p1, p2, radius, colorHex, opacity = 0.92) {
      this._dirVec.subVectors(p2, p1);
      const len = Math.max(1, this._dirVec.length());
      this._midVec.addVectors(p1, p2).multiplyScalar(0.5);
      this._dirVec.normalize();
      this._quat.setFromUnitVectors(this._upVec, this._dirVec);

      const group = new THREE.Group();
      group.position.copy(this._midVec);
      group.quaternion.copy(this._quat);

      const outer = new THREE.Mesh(
        this.geo.cyl8,
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: opacity * 0.55 })
      );
      outer.scale.set(radius * 2.1, len, radius * 2.1);

      const core = new THREE.Mesh(
        this.geo.cyl8,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity })
      );
      core.scale.set(radius * 0.85, len, radius * 0.85);

      group.add(outer, core);
      return group;
    }

    /** Expanding flat 3D ground shockwave torus ring for juicy impacts! */
    _spawnShockwaveRing(x, y, z, maxR, colorHex, dur = 0.34) {
      if (this.shockwaves.length > 50) return;
      const ring = new THREE.Mesh(
        this.geo.torus,
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.92 })
      );
      ring.rotation.x = Math.PI * 0.5;
      ring.position.set(x, y, z);
      ring.scale.setScalar(4);
      this.fxGroup.add(ring);
      this.shockwaves.push({ mesh: ring, maxR, t: 0, dur });
    }

    _disposeFxMesh(obj) {
      if (!obj) return;
      this.fxGroup.remove(obj);
      obj.traverse((node) => {
        if (node.material && node.material.dispose) node.material.dispose();
      });
    }

    // =========================================================================
    // High-Impact Volumetric 3D Projectiles, Slashes, Lightning & Shockwaves!
    // =========================================================================
    ingestFx(fxList, speed, paused) {
      this.lastSnapTime = performance.now();
      this.simSpeed = speed || 1.0;
      this.paused = !!paused;
      if (!fxList || !fxList.length) return;

      for (const ev of fxList) {
        if (ev.kind === "proj") {
          const col = new THREE.Color(ev.color || "#38bdf8").getHex();
          const tRec = ev.tid ? this.towerMeshes.get(ev.tid) : null;
          const startY = tRec ? TERRACE_H + (tRec.weaponY || 22) : 34;
          const p1 = new THREE.Vector3(ev.x1, startY, ev.y1);
          const p2 = new THREE.Vector3(ev.x2, 14, ev.y2);

          if (tRec) tRec.recoil = 1.0;

          // Trigger bright white hit-flash on struck 3D creep!
          if (ev.cid) {
            const cRec = this.creepMeshes.get(ev.cid);
            if (cRec) cRec.hitFlash = 0.085;
          }

          if (ev.style === "beam" || ev.style === "lightning") {
            // Thick Volumetric 3D Laser / Plasma Beam!
            if (this.projectiles.length < 110) {
              const rad = ev.crit ? 3.2 : 1.9;
              const beam = this._createVolumetricSegment(p1, p2, rad, ev.crit ? 0xfacc15 : col, 0.96);
              this.fxGroup.add(beam);
              this.projectiles.push({ mesh: beam, isBeam: true, t: 0, dur: 0.19 });
            }
            this._spawnShockwaveRing(ev.x2, 8, ev.y2, ev.crit ? 36 : 22, ev.crit ? 0xfacc15 : col, 0.24);
            this._spawn3DBurst(ev.x2, 16, ev.y2, col, 5, 80);
          } else if (ev.style === "slash") {
            // Sweeping Glowing 3D Sword-Slash Crescent Arc right across the target!
            if (this.slashes.length < 45) {
              const slashMesh = new THREE.Mesh(
                this.geo.slashArc,
                new THREE.MeshBasicMaterial({ color: ev.crit ? 0xfef08a : col, transparent: true, opacity: 0.96 })
              );
              const baseR = ev.crit ? 22 : 16;
              slashMesh.position.set(ev.x2, 16, ev.y2);
              slashMesh.rotation.x = Math.PI * 0.35 + (Math.random() - 0.5) * 0.6;
              slashMesh.rotation.z = Math.atan2(ev.y2 - ev.y1, ev.x2 - ev.x1) - 1.2;
              slashMesh.scale.setScalar(baseR);
              this.fxGroup.add(slashMesh);
              this.slashes.push({ mesh: slashMesh, baseR, t: 0, dur: 0.22 });
            }
            this._spawn3DBurst(ev.x2, 16, ev.y2, ev.crit ? 0xfacc15 : col, 6, 95);
          } else if (this.projectiles.length < 110) {
            // Stretched Glowing 3D Bolt / Ki Sphere / Fiery Mortar Shell + Luminous Tracer Streak!
            const g = new THREE.Group();
            const isKi = ev.style === "ki";
            const isCannon = ev.style === "cannon";
            const sz = isKi ? 8.2 : isCannon ? 6.4 : ev.crit ? 5.2 : 4.0;

            const outer = new THREE.Mesh(
              ev.style === "glaive" ? this.geo.torus : this.geo.sphere,
              new THREE.MeshBasicMaterial({ color: ev.crit ? 0xfef08a : col, transparent: true, opacity: 0.9 })
            );
            outer.scale.set(sz, sz, isCannon || isKi || ev.style === "glaive" ? sz : sz * 2.8);
            const core = new THREE.Mesh(this.geo.sphere, new THREE.MeshBasicMaterial({ color: 0xffffff }));
            core.scale.setScalar(sz * 0.56);
            g.add(outer, core);
            g.position.copy(p1);
            g.lookAt(p2);
            this.fxGroup.add(g);

            this.projectiles.push({
              mesh: g,
              p1,
              p2,
              arc: isCannon ? 64 : isKi ? 24 : 10,
              spin: ev.style === "glaive",
              t: 0,
              dur: isCannon ? 0.26 : isKi ? 0.24 : 0.18,
            });
            // Crisp volumetric tracer streak & impact spark on every shot so combat pops visually!
            const tracer = this._createVolumetricSegment(p1, p2, isKi ? 1.8 : 1.05, ev.crit ? 0xfef08a : col, 0.52);
            this.fxGroup.add(tracer);
            this.projectiles.push({ mesh: tracer, isBeam: true, t: 0, dur: 0.13 });
            this._spawn3DBurst(ev.x2, 15, ev.y2, ev.crit ? 0xfacc15 : col, isKi || isCannon ? 6 : 3, 85);
            if (isKi || isCannon) {
              this._spawnShockwaveRing(ev.x2, 5, ev.y2, isKi ? 32 : 24, col, 0.25);
            }
          }

          if (ev.splash > 0) {
            if (this.explosions.length < 50) {
              const dome = new THREE.Mesh(
                this.geo.sphere,
                new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.44 })
              );
              dome.position.set(ev.x2, 10, ev.y2);
              this.fxGroup.add(dome);
              this.explosions.push({ mesh: dome, maxR: ev.splash * 0.68, t: 0, dur: 0.34 });
            }
            this._spawnShockwaveRing(ev.x2, 4, ev.y2, ev.splash * 0.85, col, 0.36);
            this._spawn3DBurst(ev.x2, 14, ev.y2, col, 10, 115);

            this.flashLight.color.setHex(col);
            this.flashLight.position.set(ev.x2, 38, ev.y2);
            this.flashLight.intensity = 3.2;
          }
          if (ev.crit) {
            this._spawnShockwaveRing(ev.x2, 6, ev.y2, 42, 0xfacc15, 0.30);
            this._spawn3DBurst(ev.x2, 18, ev.y2, 0xfacc15, 9, 110);
            this.shakeTime = Math.max(this.shakeTime, 0.10);
            this.shakeAmp = Math.max(this.shakeAmp, 4.5);
          }
          if (window.SoundEngine) window.SoundEngine.playShot(ev.style, ev.crit);
        } else if (ev.kind === "chain" && ev.points && ev.points.length >= 2) {
          // Volumetric Jagged 3D Chain Lightning Segments!
          const col = new THREE.Color(ev.color || "#38bdf8").getHex();
          const boltGroup = new THREE.Group();
          for (let j = 0; j < ev.points.length - 1; j++) {
            const a = new THREE.Vector3(ev.points[j][0], 18, ev.points[j][1]);
            const b = new THREE.Vector3(ev.points[j + 1][0], 18, ev.points[j + 1][1]);
            const mid = new THREE.Vector3(
              (a.x + b.x) * 0.5 + (Math.random() - 0.5) * 20,
              26 + Math.random() * 14,
              (a.z + b.z) * 0.5 + (Math.random() - 0.5) * 20
            );
            boltGroup.add(this._createVolumetricSegment(a, mid, 1.7, col, 0.96));
            boltGroup.add(this._createVolumetricSegment(mid, b, 1.7, col, 0.96));
            this._spawn3DBurst(b.x, 18, b.z, col, 3, 65);
          }
          this.fxGroup.add(boltGroup);
          this.chains.push({ mesh: boltGroup, t: 0, dur: 0.24 });
        } else if (ev.kind === "upgrade") {
          const col = new THREE.Color(ev.color || "#facc15").getHex();
          this._spawnShockwaveRing(ev.x, TERRACE_H + 4, ev.y, 48, col, 0.42);
          this._spawn3DBurst(ev.x, TERRACE_H + 22, ev.y, 0xfacc15, 16, 125);
          this.flashLight.color.setHex(col);
          this.flashLight.position.set(ev.x, 48, ev.y);
          this.flashLight.intensity = 3.2;
        } else if (ev.kind === "gold" || ev.kind === "crit" || ev.kind === "text" || ev.kind === "leak") {
          this.floats.push({
            wx: ev.x + (Math.random() - 0.5) * 14,
            wy: ev.kind === "crit" ? 30 : 22,
            wz: ev.y,
            text: ev.text,
            color: ev.color,
            big: ev.kind === "crit" || ev.kind === "leak",
            t: 0,
            dur: ev.kind === "crit" ? 0.72 : 0.88,
          });
          if (ev.kind === "gold") {
            this._spawn3DBurst(ev.x, 14, ev.y, 0xfacc15, 5, 75);
          } else if (ev.kind === "leak") {
            this.leakFlash = 0.5;
            this.shakeTime = 0.22;
            this.shakeAmp = 8.5;
            if (window.SoundEngine) window.SoundEngine.playLeak();
          }
        }
      }
    }

    _spawn3DBurst(x, y, z, colorHex, count, speed) {
      if (this.particles.length > 160) return;
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(this.geo.octa, mat.clone());
        m.scale.setScalar(1.8 + Math.random() * 1.8);
        m.position.set(x, y, z);
        this.fxGroup.add(m);
        const a = Math.random() * Math.PI * 2;
        const spd = speed * (0.35 + Math.random() * 0.7);
        this.particles.push({
          mesh: m,
          vx: Math.cos(a) * spd,
          vy: 35 + Math.random() * 65,
          vz: Math.sin(a) * spd,
          t: 0,
          dur: 0.32 + Math.random() * 0.24,
        });
      }
    }

    clearFx() {
      for (const obj of [...this.projectiles, ...this.explosions, ...this.shockwaves, ...this.slashes, ...this.chains, ...this.particles]) {
        this._disposeFxMesh(obj.mesh);
      }
      this.projectiles.length = 0;
      this.explosions.length = 0;
      this.shockwaves.length = 0;
      this.slashes.length = 0;
      this.chains.length = 0;
      this.particles.length = 0;
      this.floats.length = 0;
      for (const rec of this.towerMeshes.values()) this.scene.remove(rec.group);
      this.towerMeshes.clear();
      for (const rec of this.creepMeshes.values()) this.scene.remove(rec.group);
      this.creepMeshes.clear();
    }

    // =========================================================================
    // Main 60 FPS Render Loop (3D WebGL2 Scene + Synced 2D Tactical Overlay)
    // =========================================================================
    render(lane, uiState, dtSec) {
      const now = performance.now();

      // Update camera shake
      if (this.shakeTime > 0) {
        this.shakeTime = Math.max(0, this.shakeTime - dtSec);
        this._updateCamera();
      }

      // Animate torches, portals, crossroads, snow, and explosion flash decay
      if (this.flashLight.intensity > 0.02) {
        this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dtSec * 12);
      }
      // Orient all HD-2D Pixel-Art Map Scenery Props (pines, watchtowers, portals, altar, braziers) toward camera!
      const camPos = this.camera.position;
      for (const pb of this.propBillboards) {
        pb.holder.rotation.y = Math.atan2(camPos.x - pb.x, camPos.z - pb.z);
        pb.tilt.rotation.x = -this.camPitch * 0.56;
      }
      for (const t of this.torchLights) {
        const fl = 1 + 0.14 * Math.sin(now * 0.015 + t.phase);
        t.light.intensity = 1.45 * fl;
        if (!t.isSprite) t.flame.scale.set(1, fl, 1);
      }
      for (const p of this.portalObjects) {
        if (p.kind === "spawn") {
          p.light.intensity = 2.1 + 0.5 * Math.sin(now * 0.008);
        } else {
          p.mesh.position.y = (p.baseY || 37) + Math.sin(now * 0.004) * 2.6;
          if (p.halo) p.halo.rotation.z = -now * 0.0025;
        }
      }
      for (const cr of this.crossroadRings) {
        cr.material.opacity = 0.45 + 0.25 * Math.sin(now * 0.004);
      }
      this._updateSnow(dtSec);

      // Sync 3D Towers, Creeps & Helpers
      let hoveredCreep = null;
      if (lane) {
        this._syncTowers3D(lane, dtSec, now);
        hoveredCreep = this._syncCreeps3D(lane, uiState, now);
        this._syncHelpers3D(lane, uiState);
      } else {
        this.hoverBox.visible = false;
        this.rangeCircle.visible = false;
        this.rangeDisk.visible = false;
        this.auraCircle.visible = false;
        this.selectRing.visible = false;
      }

      // Update 3D FX
      this._update3DFx(dtSec);

      // 1. Render Full 3D PBR Scene!
      this.renderer.render(this.scene, this.camera);

      // 2. Render Crisp High-DPI 2D Overlay (HP Bars, Floating Crit/Gold, Coverage Badge, Tooltip!)
      this._renderHudOverlay(lane, uiState, hoveredCreep, dtSec, now);
    }

    _updateSnow(dt) {
      if (!this.snowPoints) return;
      const pos = this.snowPoints.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) - 24 * dt;
        let x = pos.getX(i) + 9 * dt;
        if (y < 0) {
          y = 260;
          x = Math.random() * 1240 - 140;
        }
        pos.setXYZ(i, x, y, pos.getZ(i));
      }
      pos.needsUpdate = true;
    }

    _syncTowers3D(lane, dt, now) {
      const seen = new Set();
      for (const t of lane.towers) {
        seen.add(t.id);
        const sig = `${t.bp_id}|${t.tier}|${t.mastery}`;
        let rec = this.towerMeshes.get(t.id);
        if (!rec || rec.sig !== sig) {
          if (rec) this.scene.remove(rec.group);
          rec = this._createTower3D(t);
          rec.sig = sig;
          this.scene.add(rec.group);
          this.towerMeshes.set(t.id, rec);
        }
        // HD-2D Billboard Facing + Dynamic Pitch Alignment + Directional Left/Right Flip + Idle & Attack Juice!
        const camPos = this.camera.position;
        const yaw = Math.atan2(camPos.x - t.x, camPos.z - t.y);
        rec.billboard.rotation.y = yaw;
        if (rec.tiltGroup) rec.tiltGroup.rotation.x = -this.camPitch * 0.62;

        // Flip pixel-art character smoothly left or right to face the target creep!
        const ang = t.angle || 0;
        const screenRightDot = Math.cos(ang) * Math.cos(yaw) - Math.sin(ang) * Math.sin(yaw);
        if (screenRightDot < -0.08) rec.faceSign = -1;
        else if (screenRightDot > 0.08) rec.faceSign = 1;
        const faceSign = rec.faceSign || 1;

        const sz = rec.spriteSize || 44;
        const phase = now * 0.0055 + t.id * 1.37;
        const idleBreath = Math.sin(phase) * 0.032; // classic subtle retro RPG sprite breathing!

        if (rec.recoil > 0) {
          rec.recoil = Math.max(0, rec.recoil - dt * 7.2);
          const p = 1 - rec.recoil;
          const wave = Math.sin(p * Math.PI);
          const isGun = rec.animStyle === "gun";

          // Forward lunge for swords/ki/casters, crisp recoil kickback for guns/cannons/bows!
          const dist = isGun ? -wave * 3.4 : wave * 6.2;
          rec.billboard.position.x = Math.cos(ang) * dist;
          rec.billboard.position.z = Math.sin(ang) * dist;

          // Expressive squash-and-stretch + lean tilt!
          const sx = sz * (1 + wave * (isGun ? 0.08 : 0.16)) * faceSign;
          const sy = sz * (1 - wave * 0.07 + idleBreath);
          rec.spriteMesh.scale.set(sx, sy, 1);
          rec.spriteMesh.position.y = sy * 0.48 + (isGun ? 0 : wave * 3.2);
          rec.spritePivot.rotation.z = isGun ? faceSign * wave * 0.14 : -faceSign * wave * 0.24;

          if (rec.muzzleFlash) {
            rec.muzzleFlash.position.x = faceSign * sz * 0.38;
            rec.muzzleFlash.visible = rec.recoil > 0.34;
            rec.muzzleFlash.scale.setScalar(0.75 + rec.recoil * 0.78);
            rec.muzzleFlash.rotation.z = now * 0.04;
          }
        } else {
          rec.billboard.position.x = 0;
          rec.billboard.position.z = 0;
          const sy = sz * (1 + idleBreath);
          rec.spriteMesh.scale.set(sz * faceSign, sy, 1);
          rec.spriteMesh.position.y = sy * 0.48;
          rec.spritePivot.rotation.z = 0;
          if (rec.muzzleFlash) rec.muzzleFlash.visible = false;
        }
        // Animate faction-specific pedestal sculptures (orbiting spheres, gears, floating crystals!)
        for (const ap of rec.animParts || []) {
          if (ap.kind === "spinY") ap.mesh.rotation.y += dt * ap.speed;
          else if (ap.kind === "bob") ap.mesh.position.y = ap.baseY + Math.sin(now * 0.005 + t.id) * ap.amp;
        }
        if (t.mastery > 0) rec.masteryGroup.rotation.y = now * 0.0025;
        if (rec.ultHalo) rec.ultHalo.rotation.z = now * 0.002;
      }
      for (const [tid, rec] of this.towerMeshes.entries()) {
        if (!seen.has(tid)) {
          this.scene.remove(rec.group);
          this.towerMeshes.delete(tid);
        }
      }
    }

    _syncCreeps3D(lane, uiState, now) {
      const elapsedSinceSnap = this.paused ? 0 : Math.min(0.14, (now - this.lastSnapTime) / 1000) * this.simSpeed;
      const seen = new Set();
      let hovered = null;
      let bestDist = 30;

      for (const c of lane.creeps) {
        seen.add(c.id);
        let rec = this.creepMeshes.get(c.id);
        if (!rec) {
          rec = this._createCreep3D(c);
          this.scene.add(rec.group);
          this.creepMeshes.set(c.id, rec);
        }
        const interpDist = c.stun ? c.dist : c.dist + c.spd * elapsedSinceSnap;
        const [ix, iz, ang] = this.poseAlongPath(interpDist);
        c._rx = ix;
        c._ry = iz;
        const baseY = rec.isAir ? 36 + Math.sin(now * 0.008 + c.id) * 4.5 : 0;
        const bob = rec.isAir || c.stun ? 0 : Math.abs(Math.sin(now * 0.016 + c.id)) * 3.2;

        // HD-2D Billboard Facing + Directional Left/Right Marching Flip!
        const camPos = this.camera.position;
        const yaw = Math.atan2(camPos.x - ix, camPos.z - iz);
        rec.group.position.set(ix, 0, iz);
        rec.bodyGroup.position.y = baseY + bob;
        rec.bodyGroup.rotation.y = yaw;
        if (rec.tiltGroup) rec.tiltGroup.rotation.x = -this.camPitch * 0.60;

        const screenRightDot = Math.cos(ang) * Math.cos(yaw) - Math.sin(ang) * Math.sin(yaw);
        if (screenRightDot < -0.08) rec.faceSign = -1;
        else if (screenRightDot > 0.08) rec.faceSign = 1;
        const faceSign = rec.faceSign || 1;
        const sz = rec.spriteSize || 38;
        const hopSquash = c.stun ? 1.0 : 1 + Math.sin(now * 0.016 + c.id) * 0.04;
        rec.spriteMesh.scale.set(sz * faceSign, sz * hopSquash, 1);
        rec.spriteMesh.position.y = sz * hopSquash * 0.48;

        // White tactile hit-flash + icy slow tint on HD-2D pixel-art monsters!
        if (rec.hitFlash > 0) {
          rec.hitFlash = Math.max(0, rec.hitFlash - 0.016);
          rec.flashMesh.visible = rec.hitFlash > 0;
          rec.flashMesh.scale.set(sz * 1.06 * faceSign, sz * 1.06 * hopSquash, 1);
          rec.flashMesh.position.y = sz * hopSquash * 0.48;
          rec.flashMat.opacity = Math.min(0.92, rec.hitFlash * 11);
        } else if (rec.flashMesh) {
          rec.flashMesh.visible = false;
        }
        rec.bodyMat.color.setHex(c.slow ? 0x7dd3fc : 0xffffff);

        rec.slowMesh.visible = !!c.slow;
        rec.shredRing.visible = !!c.shred;
        rec.stunGroup.visible = !!c.stun;
        if (c.stun) rec.stunGroup.rotation.y = now * 0.008;

        // Project 3D center for crisp 2D HP bars & mouse hover detection!
        const headY = baseY + sz * 0.94;
        const [sx, sy] = this.projectToScreen(ix, headY, iz);
        const [cx2, cy2] = this.projectToScreen(ix, baseY + sz * 0.45, iz);
        c._sx = sx;
        c._sy = sy;
        c._cx = cx2;
        c._cy = cy2;

        if (uiState.hoverScreen) {
          const d = Math.hypot(uiState.hoverScreen.x - cx2, uiState.hoverScreen.y - cy2);
          if (d < bestDist) {
            bestDist = d;
            hovered = c;
          }
        }
      }

      for (const [cid, rec] of this.creepMeshes.entries()) {
        if (!seen.has(cid)) {
          this.scene.remove(rec.group);
          this.creepMeshes.delete(cid);
        }
      }
      return hovered;
    }

    _syncHelpers3D(lane, uiState) {
      const ts = this.tileSize;
      // Build ghost tile + range ring
      if (uiState.isOwnLane && uiState.buildBlueprint && uiState.hoverTile) {
        const bp = uiState.buildBlueprint;
        const { col, row } = uiState.hoverTile;
        const occupied = lane.towers.some((t) => t.col === col && t.row === row);
        const valid = this.isBuildable(col, row) && !occupied && lane.gold >= bp.cost && lane.lumber >= bp.lumber_cost;
        const cx = col * ts + ts * 0.5;
        const cz = row * ts + ts * 0.5;

        this.hoverBox.visible = col >= 0 && col < this.cols && row >= 0 && row < this.rows;
        this.hoverBox.position.set(cx, TERRACE_H + 2, cz);
        this.hoverBox.material.color.setHex(valid ? 0x4ade80 : 0xef4444);

        this.rangeCircle.visible = this.hoverBox.visible;
        this.rangeCircle.position.set(cx, TERRACE_H + 2.5, cz);
        this.rangeCircle.scale.setScalar(bp.range);
        this.rangeCircle.material.color.setHex(valid ? 0x7dd3fc : 0xf87171);

        this.rangeDisk.visible = this.hoverBox.visible;
        this.rangeDisk.position.set(cx, TERRACE_H + 2.1, cz);
        this.rangeDisk.scale.setScalar(bp.range);
        this.rangeDisk.material.color.setHex(valid ? 0x38bdf8 : 0xef4444);

        if (bp.ability && bp.ability.aura_range) {
          this.auraCircle.visible = this.hoverBox.visible;
          this.auraCircle.position.set(cx, TERRACE_H + 2.6, cz);
          this.auraCircle.scale.setScalar(bp.ability.aura_range);
        } else {
          this.auraCircle.visible = false;
        }
        this.selectRing.visible = false;
        return;
      }

      this.hoverBox.visible = false;

      // Selected tower range & aura circle
      const sel = uiState.selectedTowerId ? lane.towers.find((t) => t.id === uiState.selectedTowerId) : null;
      if (sel) {
        this.selectRing.visible = true;
        this.selectRing.position.set(sel.x, TERRACE_H + 1.8, sel.y);

        this.rangeCircle.visible = true;
        this.rangeCircle.position.set(sel.x, TERRACE_H + 2.2, sel.y);
        this.rangeCircle.scale.setScalar(sel.range);
        this.rangeCircle.material.color.setHex(0xfacc15);

        this.rangeDisk.visible = true;
        this.rangeDisk.position.set(sel.x, TERRACE_H + 1.9, sel.y);
        this.rangeDisk.scale.setScalar(sel.range);
        this.rangeDisk.material.color.setHex(0xfacc15);

        if (sel.ability && sel.ability.aura_range) {
          this.auraCircle.visible = true;
          this.auraCircle.position.set(sel.x, TERRACE_H + 2.3, sel.y);
          this.auraCircle.scale.setScalar(sel.ability.aura_range);
        } else {
          this.auraCircle.visible = false;
        }
      } else {
        this.selectRing.visible = false;
        this.rangeCircle.visible = false;
        this.rangeDisk.visible = false;
        this.auraCircle.visible = false;
      }
    }

    _update3DFx(dt) {
      // Projectiles & Volumetric Beams
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const pr = this.projectiles[i];
        pr.t += dt;
        if (pr.t >= pr.dur) {
          this._disposeFxMesh(pr.mesh);
          this.projectiles.splice(i, 1);
          continue;
        }
        const p = pr.t / pr.dur;
        if (pr.isBeam) {
          const fade = 1 - p;
          pr.mesh.children.forEach((ch, idx) => {
            if (ch.material) ch.material.opacity = fade * (idx === 0 ? 0.55 : 0.96);
          });
          pr.mesh.scale.set(1 + p * 0.4, 1, 1 + p * 0.4);
        } else {
          pr.mesh.position.lerpVectors(pr.p1, pr.p2, p);
          pr.mesh.position.y += Math.sin(p * Math.PI) * pr.arc;
          if (pr.spin) pr.mesh.rotation.y += dt * 18;
        }
      }
      // Explosions
      for (let i = this.explosions.length - 1; i >= 0; i--) {
        const e = this.explosions[i];
        e.t += dt;
        if (e.t >= e.dur) {
          this._disposeFxMesh(e.mesh);
          this.explosions.splice(i, 1);
          continue;
        }
        const p = e.t / e.dur;
        e.mesh.scale.setScalar(Math.max(1, e.maxR * (0.2 + 0.8 * p)));
        e.mesh.material.opacity = 0.44 * (1 - p);
      }
      // Expanding 3D Shockwave Rings
      for (let i = this.shockwaves.length - 1; i >= 0; i--) {
        const sw = this.shockwaves[i];
        sw.t += dt;
        if (sw.t >= sw.dur) {
          this._disposeFxMesh(sw.mesh);
          this.shockwaves.splice(i, 1);
          continue;
        }
        const p = sw.t / sw.dur;
        sw.mesh.scale.setScalar(4 + sw.maxR * p);
        sw.mesh.material.opacity = 0.92 * (1 - p);
      }
      // Sweeping 3D Sword-Slash Arcs
      for (let i = this.slashes.length - 1; i >= 0; i--) {
        const sl = this.slashes[i];
        sl.t += dt;
        if (sl.t >= sl.dur) {
          this._disposeFxMesh(sl.mesh);
          this.slashes.splice(i, 1);
          continue;
        }
        const p = sl.t / sl.dur;
        sl.mesh.rotation.z += dt * 16;
        sl.mesh.scale.setScalar((sl.baseR || 18) * (0.8 + p * 0.9));
        sl.mesh.material.opacity = 0.96 * (1 - p);
      }
      // Volumetric Chain Lightning
      for (let i = this.chains.length - 1; i >= 0; i--) {
        const ch = this.chains[i];
        ch.t += dt;
        if (ch.t >= ch.dur) {
          this._disposeFxMesh(ch.mesh);
          this.chains.splice(i, 1);
          continue;
        }
        const fade = 1 - ch.t / ch.dur;
        ch.mesh.traverse((node) => {
          if (node.material) node.material.opacity = fade * 0.85;
        });
      }
      // 3D Spark/Gold Particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.t += dt;
        if (pt.t >= pt.dur) {
          this._disposeFxMesh(pt.mesh);
          this.particles.splice(i, 1);
          continue;
        }
        pt.vy -= 190 * dt;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y = Math.max(1, pt.mesh.position.y + pt.vy * dt);
        pt.mesh.position.z += pt.vz * dt;
        const a = 1 - pt.t / pt.dur;
        pt.mesh.material.opacity = a;
        pt.mesh.scale.setScalar(Math.max(0.2, 2.7 * a));
      }
    }

    // =========================================================================
    // Crisp High-DPI 2D Overlay Projected over the 3D Scene
    // =========================================================================
    _renderHudOverlay(lane, uiState, hoveredCreep, dtSec, now) {
      const ctx = this.hudCtx;
      const dpr = this.hudDpr || 1;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, this.viewW, this.viewH);

      if (!lane) {
        ctx.restore();
        return;
      }

      // 1. Tower Tier / Mastery tiny crisp badges
      for (const t of lane.towers) {
        const badge = t.mastery > 0 ? `+${t.mastery}` : t.tier >= 2 ? ["", "II", "III"][t.tier - 1] : "";
        if (!badge && !t.is_ultimate) continue;
        const [sx, sy] = this.projectToScreen(t.x, TERRACE_H + 3, t.y + 14);
        ctx.fillStyle = t.mastery > 0 ? "#9333ea" : t.is_ultimate ? "#d97706" : t.tier === 3 ? "#ca8a04" : "#1d4ed8";
        ctx.beginPath();
        ctx.roundRect(sx - 10, sy - 6, 20, 12, 3);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.font = "bold 8.5px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(t.is_ultimate && !badge ? "★" : badge, sx, sy + 0.5);
      }

      // 2. Creep Overhead Warcraft III HP Bars + Focus Crosshair
      for (const c of lane.creeps) {
        if (c._sx === undefined) continue;
        const isFinal = c.traits.includes("final_boss");
        const isBoss = c.traits.includes("boss") || isFinal;
        const barW = isFinal ? 56 : isBoss ? 44 : c.bonus ? 38 : 28;
        const barH = isBoss ? 6 : 4;
        const bx = c._sx - barW * 0.5;
        const by = c._sy - 8;
        const ratio = Math.max(0, Math.min(1, c.hp / Math.max(1, c.max_hp)));

        ctx.fillStyle = "rgba(4, 8, 16, 0.88)";
        ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
        if (isBoss) {
          ctx.strokeStyle = "#facc15";
          ctx.lineWidth = 1;
          ctx.strokeRect(bx - 1, by - 1, barW + 2, barH + 2);
        }
        ctx.fillStyle = ratio > 0.55 ? "#22c55e" : ratio > 0.25 ? "#eab308" : "#ef4444";
        ctx.fillRect(bx, by, barW * ratio, barH);

        if (isBoss || c.bonus) {
          ctx.fillStyle = "#fef08a";
          ctx.font = "bold 9.5px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(c.bonus ? "💰 BONUS" : isFinal ? "👑 FINAL BOSS" : `👹 BOSS W${c.w}`, c._sx, by - 5);
        }

        // Focus-fire reticle
        if (lane.focus_creep_id === c.id) {
          const r = 18 + Math.sin(now * 0.015) * 2;
          ctx.strokeStyle = "#ef4444";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(c._cx, c._cy, r, 0, Math.PI * 2);
          ctx.stroke();
        }
      }

      // 3. Live Strategic Coverage Badge while placing tower!
      if (uiState.isOwnLane && uiState.buildBlueprint && uiState.hoverTile) {
        const bp = uiState.buildBlueprint;
        const { col, row } = uiState.hoverTile;
        const occupied = lane.towers.some((t) => t.col === col && t.row === row);
        if (this.isBuildable(col, row) && !occupied) {
          const cx = col * this.tileSize + this.tileSize * 0.5;
          const cz = row * this.tileSize + this.tileSize * 0.5;
          const r2 = bp.range * bp.range;
          let covered = 0;
          for (const [pc, pr] of this.pathOrderedSteps) {
            const px = pc * this.tileSize + this.tileSize * 0.5;
            const pz = pr * this.tileSize + this.tileSize * 0.5;
            if ((cx - px) * (cx - px) + (cz - pz) * (cz - pz) <= r2) covered++;
          }
          const [sx, sy] = this.projectToScreen(cx, TERRACE_H + 24, cz);
          const isPrime = covered >= 18;
          const isGood = covered >= 11;
          const label = isPrime ? `★ 명당 (${covered}칸)` : isGood ? `요충지 (${covered}칸)` : `외곽 (${covered}칸)`;
          ctx.fillStyle = "rgba(7, 13, 25, 0.92)";
          ctx.strokeStyle = isPrime ? "#facc15" : isGood ? "#38bdf8" : "#64748b";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(sx - 48, sy - 11, 96, 22, 6);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = isPrime ? "#fde047" : isGood ? "#7dd3fc" : "#cbd5e1";
          ctx.font = "bold 10.5px sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(label, sx, sy);
        }
      }

      // 4. Floating Crit / Gold / Leak Numbers projected from 3D!
      for (let i = this.floats.length - 1; i >= 0; i--) {
        const fl = this.floats[i];
        fl.t += dtSec;
        if (fl.t >= fl.dur) {
          this.floats.splice(i, 1);
          continue;
        }
        const p = fl.t / fl.dur;
        const [sx, sy] = this.projectToScreen(fl.wx, fl.wy + p * 36, fl.wz);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - Math.pow(p, 1.5));
        ctx.font = fl.big ? "900 14px sans-serif" : "700 11px sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(0,0,0,0.88)";
        ctx.fillText(fl.text, sx + 1, sy + 1);
        ctx.fillStyle = fl.color;
        ctx.fillText(fl.text, sx, sy);
        ctx.restore();
      }

      // 5. Stacked Wave / Leak Danger Edge Glow
      if (lane.stacked_waves >= 2 || this.leakFlash > 0) {
        if (this.leakFlash > 0) this.leakFlash = Math.max(0, this.leakFlash - dtSec);
        const alpha = Math.max(lane.stacked_waves >= 2 ? 0.24 + 0.16 * Math.sin(now * 0.008) : 0, this.leakFlash * 0.9);
        ctx.strokeStyle = `rgba(239, 68, 68, ${alpha})`;
        ctx.lineWidth = 10;
        ctx.strokeRect(5, 5, this.viewW - 10, this.viewH - 10);
      }

      // 6. Tactical Creep Hover Tooltip
      if (hoveredCreep) {
        const boxW = 225;
        const boxH = 84;
        const bx = this.viewW - boxW - 12;
        const by = 12;
        ctx.fillStyle = "rgba(8, 14, 26, 0.92)";
        ctx.strokeStyle = "#c9973e";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(bx, by, boxW, boxH, 8);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#facc15";
        ctx.font = "bold 12px sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(`${hoveredCreep.icon || ""} ${hoveredCreep.name} ${hoveredCreep.bonus ? "(보너스)" : `(W${hoveredCreep.w})`}`, bx + 10, by + 20);

        ctx.fillStyle = "#e2e8f0";
        ctx.font = "11px sans-serif";
        ctx.fillText(`HP: ${hoveredCreep.hp.toLocaleString()} / ${hoveredCreep.max_hp.toLocaleString()}`, bx + 10, by + 39);

        const armKo = ARMOR_KO[hoveredCreep.armor_type] || hoveredCreep.armor_type;
        const shredDiff = hoveredCreep.base_armor - hoveredCreep.eff_armor;
        ctx.fillStyle = shredDiff > 0.1 ? "#fda4af" : "#93c5fd";
        ctx.fillText(
          shredDiff > 0.1
            ? `방어: ${armKo} ${hoveredCreep.base_armor} → ${hoveredCreep.eff_armor} (방깎!)`
            : `방어: ${armKo} ${hoveredCreep.eff_armor}`,
          bx + 10,
          by + 56
        );
        const trList = (hoveredCreep.traits || []).map((t) => TRAIT_KO[t] || t);
        ctx.fillStyle = "#94a3b8";
        ctx.font = "10.5px sans-serif";
        ctx.fillText(trList.length ? `특성: ${trList.join(" · ")}` : "클릭 시 🎯 점사 타깃 지정", bx + 10, by + 72);
      }

      // 7. Subtle 3D Camera Controls Hint (bottom-left of 3D stage)
      ctx.fillStyle = "rgba(203, 213, 225, 0.55)";
      ctx.font = "10.5px sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("🖱️ 휠: 줌 · Alt+드래그/우클릭드래그: 3D 시점 회전 · [R]: 시점 초기화", 12, this.viewH - 10);

      ctx.restore();
    }

    /** Crisp 2D Live Radar Mini-Map for Left Standings Panel */
    drawMiniMap(canvas, playerStanding) {
      const ctx = canvas.getContext("2d");
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = "#0a1726";
      ctx.fillRect(0, 0, w, h);

      if (this.waypointsPx.length >= 2) {
        ctx.strokeStyle = "#354a66";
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

  window.BattlefieldRenderer3D = BattlefieldRenderer3D;
})();
