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

  // 17 Vivid Faction-Matched 3D Map Biomes (ground, Kill-Pocket, cobblestone road, sigils, ribbon, landmarks, minimap!)
  const FACTION_BIOMES = {
    scifi_bunker:   { label: "궤도 사령기지",   ground: 0x7ea6cf, pocket: 0xb8e0ff, road: 0x455366, sigil: 0x38bdf8, ribbon: 0x60a5fa, accent: 0x3b82f6, mini: "rgba(38, 68, 104, 0.92)",  sky: 0x08101c, landmark: "beacon" },
    astral_pylon:   { label: "성좌 황금신전",   ground: 0xf5d073, pocket: 0x6be4ff, road: 0x7d6a48, sigil: 0x38bdf8, ribbon: 0xfacc15, accent: 0xeab308, mini: "rgba(96, 78, 32, 0.92)",   sky: 0x100e18, landmark: "crystal" },
    bio_hive:       { label: "군체 포자둥지",   ground: 0x944ec2, pocket: 0xa8ff54, road: 0x4b2e5e, sigil: 0xa3e635, ribbon: 0xc084fc, accent: 0xa855f7, mini: "rgba(68, 28, 92, 0.92)",   sky: 0x11091a, landmark: "spore" },
    pirate_deck:    { label: "황금 범선갑판",   ground: 0xd99052, pocket: 0xffe066, road: 0x734b2e, sigil: 0xf59e0b, ribbon: 0xef4444, accent: 0xef4444, mini: "rgba(92, 56, 24, 0.92)",   sky: 0x0c1622, landmark: "lantern" },
    eastern_shrine: { label: "벚꽃 도리이신사", ground: 0xd994b8, pocket: 0xff7fa3, road: 0x6b5163, sigil: 0xf43f5e, ribbon: 0xfb7185, accent: 0xf43f5e, mini: "rgba(94, 42, 68, 0.92)",   sky: 0x160d19, landmark: "torii" },
    frost_necro:    { label: "서리빙하 왕좌",   ground: 0x6fb8f0, pocket: 0xb8f3ff, road: 0x3f648a, sigil: 0x38bdf8, ribbon: 0x818cf8, accent: 0x6366f1, mini: "rgba(24, 66, 108, 0.92)",  sky: 0x071322, landmark: "crystal" },
    shadow_throne:  { label: "심연 군주성채",   ground: 0x635596, pocket: 0xb794ff, road: 0x372f57, sigil: 0xa855f7, ribbon: 0x8b5cf6, accent: 0x7c3aed, mini: "rgba(44, 30, 84, 0.92)",   sky: 0x090616, landmark: "obelisk" },
    hextech_clock:  { label: "헥스 태엽광장",   ground: 0x7bcad4, pocket: 0xffe270, road: 0x426670, sigil: 0x06b6d4, ribbon: 0xfacc15, accent: 0x06b6d4, mini: "rgba(22, 74, 86, 0.92)",   sky: 0x07151c, landmark: "gear" },
    tribal_totem:   { label: "붉은협곡 토템",   ground: 0xd97554, pocket: 0xffae52, road: 0x7a4232, sigil: 0xf97316, ribbon: 0xef4444, accent: 0xdc2626, mini: "rgba(96, 42, 26, 0.92)",   sky: 0x180c09, landmark: "totem" },
    dragon_altar:   { label: "고룡 화산제단",   ground: 0x994d4d, pocket: 0xff8a47, road: 0x542c2c, sigil: 0xf43f5e, ribbon: 0xfb923c, accent: 0xe11d48, mini: "rgba(92, 28, 28, 0.92)",   sky: 0x18080a, landmark: "crystal" },
    moon_spire:     { label: "월광 에메랄드숲", ground: 0x5ec293, pocket: 0x8cffcc, road: 0x386952, sigil: 0x34d399, ribbon: 0x6ee7b7, accent: 0x10b981, mini: "rgba(20, 82, 58, 0.92)",   sky: 0x061712, landmark: "beacon" },
    gold_cartel:    { label: "황금 공학금고",   ground: 0xe8b54f, pocket: 0xfff078, road: 0x7d602c, sigil: 0xfacc15, ribbon: 0xf59e0b, accent: 0xf59e0b, mini: "rgba(102, 74, 20, 0.92)",  sky: 0x161008, landmark: "gear" },
    cyber_ark:      { label: "방주 전술갑판",   ground: 0xc2d8f7, pocket: 0xff8ed4, road: 0x485673, sigil: 0xf472b6, ribbon: 0x38bdf8, accent: 0xec4899, mini: "rgba(104, 38, 84, 0.92)",  sky: 0x0d1022, landmark: "ark" },
    cursed_domain:  { label: "무한주령 영역",   ground: 0x5b72b8, pocket: 0x75c0ff, road: 0x323d69, sigil: 0x38bdf8, ribbon: 0xa855f7, accent: 0x38bdf8, mini: "rgba(28, 46, 98, 0.92)",   sky: 0x070a1c, landmark: "orb" },
    cosmic_ki:      { label: "천하 성운무대",   ground: 0xe6be6e, pocket: 0xfff266, road: 0x736345, sigil: 0xfacc15, ribbon: 0x38bdf8, accent: 0xfacc15, mini: "rgba(96, 78, 28, 0.92)",   sky: 0x120f08, landmark: "orb" },
    astral_hero:    { label: "아스트랄 시타델", ground: 0x88a8d6, pocket: 0xff8c8c, road: 0x485878, sigil: 0xef4444, ribbon: 0x38bdf8, accent: 0xef4444, mini: "rgba(42, 60, 96, 0.92)",   sky: 0x0a0f1d, landmark: "ark" },
    abyss_legion:   { label: "지옥불 심연요새", ground: 0x755259, pocket: 0x6bff9e, road: 0x402a2e, sigil: 0x22c55e, ribbon: 0xef4444, accent: 0x22c55e, mini: "rgba(38, 72, 42, 0.92)",   sky: 0x0d120c, landmark: "obelisk" },
  };
  const DEFAULT_BIOME = FACTION_BIOMES.scifi_bunker;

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

      // Camera orbit/zoom/pan state (classic WC3 Reforged elevated isometric angle on Unified World!)
      this.camTarget = new THREE.Vector3(468, 6, 418);
      this.camGoal = new THREE.Vector3(468, 6, 418);
      this.camZoom = 1.0;        // 0.45 (close-up) .. dynamic overviewZoom (all players!)
      this.camZoomGoal = 1.0;
      this.camYaw = 0.0;         // radians around Y
      this.camPitch = 0.96;      // ~55 deg elevation (classic WC3 camera)
      this.shakeTime = 0;
      this.shakeAmp = 0;

      // Unified multi-player world sectors (1P..8P arranged around Central Grand Sanctum!)
      this.sectorGapX = 160;
      this.sectorGapZ = 160;
      this.sectors = [];          // [{ player_id, name, color, gx, gz, ox, oz, cx, cz }]
      this.sectorByPid = new Map();
      this._arenaSig = "";
      this.worldMinX = 0;
      this.worldMaxX = 936;
      this.worldMinZ = 0;
      this.worldMaxZ = 828;
      this.worldCenterX = 468;
      this.worldCenterZ = 414;
      this.worldSpanX = 936;
      this.worldSpanZ = 828;
      this.overviewZoom = 1.15;
      this.minimapRect = null;    // { x, y, w, h } clickable unified arena radar overlay!

      // Graphics quality preset (persisted in localStorage, defaults to low on touch/mobile for high FPS)
      const savedQ = localStorage.getItem("std_quality");
      const defaultQ = window.innerWidth <= 900 || (navigator.maxTouchPoints || 0) > 0 ? "low" : "medium";
      this.qualityPresets = {
        low: { pixelRatioMax: 1.0, shadows: false, shadowSize: 512, snow: false, fxScale: 0.35, cullRivalFx: true },
        medium: { pixelRatioMax: 1.35, shadows: true, shadowSize: 1024, snow: true, fxScale: 0.65, cullRivalFx: false },
        high: { pixelRatioMax: 1.75, shadows: true, shadowSize: 2048, snow: true, fxScale: 1.0, cullRivalFx: false },
      };
      this.quality = this.qualityPresets[savedQ] ? savedQ : defaultQ;
      this._qualityPreset = this.qualityPresets[this.quality];

      // Frustum culling state across multi-sector arena
      this._frustum = new THREE.Frustum();
      this._projScreenMat = new THREE.Matrix4();
      this._secBox = new THREE.Box3();
      this.visibleSectorIds = new Set();
      this._visibleSectors = [];

      // Three.js scene objects
      this._initThree();
      this._loadTextures();
      this._buildSharedGeometries();

      // Dynamic registries
      this.terrainGroup = new THREE.Group();
      this.scene.add(this.terrainGroup);

      this.towerMeshes = new Map(); // id -> { group, billboard, spritePivot, spriteMesh, muzzleFlash, animParts, recoil, sig, baseH, weaponY, spriteSize, animStyle }
      this.dyingCreeps = [];        // creeps playing death / leak-out animation before removal
      this.animSet = null;          // names of available HD animation frames (/assets/anim/manifest.json)
      this._loadAnimManifest();
      this.pathTotalLen = 0;
      this.isTouchUI = false;
      this._frameDt = 0.016;
      this._myPid = null;
      this.creepMeshes = new Map(); // id -> { group, bodyGroup, bodyMat, hitFlash, ... }
      this._spriteTexCache = new Map(); // bp_id -> THREE.Texture (crisp nearest-neighbor pixel art!)
      this._spriteLoader = new THREE.TextureLoader();
      this.fxGroup = new THREE.Group();
      this.scene.add(this.fxGroup);

      // Build ghost & range rings
      this._buildHelpers();

      // Animated FX registries & reusable Object Pools (eliminates per-shot Mesh/Material GC churn)
      this.projectiles = [];
      this.explosions = [];
      this.shockwaves = [];
      this.slashes = [];
      this.chains = [];
      this.particles = [];
      this.floats = [];
      this._fxPools = {
        beam: [],
        ring: [],
        slash: [],
        exp: [],
        projSphere: [],
        projGlaive: [],
        partOcta: [],
        partDust: [],
        partShell: [],
      };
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
      if (window.ResizeObserver) {
        this._resizeObs = new ResizeObserver(() => this.resize());
        this._resizeObs.observe(viewportEl);
      }
    }

    _initThree() {
      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x0b151e);
      this.scene.fog = new THREE.FogExp2(0x0d1822, 0.00010);

      this.camera = new THREE.PerspectiveCamera(42, 4 / 3, 20, 9500);

      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
      });
      this.renderer.setPixelRatio(Math.min(this._qualityPreset.pixelRatioMax, window.devicePixelRatio || 1));
      this.renderer.shadowMap.enabled = this._qualityPreset.shadows;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.16;
      if (THREE.sRGBEncoding) this.renderer.outputEncoding = THREE.sRGBEncoding;

      this.renderer.domElement.className = "webgl-canvas";
      this.viewportEl.insertBefore(this.renderer.domElement, this.hudCanvas);

      // Warm Classic Korean MMORPG / HD-2D Octopath Twilight Lighting Rig!
      const hemi = new THREE.HemisphereLight(0xfef3c7, 0x1d2b24, 0.84);
      this.scene.add(hemi);

      // Warm Golden Sunlight Key Light with configurable Shadow Map size
      this.dirLight = new THREE.DirectionalLight(0xfff1d6, 1.12);
      this.dirLight.position.set(160, 620, 110);
      this.dirLight.target.position.set(480, 0, 360);
      this.dirLight.castShadow = this._qualityPreset.shadows;
      this.dirLight.shadow.mapSize.width = this._qualityPreset.shadowSize;
      this.dirLight.shadow.mapSize.height = this._qualityPreset.shadowSize;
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
      if (this.snowPoints) this.snowPoints.visible = this._qualityPreset.snow;
    }

    setQuality(level, skipPersist = false) {
      if (!this.qualityPresets[level]) level = "medium";
      this.quality = level;
      const preset = this.qualityPresets[level];
      this._qualityPreset = preset;
      if (!skipPersist) {
        try {
          localStorage.setItem("std_quality", level);
        } catch (_) {}
      }
      if (this.renderer) {
        this.renderer.setPixelRatio(Math.min(preset.pixelRatioMax, window.devicePixelRatio || 1));
        this.renderer.shadowMap.enabled = preset.shadows;
        this.renderer.shadowMap.needsUpdate = true;
      }
      if (this.dirLight) {
        this.dirLight.castShadow = preset.shadows;
        if (this.dirLight.shadow.mapSize.width !== preset.shadowSize) {
          this.dirLight.shadow.mapSize.width = preset.shadowSize;
          this.dirLight.shadow.mapSize.height = preset.shadowSize;
          if (this.dirLight.shadow.map) {
            this.dirLight.shadow.map.dispose();
            this.dirLight.shadow.map = null;
          }
        }
      }
      if (this.snowPoints) this.snowPoints.visible = preset.snow;
      this.resize();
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
      this.texIceStone = loadPixelTiled("/assets/tex_pixel_ground.webp?v=22", 0.5, 0.5);
      this.texGoldPocket = loadPixelTiled("/assets/tex_pixel_pocket.webp?v=22", 0.25, 0.25);
      this.texRoadStone = loadPixelTiled("/assets/tex_pixel_road.webp?v=22", 0.5, 0.5);
    }

    _getWorldSpriteTexture(name) {
      const key = "world:" + name;
      let tex = this._spriteTexCache.get(key);
      if (tex) return tex;
      tex = this._spriteLoader.load(`/assets/world/${name}.webp?v=22`);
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
        planeSeg: new THREE.PlaneGeometry(1, 1, 1, 12),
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
      if (this._qualityPreset) {
        this.renderer.setPixelRatio(Math.min(this._qualityPreset.pixelRatioMax, window.devicePixelRatio || 1));
      }
      this.renderer.setSize(w, h, false);

      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      this.hudDpr = dpr;
      this.hudCanvas.width = Math.round(w * dpr);
      this.hudCanvas.height = Math.round(h * dpr);
      this._updateCamera();
    }

    _updateCamera() {
      // Base distance calibrated so 1.0 zoom fits one 26x23 sector cleanly, and higher zoom shows ALL players!
      // Portrait / narrow phone screens pull the camera back so one full 26x23 sector still fits horizontally
      const aspect = this.viewW / Math.max(1, this.viewH);
      const baseDist = (aspect < 1.32 ? 1020 * Math.pow(Math.max(1, 1.2 / aspect), 0.72) : 915) * this.camZoom;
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

      // Keep directional sunlight & soft shadow frustum centered on whichever sector the camera is viewing!
      if (this.dirLight) {
        const zScale = Math.min(2.6, Math.max(1.0, this.camZoom * 0.92));
        this.dirLight.target.position.set(this.camTarget.x, 0, this.camTarget.z);
        this.dirLight.position.set(
          this.camTarget.x - 320 * zScale,
          660 * zScale,
          this.camTarget.z - 260 * zScale
        );
        const d = Math.min(2000, 680 * zScale);
        if (Math.abs(this.dirLight.shadow.camera.right - d) > 40) {
          this.dirLight.shadow.camera.left = -d;
          this.dirLight.shadow.camera.right = d;
          this.dirLight.shadow.camera.top = d;
          this.dirLight.shadow.camera.bottom = -d;
          this.dirLight.shadow.camera.far = Math.max(2200, 1800 * zScale);
          this.dirLight.shadow.camera.updateProjectionMatrix();
        }
      }
    }

    _clampWorldTarget(vec) {
      const padX = 240;
      const padZ = 220;
      vec.x = Math.max(this.worldMinX - padX, Math.min(this.worldMaxX + padX, vec.x));
      vec.z = Math.max(this.worldMinZ - padZ, Math.min(this.worldMaxZ + padZ, vec.z));
      return vec;
    }

    zoomBy(deltaY) {
      const maxZoom = Math.max(1.45, this.overviewZoom * 1.32);
      this.camZoomGoal = Math.max(0.46, Math.min(maxZoom, this.camZoomGoal + deltaY * 0.0011 * Math.max(0.85, this.camZoomGoal * 0.75)));
      this.camZoom = this.camZoomGoal;
      this._updateCamera();
    }

    /** Multiplicative zoom used by two-finger pinch on touch screens. */
    zoomByFactor(f) {
      const maxZoom = Math.max(1.45, this.overviewZoom * 1.32);
      this.camZoomGoal = Math.max(0.46, Math.min(maxZoom, this.camZoomGoal * f));
      this.camZoom = this.camZoomGoal;
      this._updateCamera();
    }

    orbitBy(dx, dy) {
      this.camYaw -= dx * 0.006;
      this.camPitch = Math.max(0.52, Math.min(1.42, this.camPitch + dy * 0.005));
      this._updateCamera();
    }

    /** Smooth RTS camera panning by screen mouse drag delta (dx, dy). */
    panByScreen(dx, dy) {
      const speed = 1.08 * this.camZoom;
      const cosY = Math.cos(this.camYaw);
      const sinY = Math.sin(this.camYaw);
      // Screen-right & screen-down mapped cleanly into world XZ along current camera yaw
      const wx = (-dx * cosY - dy * sinY) * speed;
      const wz = (dx * sinY - dy * cosY) * speed;
      this.camTarget.x += wx;
      this.camTarget.z += wz;
      this._clampWorldTarget(this.camTarget);
      this.camGoal.copy(this.camTarget);
      this._updateCamera();
    }

    /** Smooth RTS camera panning by keyboard axes (rightX, downZ in [-1, 1]). */
    panByKeys(axisX, axisZ, dt) {
      if (!axisX && !axisZ) return;
      const spd = 880 * Math.max(0.75, this.camZoom * 0.85) * dt;
      const cosY = Math.cos(this.camYaw);
      const sinY = Math.sin(this.camYaw);
      const wx = (axisX * cosY + axisZ * sinY) * spd;
      const wz = (-axisX * sinY + axisZ * cosY) * spd;
      this.camTarget.x += wx;
      this.camTarget.z += wz;
      this._clampWorldTarget(this.camTarget);
      this.camGoal.copy(this.camTarget);
      this._updateCamera();
    }

    /** Smoothly glide the camera on the unified map to a specific player's sector! */
    focusPlayer(pid, instant = false, targetZoom = 1.0) {
      const s = this.sectorByPid.get(pid);
      if (!s) return false;
      this.camGoal.set(s.cx, 6, s.cz + 8);
      if (targetZoom !== null) this.camZoomGoal = targetZoom;
      if (instant) {
        this.camTarget.copy(this.camGoal);
        this.camZoom = this.camZoomGoal;
        this._updateCamera();
      }
      return true;
    }

    /** Smoothly zoom out to see ALL players fighting simultaneously on one unified map! */
    focusOverview(instant = false) {
      this.camGoal.set(this.worldCenterX, 6, this.worldCenterZ + 12);
      this.camZoomGoal = this.overviewZoom;
      this.camYaw = 0.0;
      this.camPitch = this.sectors.length >= 5 ? 1.12 : 1.04;
      if (instant) {
        this.camTarget.copy(this.camGoal);
        this.camZoom = this.camZoomGoal;
        this._updateCamera();
      }
    }

    /** Pan camera to a specific unified world (wx, wz) point (used by Unified Minimap click!). */
    panToWorldPoint(wx, wz, instant = false) {
      this.camGoal.set(wx, 6, wz);
      this._clampWorldTarget(this.camGoal);
      if (instant) {
        this.camTarget.copy(this.camGoal);
        this._updateCamera();
      }
    }

    /** Return player_id of the sector currently nearest to the camera center. */
    getCameraFocusPlayerId() {
      let bestPid = null;
      let bestD2 = Infinity;
      for (const s of this.sectors) {
        const dx = this.camTarget.x - s.cx;
        const dz = this.camTarget.z - s.cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestPid = s.player_id;
        }
      }
      return bestPid;
    }

    resetCamera(myPid = null) {
      this.camYaw = 0.0;
      this.camPitch = 0.96;
      if (myPid && this.sectorByPid.has(myPid)) {
        this.focusPlayer(myPid, false, 1.0);
      } else if (this.sectors.length) {
        this.focusPlayer(this.sectors[0].player_id, false, 1.0);
      } else {
        this.camGoal.set(this.mapW * 0.5, 6, this.mapH * 0.5 + 8);
        this.camZoomGoal = 1.0;
        this.camTarget.copy(this.camGoal);
        this.camZoom = 1.0;
        this._updateCamera();
      }
    }

    /** Check if screen coordinates (sx, sy) hit the Unified Arena Minimap overlay; return world (wx, wz) or null. */
    hitTestMinimap(sx, sy) {
      const mr = this.minimapRect;
      if (!mr || this.sectors.length <= 1) return null;
      if (sx < mr.x || sx > mr.x + mr.w || sy < mr.y || sy > mr.y + mr.h) return null;
      const nx = (sx - mr.x) / mr.w;
      const nz = (sy - mr.y) / mr.h;
      return {
        wx: this.worldMinX + nx * this.worldSpanX,
        wz: this.worldMinZ + nz * this.worldSpanZ,
      };
    }

    /** Raycast mouse client coordinates to exact 3D sector, board tile & world (wx, wz). */
    screenToBoard(clientX, clientY) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      const screenX = clientX - rect.left;
      const screenY = clientY - rect.top;
      this.ndc.x = (screenX / rect.width) * 2 - 1;
      this.ndc.y = -(screenY / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.ndc, this.camera);

      const hit = new THREE.Vector3();
      if (!this.raycaster.ray.intersectPlane(this.buildPlane, hit)) {
        return null;
      }

      // Find which player's sector contains world (hit.x, hit.z)
      let hitSector = null;
      for (const s of this.sectors) {
        if (hit.x >= s.ox && hit.x < s.ox + this.mapW && hit.z >= s.oz && hit.z < s.oz + this.mapH) {
          hitSector = s;
          break;
        }
      }
      const ox = hitSector ? hitSector.ox : 0;
      const oz = hitSector ? hitSector.oz : 0;
      const localX = hit.x - ox;
      const localY = hit.z - oz;
      const col = Math.floor(localX / this.tileSize);
      const row = Math.floor(localY / this.tileSize);
      return {
        playerId: hitSector ? hitSector.player_id : null,
        x: localX,
        y: localY,
        worldX: hit.x,
        worldZ: hit.z,
        col,
        row,
        screenX,
        screenY,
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
      this.pathTotalLen = this.segLens.reduce((a, b) => a + b, 0);

      // Sync hover box to tileSize
      this.hoverBox.scale.set((this.tileSize - 2) / 38, 1, (this.tileSize - 2) / 38);

      // Default single-sector layout until match lanes arrive!
      this.syncArenaSectors([{ player_id: "_default", name: "", color: "#3b82f6" }], "_default");
    }

    /** Arrange all players (1P..8P) onto ONE unified Soldier TD multi-sector continent! */
    syncArenaSectors(lanes, myPid = null, buildersById = null) {
      if (!lanes || !lanes.length) return;
      const resolveTheme = (l) => {
        if (l.builder && l.builder.visual_theme) return l.builder.visual_theme;
        if (buildersById && l.builder_id && buildersById[l.builder_id]) return buildersById[l.builder_id].visual_theme;
        return "scifi_bunker";
      };
      const sig = lanes.map((l) => `${l.player_id}:${l.color || ""}:${resolveTheme(l)}`).join("|");
      if (sig === this._arenaSig) {
        // Keep metadata fresh without rebuilding 3D geometry
        for (const l of lanes) {
          const s = this.sectorByPid.get(l.player_id);
          if (s) s.name = l.name;
        }
        return;
      }
      this._arenaSig = sig;

      const n = lanes.length;
      const stepX = this.mapW + this.sectorGapX;
      const stepZ = this.mapH + this.sectorGapZ;
      // 1P: 1x1 | 2P: 2x1 | 3-4P: 2x2 around central monument | 5-8P: 3x3 ring around Central Grand Sanctum!
      const slots =
        n <= 1
          ? [[0, 0]]
          : n === 2
          ? [[0, 0], [1, 0]]
          : n <= 4
          ? [[0, 0], [1, 0], [0, 1], [1, 1]]
          : [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1]];

      this.sectors = [];
      this.sectorByPid.clear();

      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (let i = 0; i < n; i++) {
        const l = lanes[i];
        const [gx, gz] = slots[i % slots.length];
        const ox = gx * stepX;
        const oz = gz * stepZ;
        const theme = resolveTheme(l);
        const biome = FACTION_BIOMES[theme] || DEFAULT_BIOME;
        const sec = {
          player_id: l.player_id,
          name: l.name || "",
          color: l.color || "#38bdf8",
          theme,
          biome,
          gx,
          gz,
          ox,
          oz,
          cx: ox + this.mapW * 0.5,
          cz: oz + this.mapH * 0.5,
        };
        this.sectors.push(sec);
        this.sectorByPid.set(l.player_id, sec);
        minX = Math.min(minX, ox);
        maxX = Math.max(maxX, ox + this.mapW);
        minZ = Math.min(minZ, oz);
        maxZ = Math.max(maxZ, oz + this.mapH);
      }

      this.worldMinX = minX;
      this.worldMaxX = maxX;
      this.worldMinZ = minZ;
      this.worldMaxZ = maxZ;
      this.worldCenterX = (minX + maxX) * 0.5;
      this.worldCenterZ = (minZ + maxZ) * 0.5;
      this.worldSpanX = Math.max(this.mapW, maxX - minX);
      this.worldSpanZ = Math.max(this.mapH, maxZ - minZ);
      this.overviewZoom = n <= 1 ? 1.05 : n === 2 ? 1.95 : n <= 4 ? 2.38 : 3.52;

      this._build3DTerrain();
      // Immediately center camera on our own sector when match starts!
      const focusPid = myPid && this.sectorByPid.has(myPid) ? myPid : this.sectors[0].player_id;
      this.focusPlayer(focusPid, true, 1.0);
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
      const secs = this.sectors.length
        ? this.sectors
        : [{ player_id: "_default", color: "#3b82f6", theme: "scifi_bunker", biome: DEFAULT_BIOME, gx: 0, gz: 0, ox: 0, oz: 0, cx: this.mapW * 0.5, cz: this.mapH * 0.5 }];
      const isMulti = secs.length > 1;

      // Match background atmosphere to single player's faction biome (or deep twilight sea for multi-biome arena!)
      const skyHex = !isMulti && secs[0].biome ? secs[0].biome.sky : 0x0a131d;
      if (this.scene && this.scene.background) this.scene.background.setHex(skyHex);
      if (this.scene && this.scene.fog) this.scene.fog.color.setHex(skyHex);

      // 1. Deep Abyssal Valley Floor beneath the entire Unified Multi-Player Continent (high contrast for vivid biomes!)
      const floorW = this.worldSpanX + 2600;
      const floorH = this.worldSpanZ + 2400;
      const valley = new THREE.Mesh(
        new THREE.PlaneGeometry(floorW, floorH),
        new THREE.MeshBasicMaterial({ color: !isMulti && secs[0].biome ? secs[0].biome.sky : 0x070e18 })
      );
      valley.rotation.x = -Math.PI * 0.5;
      valley.position.set(this.worldCenterX, -43, this.worldCenterZ);
      this.terrainGroup.add(valley);

      // 2. Collect ALL road / outer / Kill-Pocket tiles across ALL player sectors into 3 per-biome tinted GPU InstancedMeshes!
      const baseRoad = [];
      const baseOuter = [];
      const basePocket = [];
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const k = `${c},${r}`;
          if (this.voidTileSet.has(k)) continue;
          if (this.pathTileSet.has(k)) baseRoad.push([c, r]);
          else if (this.enclosedPocketSet.has(k)) basePocket.push([c, r]);
          else baseOuter.push([c, r]);
        }
      }

      const dummy = new THREE.Object3D();
      const tmpCol = new THREE.Color();
      const roadGeo = new THREE.BoxGeometry(ts, 42, ts);
      const roadMat = new THREE.MeshStandardMaterial({
        map: this.texRoadStone,
        roughness: 0.88,
        metalness: 0.06,
        color: 0xffffff,
      });
      this.texRoadStone.repeat.set(0.5, 0.5);
      if (baseRoad.length) {
        const instRoad = new THREE.InstancedMesh(roadGeo, roadMat, baseRoad.length * secs.length);
        instRoad.receiveShadow = true;
        let idx = 0;
        for (const s of secs) {
          const bm = s.biome || DEFAULT_BIOME;
          tmpCol.setHex(bm.road);
          for (const [c, r] of baseRoad) {
            dummy.position.set(s.ox + c * ts + ts * 0.5, -21, s.oz + r * ts + ts * 0.5);
            dummy.updateMatrix();
            instRoad.setMatrixAt(idx, dummy.matrix);
            instRoad.setColorAt(idx, tmpCol);
            idx++;
          }
        }
        if (instRoad.instanceColor) instRoad.instanceColor.needsUpdate = true;
        this.terrainGroup.add(instRoad);
      }

      const tileGeo = new THREE.BoxGeometry(ts - 0.35, TERRACE_H + 42, ts - 0.35);
      const outerMat = new THREE.MeshStandardMaterial({
        map: this.texIceStone,
        roughness: 0.80,
        metalness: 0.10,
        color: 0xffffff,
      });
      const pocketMat = new THREE.MeshStandardMaterial({
        map: this.texGoldPocket,
        roughness: 0.58,
        metalness: 0.24,
        color: 0xffffff,
        emissive: 0x161616,
        emissiveIntensity: 0.26,
      });

      if (baseOuter.length) {
        const instOuter = new THREE.InstancedMesh(tileGeo, outerMat, baseOuter.length * secs.length);
        instOuter.castShadow = false;
        instOuter.receiveShadow = true;
        let idx = 0;
        for (const s of secs) {
          const bm = s.biome || DEFAULT_BIOME;
          tmpCol.setHex(bm.ground);
          for (const [c, r] of baseOuter) {
            dummy.position.set(s.ox + c * ts + ts * 0.5, (TERRACE_H - 42) * 0.5, s.oz + r * ts + ts * 0.5);
            dummy.updateMatrix();
            instOuter.setMatrixAt(idx, dummy.matrix);
            instOuter.setColorAt(idx, tmpCol);
            idx++;
          }
        }
        if (instOuter.instanceColor) instOuter.instanceColor.needsUpdate = true;
        this.terrainGroup.add(instOuter);
      }
      if (basePocket.length) {
        const instPocket = new THREE.InstancedMesh(tileGeo, pocketMat, basePocket.length * secs.length);
        instPocket.castShadow = false;
        instPocket.receiveShadow = true;
        let idx = 0;
        for (const s of secs) {
          const bm = s.biome || DEFAULT_BIOME;
          tmpCol.setHex(bm.pocket);
          for (const [c, r] of basePocket) {
            dummy.position.set(s.ox + c * ts + ts * 0.5, (TERRACE_H - 42) * 0.5 + 0.8, s.oz + r * ts + ts * 0.5);
            dummy.updateMatrix();
            instPocket.setMatrixAt(idx, dummy.matrix);
            instPocket.setColorAt(idx, tmpCol);
            idx++;
          }
        }
        if (instPocket.instanceColor) instPocket.instanceColor.needsUpdate = true;
        this.terrainGroup.add(instPocket);
      }

      // 3. Per-Sector Faction Biome Borders, Crossroads Sigils, Waypoint Ribbon, Portals & Corner Landmarks!
      const crossroadRingGeo = new THREE.RingGeometry(11, 15.5, 24);

      for (const s of secs) {
        const ox = s.ox;
        const oz = s.oz;
        const bm = s.biome || DEFAULT_BIOME;

        // Biome-Matched Territory Glowing Perimeter Trim (even in solo, a sleek accent trim frames your faction's concept!)
        const borderHex = isMulti ? new THREE.Color(s.color || "#38bdf8").getHex() : bm.accent;
        const bMat = new THREE.MeshBasicMaterial({ color: borderHex, transparent: true, opacity: isMulti ? 0.78 : 0.48 });
        const stripThick = isMulti ? 8 : 5;
        const north = new THREE.Mesh(new THREE.BoxGeometry(this.mapW + 16, 4, stripThick), bMat);
        north.position.set(ox + this.mapW * 0.5, TERRACE_H + 1, oz - 6);
        const west = new THREE.Mesh(new THREE.BoxGeometry(stripThick, 4, this.mapH + 16), bMat);
        west.position.set(ox - 6, TERRACE_H + 1, oz + this.mapH * 0.5);
        const south = new THREE.Mesh(new THREE.BoxGeometry(this.mapW * 0.54, 4, stripThick), bMat);
        south.position.set(ox + this.mapW * 0.27, TERRACE_H + 1, oz + this.mapH + 6);
        const east = new THREE.Mesh(new THREE.BoxGeometry(stripThick, 4, this.mapH * 0.52), bMat);
        east.position.set(ox + this.mapW + 6, TERRACE_H + 1, oz + this.mapH * 0.26);
        this.terrainGroup.add(north, west, south, east);

        // Signature Faction 3D Corner Landmarks (Torii, Ark Neon Pylons, Crystals, Gears, Totems, Spore Pods, Obelisks!)
        this._buildSectorBiomeLandmarks(ox, oz, bm);

        // Individual Bonus Shrine on solo diagonal chasm
        if (!isMulti) {
          const bonusX = ox + this.mapW - 115;
          const bonusZ = oz + this.mapH - 115;
          const bonusDais = new THREE.Mesh(new THREE.CylinderGeometry(52, 62, 16, 8), this.matDarkStone);
          bonusDais.position.set(bonusX, -34, bonusZ);
          bonusDais.receiveShadow = true;
          this.terrainGroup.add(bonusDais);
          const bonusRim = new THREE.Mesh(
            new THREE.TorusGeometry(46, 2.6, 8, 28),
            new THREE.MeshBasicMaterial({ color: bm.sigil })
          );
          bonusRim.rotation.x = Math.PI * 0.5;
          bonusRim.position.set(bonusX, -25, bonusZ);
          this.terrainGroup.add(bonusRim);
          const bonusProp = this._addPixelPropBillboard("prop_altar", bonusX, -24, bonusZ, 88, 88);
          const bonusLight = new THREE.PointLight(bm.accent, 1.9, 240, 1.5);
          bonusLight.position.set(bonusX, 28, bonusZ);
          this.terrainGroup.add(bonusLight);
          this.portalObjects.push({ kind: "exit", x: bonusX, z: bonusZ, mesh: bonusProp.mesh, halo: bonusRim, light: bonusLight, baseY: 42 });
        }

        // 5 Biome-Tinted Glowing Crossroads Sigils
        for (const key of this.crossroadSet) {
          const [c, r] = key.split(",").map(Number);
          const ring = new THREE.Mesh(
            crossroadRingGeo,
            new THREE.MeshBasicMaterial({ color: bm.sigil, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
          );
          ring.rotation.x = -Math.PI * 0.5;
          ring.position.set(ox + c * ts + ts * 0.5, 0.8, oz + r * ts + ts * 0.5);
          this.terrainGroup.add(ring);
          this.crossroadRings.push(ring);
        }

        // Biome-Colored Dashed Waypoint Flow Ribbon
        if (this.waypointsPx.length >= 2) {
          const pts = this.waypointsPx.map(([x, y]) => new THREE.Vector3(ox + x, 1.2, oz + y));
          const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
          const sectorLineMat = new THREE.LineDashedMaterial({
            color: bm.ribbon,
            dashSize: 10,
            gapSize: 14,
            transparent: true,
            opacity: 0.48,
          });
          const pathLine = new THREE.Line(lineGeo, sectorLineMat);
          pathLine.computeLineDistances();
          this.terrainGroup.add(pathLine);
        }

        // Braziers (skip duplicate medieval watchtowers at corners so each faction's 3D Biome Landmarks shine cleanly!)
        const braziers = isMulti
          ? [[ox + 240, oz - 24], [ox + 680, oz - 24]]
          : [[ox + 240, oz - 24], [ox + 680, oz - 24], [ox - 24, oz + 380], [ox + this.mapW + 24, oz + 240]];
        for (const [bx, bz] of braziers) {
          const br = this._addPixelPropBillboard("prop_brazier", bx, -2, bz, 48, 60);
          if (!isMulti) {
            const light = new THREE.PointLight(0xff8c2b, 1.5, 240, 1.6);
            light.position.set(bx, 50, bz);
            this.terrainGroup.add(light);
            this.torchLights.push({ x: bx, z: bz, light, flame: br.mesh, phase: bx + bz, isSprite: true });
          }
        }

        // Spawn Hellgate & Exit Crystal Shrine
        if (this.waypointsPx.length >= 2) {
          const [sx, sz] = this.waypointsPx[0];
          this._buildSpawnHellgate(ox + sx, oz + sz, !isMulti);
          const [ex, ez] = this.waypointsPx[this.waypointsPx.length - 1];
          this._buildSanctuaryCore(ox + ex, oz + ez, !isMulti);
        }
      }

      // 4. Unified Multi-Player Grand Central Golden Monument & Connecting Stone Bridges!
      if (isMulti) {
        this._buildUnifiedArenaCenterAndBridges(secs);
      }

      // 5. Pixel-Art Evergreen Pines framing the Outer Perimeter of the Unified World!
      this._buildNorthrendScenery(isMulti);
    }

    /** Build iconic low-poly 3D faction biome landmarks framing each player's fortress corners! */
    _buildSectorBiomeLandmarks(ox, oz, bm) {
      const accentMat = new THREE.MeshBasicMaterial({ color: bm.accent });
      const sigilMat = new THREE.MeshBasicMaterial({ color: bm.sigil });
      const baseMat = new THREE.MeshStandardMaterial({ color: bm.ground, roughness: 0.55, metalness: 0.35 });
      const corners = [
        [ox - 24, oz - 24],
        [ox + this.mapW + 24, oz - 24],
        [ox - 24, oz + this.mapH + 18],
      ];
      for (const [cx, cz] of corners) {
        const g = new THREE.Group();
        g.position.set(cx, TERRACE_H - 6, cz);
        g.scale.setScalar(1.18);
        const plinth = new THREE.Mesh(this.geo.cyl8, this.matDarkStone);
        plinth.scale.set(18, 16, 18);
        plinth.position.y = 4;
        g.add(plinth);

        if (bm.landmark === "ark") {
          // Sleek white-titanium futuristic Ark Tactical Pylon + glowing neon-pink/cyan holographic rings!
          const mast = new THREE.Mesh(this.geo.box1, new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.25, metalness: 0.65 }));
          mast.scale.set(9, 54, 9);
          mast.position.y = 36;
          const halo1 = new THREE.Mesh(this.geo.torus, accentMat);
          halo1.rotation.x = Math.PI * 0.5;
          halo1.scale.setScalar(16);
          halo1.position.y = 54;
          const halo2 = new THREE.Mesh(this.geo.torus, sigilMat);
          halo2.rotation.x = Math.PI * 0.5;
          halo2.scale.setScalar(11);
          halo2.position.y = 66;
          g.add(mast, halo1, halo2);
          this.crossroadRings.push(halo1);
        } else if (bm.landmark === "torii") {
          // Vermilion Eastern Shrine Torii Gate Pillar!
          const redMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.45 });
          const p1 = new THREE.Mesh(this.geo.cyl8, redMat);
          p1.scale.set(3.8, 44, 3.8);
          p1.position.set(-12, 30, 0);
          const p2 = p1.clone();
          p2.position.x = 12;
          const beamTop = new THREE.Mesh(this.geo.box1, redMat);
          beamTop.scale.set(38, 5, 6);
          beamTop.position.y = 52;
          const beamSub = new THREE.Mesh(this.geo.box1, redMat);
          beamSub.scale.set(30, 3.5, 4);
          beamSub.position.y = 43;
          const lantern = new THREE.Mesh(this.geo.octa, sigilMat);
          lantern.scale.setScalar(5);
          lantern.position.y = 35;
          g.add(p1, p2, beamTop, beamSub, lantern);
        } else if (bm.landmark === "crystal") {
          // Towering Elemental Crystal Spire (Protoss Aiur / Icecrown Frost / Dragon Magma)
          const cry = new THREE.Mesh(this.geo.octa, accentMat);
          cry.scale.set(13, 34, 13);
          cry.position.y = 44;
          const ring = new THREE.Mesh(this.geo.torus, sigilMat);
          ring.rotation.x = Math.PI * 0.5;
          ring.scale.setScalar(15);
          ring.position.y = 26;
          g.add(cry, ring);
          this.crossroadRings.push(ring);
        } else if (bm.landmark === "spore") {
          // Organic Zerg Bio-Spire Pod with glowing lime sacs
          const stalk = new THREE.Mesh(this.geo.cone6, baseMat);
          stalk.scale.set(14, 48, 14);
          stalk.position.y = 34;
          const pod = new THREE.Mesh(this.geo.sphere, sigilMat);
          pod.scale.setScalar(9.5);
          pod.position.y = 54;
          g.add(stalk, pod);
        } else if (bm.landmark === "gear") {
          // Steampunk / Hextech Brass Gear Tower
          const col = new THREE.Mesh(this.geo.cyl8, this.matGold);
          col.scale.set(8, 40, 8);
          col.position.y = 30;
          const cog = new THREE.Mesh(this.geo.torus, sigilMat);
          cog.scale.setScalar(14);
          cog.position.y = 54;
          g.add(col, cog);
        } else if (bm.landmark === "totem") {
          // Tribal War Totem Pillar with glowing fire cap
          const pole = new THREE.Mesh(this.geo.cyl8, new THREE.MeshStandardMaterial({ color: 0x7c3f1d, roughness: 0.78 }));
          pole.scale.set(7, 48, 7);
          pole.position.y = 34;
          const wing = new THREE.Mesh(this.geo.box1, accentMat);
          wing.scale.set(28, 6, 4);
          wing.position.y = 46;
          const ember = new THREE.Mesh(this.geo.octa, sigilMat);
          ember.scale.setScalar(6.5);
          ember.position.y = 60;
          g.add(pole, wing, ember);
        } else if (bm.landmark === "obelisk") {
          // Dark Shadow / Fel Abyss Monolith Obelisk
          const ob = new THREE.Mesh(this.geo.box1, new THREE.MeshStandardMaterial({ color: 0x1e1b2e, roughness: 0.4, metalness: 0.5 }));
          ob.scale.set(11, 56, 11);
          ob.position.y = 38;
          const rune = new THREE.Mesh(this.geo.octa, accentMat);
          rune.scale.set(6, 12, 6);
          rune.position.y = 72;
          g.add(ob, rune);
        } else if (bm.landmark === "orb") {
          // Floating Domain / Ki Energy Orb Pillar
          const ped = new THREE.Mesh(this.geo.cyl8, baseMat);
          ped.scale.set(9, 28, 9);
          ped.position.y = 24;
          const orb = new THREE.Mesh(this.geo.sphere, accentMat);
          orb.scale.setScalar(11);
          orb.position.y = 50;
          const ring = new THREE.Mesh(this.geo.torus, sigilMat);
          ring.rotation.x = Math.PI * 0.35;
          ring.scale.setScalar(17);
          ring.position.y = 50;
          g.add(ped, orb, ring);
        } else {
          // Sci-Fi / Moon / Pirate Glowing Beacon Spire
          const spire = new THREE.Mesh(this.geo.cyl8, baseMat);
          spire.scale.set(7.5, 44, 7.5);
          spire.position.y = 32;
          const cap = new THREE.Mesh(this.geo.octa, sigilMat);
          cap.scale.setScalar(8.5);
          cap.position.y = 58;
          g.add(spire, cap);
        }
        this.terrainGroup.add(g);
      }
    }

    _buildUnifiedArenaCenterAndBridges(secs) {
      const bridgeMat = new THREE.MeshStandardMaterial({
        map: this.texIceStone,
        roughness: 0.78,
        metalness: 0.14,
        color: 0xc2bab0,
      });
      const trimMat = this.matGold;

      // Connect adjacent grid sectors with iconic stone causeway bridges!
      const byGrid = new Map(secs.map((s) => [`${s.gx},${s.gz}`, s]));
      for (const s of secs) {
        const right = byGrid.get(`${s.gx + 1},${s.gz}`);
        if (right) {
          const bx = s.ox + this.mapW + this.sectorGapX * 0.5;
          const bz = s.oz + 260;
          const deck = new THREE.Mesh(new THREE.BoxGeometry(this.sectorGapX + 24, 18, 96), bridgeMat);
          deck.position.set(bx, -6, bz);
          deck.receiveShadow = true;
          const r1 = new THREE.Mesh(new THREE.BoxGeometry(this.sectorGapX + 16, 4, 6), trimMat);
          r1.position.set(bx, 5, bz - 45);
          const r2 = r1.clone();
          r2.position.set(bx, 5, bz + 45);
          this.terrainGroup.add(deck, r1, r2);
        }
        const down = byGrid.get(`${s.gx},${s.gz + 1}`);
        if (down) {
          const bx = s.ox + 280;
          const bz = s.oz + this.mapH + this.sectorGapZ * 0.5;
          const deck = new THREE.Mesh(new THREE.BoxGeometry(96, 18, this.sectorGapZ + 24), bridgeMat);
          deck.position.set(bx, -6, bz);
          deck.receiveShadow = true;
          const r1 = new THREE.Mesh(new THREE.BoxGeometry(6, 4, this.sectorGapZ + 16), trimMat);
          r1.position.set(bx - 45, 5, bz);
          const r2 = r1.clone();
          r2.position.set(bx + 45, 5, bz);
          this.terrainGroup.add(deck, r1, r2);
        }
      }

      // Grand Central Golden Bonus Sanctum Monument right at the heart of the Unified Arena!
      const isRing = secs.length >= 5;
      const cx = this.worldCenterX;
      const cz = this.worldCenterZ;
      const daisR = isRing ? 240 : secs.length >= 3 ? 110 : 70;
      const dais = new THREE.Mesh(new THREE.CylinderGeometry(daisR, daisR + 24, 24, 8), this.matDarkStone);
      dais.position.set(cx, -28, cz);
      dais.receiveShadow = true;
      this.terrainGroup.add(dais);

      const goldRing = new THREE.Mesh(new THREE.TorusGeometry(daisR * 0.82, 4.5, 8, 36), this.matGold);
      goldRing.rotation.x = Math.PI * 0.5;
      goldRing.position.set(cx, -14, cz);
      this.terrainGroup.add(goldRing);

      const altarSz = isRing ? 190 : 122;
      const altarProp = this._addPixelPropBillboard("prop_altar", cx, -14, cz, altarSz, altarSz);
      const centerLight = new THREE.PointLight(0xfacc15, 2.2, isRing ? 650 : 380, 1.4);
      centerLight.position.set(cx, 75, cz);
      this.terrainGroup.add(centerLight);
      this.portalObjects.push({ kind: "exit", x: cx, z: cz, mesh: altarProp.mesh, halo: goldRing, light: centerLight, baseY: altarSz * 0.48 });

      if (isRing) {
        // 4 Royal Braziers & Pines decorating the spacious 8-player Center Island!
        for (const [dx, dz] of [[-150, -140], [150, -140], [-150, 140], [150, 140]]) {
          this._addPixelPropBillboard("prop_brazier", cx + dx, -14, cz + dz, 62, 76);
        }
      }
    }

    _buildNorthrendScenery(isMulti) {
      if (!isMulti) {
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
        return;
      }
      // Frame the outer perimeter of the entire Unified Multi-Player Continent with crisp pixel pines!
      const step = 195;
      for (let x = this.worldMinX - 80; x <= this.worldMaxX + 80; x += step) {
        this._addPixelPropBillboard("prop_pine", x, -30, this.worldMinZ - 85, 102, 118);
        this._addPixelPropBillboard("prop_pine", x, -30, this.worldMaxZ + 95, 102, 118);
      }
      for (let z = this.worldMinZ + 40; z <= this.worldMaxZ - 40; z += step) {
        this._addPixelPropBillboard("prop_pine", this.worldMinX - 90, -30, z, 102, 118);
        this._addPixelPropBillboard("prop_pine", this.worldMaxX + 90, -30, z, 102, 118);
      }
    }

    _buildSpawnHellgate(x, z, addLight = true) {
      const prop = this._addPixelPropBillboard("prop_portal", x + 12, 0, z, 72, 78);
      let light = null;
      if (addLight) {
        light = new THREE.PointLight(0xef4444, 2.4, 240, 1.5);
        light.position.set(x - 10, 34, z);
        this.terrainGroup.add(light);
      }
      this.portalObjects.push({ kind: "spawn", x: x + 12, z, mesh: prop.mesh, light });
    }

    _buildSanctuaryCore(x, z, addLight = true) {
      const prop = this._addPixelPropBillboard("prop_exit", x, 0, z - 6, 66, 78);
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(18, 1.1, 8, 32),
        new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
      );
      halo.rotation.x = Math.PI * 0.5;
      halo.position.set(x, 4, z - 6);
      this.terrainGroup.add(halo);
      let light = null;
      if (addLight) {
        light = new THREE.PointLight(0x38bdf8, 2.4, 240, 1.5);
        light.position.set(x, 42, z);
        this.terrainGroup.add(light);
      }
      this.portalObjects.push({ kind: "exit", x, z: z - 6, mesh: prop.mesh, halo, light, baseY: 37 });
    }

    /** Load & cache crisp nearest-neighbor pixel-art hero sprite texture */
    _getHeroSpriteTexture(bpId) {
      if (!bpId) return null;
      return this._getAnimTexture(bpId);
    }

    // ---- HD hand-painted animation frames (idle/attack for heroes, 4-frame walk cycles for monsters) ----
    _loadAnimManifest() {
      fetch("/assets/anim/manifest.json?v=22")
        .then((r) => (r.ok ? r.json() : []))
        .then((list) => {
          this.animSet = new Set(Array.isArray(list) ? list : []);
          // Rebuild existing actors so they switch to HD frames immediately
          for (const rec of this.towerMeshes.values()) rec.sig = "";
          for (const rec of this.creepMeshes.values()) this.scene.remove(rec.group);
          this.creepMeshes.clear();
        })
        .catch(() => {
          this.animSet = new Set();
        });
    }

    _hasAnim(name) {
      return !!(this.animSet && this.animSet.has(name));
    }

    _getAnimTexture(name) {
      const key = "anim:" + name;
      let tex = this._spriteTexCache.get(key);
      if (tex) return tex;
      tex = this._spriteLoader.load(`/assets/anim/${name}.webp?v=22`);
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy ? this.renderer.capabilities.getMaxAnisotropy() : 1);
      if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      this._spriteTexCache.set(key, tex);
      return tex;
    }

    // =========================================================================
    // Living Sprite Animation Toolkit (GPU vertex deformation + procedural FX)
    // =========================================================================
    /**
     * Pixel-art sprite material with per-actor GPU vertex deformation:
     *  uLeg  = sweeps the lower body (walking legs / lunging stance)
     *  uLean = skews the upper body (forward lean, recoil, wind-up)
     *  uWave = rippling wobble (spell casting, ghosts, death dissolve)
     */
    _makeAnimSpriteMaterial(opts, sharedU = null) {
      const mat = new THREE.MeshBasicMaterial(opts);
      const u = sharedU || { uLeg: { value: 0 }, uLean: { value: 0 }, uWave: { value: 0 }, uPhase: { value: 0 } };
      mat.userData.u = u;
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uLeg = u.uLeg;
        shader.uniforms.uLean = u.uLean;
        shader.uniforms.uWave = u.uWave;
        shader.uniforms.uPhase = u.uPhase;
        shader.vertexShader =
          "uniform float uLeg;\nuniform float uLean;\nuniform float uWave;\nuniform float uPhase;\n" +
          shader.vertexShader.replace(
            "#include <begin_vertex>",
            [
              "vec3 transformed = vec3( position );",
              "float hN = clamp( position.y + 0.5, 0.0, 1.0 );",
              "float legM = clamp( 1.0 - hN * 2.6, 0.0, 1.0 );",
              "transformed.x += uLeg * legM * legM;",
              "transformed.x += uLean * hN * hN;",
              "transformed.x += uWave * sin( hN * 10.0 + uPhase ) * hN;",
            ].join("\n")
          );
      };
      mat.customProgramCacheKey = () => "animSpriteV1";
      return mat;
    }

    _getMagicCircleTexture() {
      if (this._magicCircleTex) return this._magicCircleTex;
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      const g = c.getContext("2d");
      g.translate(64, 64);
      g.strokeStyle = "#ffffff";
      g.lineWidth = 3;
      g.beginPath();
      g.arc(0, 0, 60, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 2;
      g.beginPath();
      g.arc(0, 0, 50, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.arc(0, 0, 22, 0, Math.PI * 2);
      g.stroke();
      for (let k = 0; k < 2; k++) {
        g.beginPath();
        for (let i = 0; i <= 3; i++) {
          const a = (k * Math.PI) / 3 + i * ((Math.PI * 2) / 3) - Math.PI / 2;
          const x = Math.cos(a) * 48;
          const y = Math.sin(a) * 48;
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();
      }
      g.lineWidth = 2.4;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const r2 = i % 3 === 0 ? 59 : 56;
        g.beginPath();
        g.moveTo(Math.cos(a) * 52, Math.sin(a) * 52);
        g.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
        g.stroke();
      }
      const tex = new THREE.CanvasTexture(c);
      if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
      this._magicCircleTex = tex;
      return tex;
    }

    /** Acquire a reusable FX Mesh/Group from the pool (stays permanently attached to fxGroup!). */
    _acquireFxPool(poolName) {
      const pool = this._fxPools[poolName];
      if (pool && pool.length) {
        const m = pool.pop();
        m.visible = true;
        return m;
      }
      let m;
      if (poolName === "beam") {
        m = new THREE.Group();
        const outer = new THREE.Mesh(
          this.geo.cyl8,
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 })
        );
        const core = new THREE.Mesh(
          this.geo.cyl8,
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96 })
        );
        m.add(outer, core);
        m.userData._outer = outer;
        m.userData._core = core;
      } else if (poolName === "ring") {
        m = new THREE.Mesh(
          this.geo.torus,
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 })
        );
        m.rotation.x = Math.PI * 0.5;
      } else if (poolName === "slash") {
        m = new THREE.Mesh(
          this.geo.slashArc,
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96 })
        );
      } else if (poolName === "exp") {
        m = new THREE.Mesh(
          this.geo.sphere,
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.44 })
        );
      } else if (poolName === "projSphere" || poolName === "projGlaive") {
        m = new THREE.Group();
        const outer = new THREE.Mesh(
          poolName === "projGlaive" ? this.geo.torus : this.geo.sphere,
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 })
        );
        const core = new THREE.Mesh(
          this.geo.sphere,
          new THREE.MeshBasicMaterial({ color: 0xffffff })
        );
        m.add(outer, core);
        m.userData._outer = outer;
        m.userData._core = core;
      } else if (poolName === "partDust") {
        m = new THREE.Mesh(
          this.geo.sphere,
          new THREE.MeshBasicMaterial({ color: 0xc9b896, transparent: true, opacity: 0.5, depthWrite: false })
        );
      } else if (poolName === "partShell") {
        m = new THREE.Mesh(
          this.geo.box1,
          new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 1 })
        );
      } else {
        m = new THREE.Mesh(
          this.geo.octa,
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 })
        );
      }
      this.fxGroup.add(m);
      return m;
    }

    _releaseFxPool(obj) {
      if (!obj || !obj.mesh) return;
      if (obj.poolName && this._fxPools[obj.poolName]) {
        const pool = this._fxPools[obj.poolName];
        obj.mesh.visible = false;
        if (pool.length < 260) {
          pool.push(obj.mesh);
          return;
        }
      }
      this._disposeFxMesh(obj.mesh);
    }

    /** Soft dust / smoke puffs (footsteps, boss stomps, cannon smoke). */
    _spawnDustPuff(x, z, size = 1, colorHex = 0xc9b896, count = 2, y = 2) {
      const cap = Math.round(140 * (this._qualityPreset ? this._qualityPreset.fxScale : 1));
      if (this.particles.length >= cap) return;
      const n = Math.max(1, Math.round(count * (this._qualityPreset ? this._qualityPreset.fxScale : 1)));
      for (let i = 0; i < n; i++) {
        const m = this._acquireFxPool("partDust");
        m.material.color.setHex(colorHex);
        m.material.opacity = 0.5;
        m.rotation.set(0, 0, 0);
        m.position.set(x + (Math.random() - 0.5) * 8 * size, y, z + (Math.random() - 0.5) * 8 * size);
        const a = Math.random() * Math.PI * 2;
        const spd = (12 + Math.random() * 14) * size;
        this.particles.push({
          mesh: m,
          poolName: "partDust",
          vx: Math.cos(a) * spd,
          vy: 8 + Math.random() * 12,
          vz: Math.sin(a) * spd,
          t: 0,
          dur: 0.4 + Math.random() * 0.22,
          gravity: -6,
          baseScale: 2.4 * size,
          grow: true,
          maxOpacity: 0.5,
        });
      }
    }

    /** Brass shell casing ejected backwards from gunner heroes. */
    _spawnShellCasing(x, y, z, aimAngle) {
      const cap = Math.round(140 * (this._qualityPreset ? this._qualityPreset.fxScale : 1));
      if (this.particles.length >= cap) return;
      const m = this._acquireFxPool("partShell");
      m.material.opacity = 1;
      m.rotation.set(0, 0, 0);
      m.position.set(x, y, z);
      const back = aimAngle + Math.PI + (Math.random() - 0.5) * 1.3;
      this.particles.push({
        mesh: m,
        poolName: "partShell",
        vx: Math.cos(back) * 38,
        vy: 70 + Math.random() * 30,
        vz: Math.sin(back) * 38,
        t: 0,
        dur: 0.5,
        baseScale: 1.5,
        spin: 24,
      });
    }

    _isNearCamera(wx, wz, radius = 640) {
      const dx = wx - this.camTarget.x;
      const dz = wz - this.camTarget.z;
      const r = radius * Math.max(1, this.camZoom);
      return dx * dx + dz * dz < r * r && this.camZoom < 2.3;
    }

    _onCreepFootstep(rec, wx, wz, pid) {
      if (!this._isNearCamera(wx, wz)) return;
      if (rec.kind === "boss") {
        this._spawnDustPuff(wx, wz, rec.isFinal ? 2.0 : 1.5, 0xb8a788, 4);
        this._spawnShockwaveRing(wx, 2, wz, rec.isFinal ? 34 : 24, 0xd6c4a0, 0.28);
        if (pid === this._myPid) {
          this.shakeTime = Math.max(this.shakeTime, 0.06);
          this.shakeAmp = Math.max(this.shakeAmp, rec.isFinal ? 3.2 : 1.8);
        }
      } else if (Math.random() < (rec.kind === "gallop" ? 0.5 : rec.kind === "tank" ? 0.45 : 0.26)) {
        this._spawnDustPuff(wx, wz, rec.kind === "tank" ? 1.0 : 0.7, 0xc9b896, 1);
      }
    }

    /** Detach a defeated (or leaked) creep and let it play a short death / escape animation. */
    _beginCreepDeath(rec, leaked) {
      rec.slowMesh.visible = false;
      rec.shredRing.visible = false;
      rec.stunGroup.visible = false;
      rec.deathT = 0;
      rec.leaked = leaked;
      rec.deathDir = Math.random() < 0.5 ? -1 : 1;
      rec.deathBaseY = rec.bodyGroup.position.y;
      if (rec.flashMesh) {
        rec.flashMesh.visible = true;
        rec.flashMat.opacity = leaked ? 0.4 : 0.95;
      }
      this.dyingCreeps.push(rec);
      const p = rec.group.position;
      if (!leaked && this._isNearCamera(p.x, p.z, 900)) {
        this._spawn3DBurst(p.x, 14 + rec.deathBaseY, p.z, rec.isBoss ? 0xfacc15 : 0xf8fafc, rec.isBoss ? 12 : 3, rec.isBoss ? 110 : 60);
        if (rec.isBoss) this._spawnShockwaveRing(p.x, 4, p.z, rec.isFinal ? 70 : 48, 0xfacc15, 0.5);
      }
    }

    _updateDyingCreeps(dt) {
      for (let i = this.dyingCreeps.length - 1; i >= 0; i--) {
        const r = this.dyingCreeps[i];
        r.deathT += dt;
        const dur = r.leaked ? 0.35 : r.isBoss ? 0.95 : 0.52;
        const p = Math.min(1, r.deathT / dur);
        if (p >= 1) {
          this.scene.remove(r.group);
          this.dyingCreeps.splice(i, 1);
          continue;
        }
        const sz = r.spriteSize;
        const fs = r.faceSign || 1;
        if (r.leaked) {
          const s = 1 - p;
          r.spriteMesh.scale.set(sz * s * fs, sz * (1 + p * 0.5) * s, 1);
          r.bodyGroup.position.y = r.deathBaseY + p * 18;
        } else {
          // Knock-up, topple over, squash and fade out
          const up = Math.sin(Math.min(1, p * 1.7) * Math.PI) * (r.isBoss ? 9 : 14);
          r.bodyGroup.position.y = r.deathBaseY + up;
          r.spriteMesh.rotation.z = r.deathDir * Math.min(1, p * 1.4) * 1.45;
          r.spriteMesh.scale.set(sz * fs * (1 + p * 0.18), sz * (1 - p * 0.4), 1);
        }
        r.spriteMesh.position.y = Math.abs(r.spriteMesh.scale.y) * 0.48;
        r.bodyMat.opacity = 1 - p * p;
        const u = r.bodyMat.userData.u;
        if (u) {
          u.uLeg.value = 0;
          u.uLean.value = r.leaked ? 0 : -0.12 * p;
          u.uWave.value = 0.06 * p;
        }
        if (r.flashMesh) {
          r.flashMat.opacity = Math.max(0, (r.leaked ? 0.4 : 0.95) - p * 2.6);
          r.flashMesh.scale.copy(r.spriteMesh.scale);
          r.flashMesh.rotation.z = r.spriteMesh.rotation.z;
          r.flashMesh.position.y = r.spriteMesh.position.y;
        }
      }
    }

    // =========================================================================
    // HD-2D Retro Korean MMORPG Pixel-Art Hero Units on 3D Faction Rune Bases!
    // =========================================================================
    _createTower3D(t, ox = 0, oz = 0, allowLight = true) {
      const root = new THREE.Group();
      root.position.set(ox + t.x, TERRACE_H + (this.enclosedPocketSet.has(`${t.col},${t.row}`) ? 0.8 : 0), oz + t.y);

      const atkHex = ATTACK_COLORS[t.attack_type] || 0x94a3b8;
      const accentHex = new THREE.Color(t.color || "#60a5fa").getHex();
      const theme = t.theme || "scifi_bunker";
      const slot = t.slot || 1;
      const pedRank = t.is_shared ? 2 : slot >= 5 ? 3 : slot >= 3 ? 2 : 1;
      const pedH = t.is_ultimate ? 5.6 : pedRank >= 3 ? 4.8 : 3.8;
      const hdAnim = this._hasAnim(t.bp_id) && this._hasAnim(`${t.bp_id}_atk`);
      const spriteSize = (t.is_ultimate ? 70 : t.is_shared ? 56 : slot >= 5 ? 62 : slot >= 3 ? 54 : 47) * (hdAnim ? 1.34 : 1);
      const animParts = [];

      // 1. Compact Low 3D Heroic Faction Rune Pedestal & Signature Orbiting Props
      this._buildHeroBase3D(root, theme, pedH, pedRank, t.is_ultimate, accentHex, animParts);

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

        if (allowLight) {
          const uLight = new THREE.PointLight(accentHex, 1.9, 195, 1.5);
          uLight.position.y = pedH + spriteSize * 0.65;
          root.add(uLight);
        }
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

      const st = t.style || "bullet";
      const animStyle =
        st === "slash" || st === "glaive"
          ? "slash"
          : st === "ki" || st === "beam"
          ? "ki"
          : st === "bullet"
          ? "gun"
          : st === "cannon"
          ? "cannon"
          : st === "arrow"
          ? "bow"
          : "cast";

      const tex = hdAnim ? this._getAnimTexture(t.bp_id) : this._getHeroSpriteTexture(t.bp_id);
      const atkName = hdAnim ? `${t.bp_id}_atk` : null;
      const spriteMat = this._makeAnimSpriteMaterial({
        map: tex,
        color: 0xffffff,
        transparent: true,
        alphaTest: hdAnim ? 0.08 : 0.16,
        side: THREE.DoubleSide,
      });
      const spriteMesh = new THREE.Mesh(this.geo.planeSeg, spriteMat);
      spriteMesh.position.y = spriteSize * 0.48;
      spriteMesh.scale.set(spriteSize, spriteSize, 1);
      spritePivot.add(spriteMesh);

      // Slash heroes leave glowing after-images when they lunge (uses idle tex until atk frame lazy-loads!)
      const ghosts = [];
      if (animStyle === "slash") {
        for (let g = 0; g < 2; g++) {
          const gm = new THREE.Mesh(
            this.geo.plane1,
            new THREE.MeshBasicMaterial({
              map: tex,
              color: accentHex,
              transparent: true,
              opacity: 0,
              alphaTest: 0.04,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
              side: THREE.DoubleSide,
            })
          );
          gm.position.set(0, spriteSize * 0.48, -0.6 - g * 0.3);
          gm.scale.set(spriteSize, spriteSize, 1);
          gm.visible = false;
          spritePivot.add(gm);
          ghosts.push(gm);
        }
      }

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

      // Spell-casters & ki fighters: rotating rune circle under their feet + converging charge sparks
      let magicCircle = null;
      let chargeOrbs = null;
      if (animStyle === "cast" || animStyle === "ki") {
        magicCircle = new THREE.Mesh(
          this.geo.plane1,
          new THREE.MeshBasicMaterial({
            map: this._getMagicCircleTexture(),
            color: accentHex,
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        );
        magicCircle.rotation.x = -Math.PI * 0.5;
        magicCircle.position.y = pedH + 0.45;
        magicCircle.scale.setScalar(spriteSize * 0.8);
        magicCircle.visible = false;
        root.add(magicCircle);

        chargeOrbs = new THREE.Group();
        const orbMat = new THREE.MeshBasicMaterial({ color: accentHex, transparent: true, opacity: 0.95 });
        const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        for (let k = 0; k < 4; k++) {
          const orb = new THREE.Mesh(this.geo.octa, k % 2 ? coreMat : orbMat);
          orb.scale.setScalar(1.9);
          chargeOrbs.add(orb);
        }
        chargeOrbs.visible = false;
        root.add(chargeOrbs);
      }

      // Passive Aura Ground Ring (Slow/Shred/Damage/Speed auras)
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
        ultHalo,
        animParts,
        recoil: 0,
        baseH: pedH,
        weaponY,
        spriteSize,
        animStyle,
        faceSign: 1,
        ghosts,
        magicCircle,
        chargeOrbs,
        hdAnim,
        texIdle: tex,
        texAtk: null,
        atkName,
        lastFire: -1e9,
        charge: 0,
        castFlare: 0,
        idleSeed: Math.random() * 10,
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
        cyber_ark: 0xe2e8f0,
        cursed_domain: 0x141322,
        cosmic_ki: 0x4b5563,
        astral_hero: 0x334155,
        abyss_legion: 0x2a0f14,
      };
      const baseMat = new THREE.MeshStandardMaterial({
        color: baseColorMap[theme] || 0x263143,
        roughness: theme === "astral_pylon" || theme === "gold_cartel" || theme === "cyber_ark" ? 0.28 : 0.65,
        metalness: theme === "astral_pylon" || theme === "gold_cartel" || theme === "astral_hero" || theme === "cyber_ark" ? 0.72 : 0.28,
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
      } else if (theme === "cyber_ark") {
        // Futuristic Ark Valkyrie neon-pink holographic tactical ring + orbiting cyan target drone!
        const arkRing = new THREE.Mesh(
          new THREE.TorusGeometry(14.2, 0.95, 8, 24),
          new THREE.MeshBasicMaterial({ color: 0xec4899 })
        );
        arkRing.rotation.x = Math.PI * 0.5;
        arkRing.position.y = pedH + 0.8;
        root.add(arkRing);
        animParts.push({ mesh: arkRing, kind: "bob", baseY: pedH + 1.1, amp: 1.0 });

        const droneOrbit = new THREE.Group();
        droneOrbit.position.y = pedH + 16;
        const drone = new THREE.Mesh(this.geo.octa, new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
        drone.scale.setScalar(2.6);
        drone.position.set(15.5, 0, 0);
        droneOrbit.add(drone);
        root.add(droneOrbit);
        animParts.push({ mesh: droneOrbit, kind: "spinY", speed: 2.6 });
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
      } else if (theme === "cyber_ark") {
        // Futuristic Ark Valkyrie neon-pink holographic tactical ring + orbiting cyan target drone!
        const arkRing = new THREE.Mesh(
          new THREE.TorusGeometry(14.2, 0.95, 8, 24),
          new THREE.MeshBasicMaterial({ color: 0xec4899 })
        );
        arkRing.rotation.x = Math.PI * 0.5;
        arkRing.position.y = pedH + 0.8;
        root.add(arkRing);
        animParts.push({ mesh: arkRing, kind: "bob", baseY: pedH + 1.1, amp: 1.0 });

        const droneOrbit = new THREE.Group();
        droneOrbit.position.y = pedH + 16;
        const drone = new THREE.Mesh(this.geo.octa, new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
        drone.scale.setScalar(2.6);
        drone.position.set(15.5, 0, 0);
        droneOrbit.add(drone);
        root.add(droneOrbit);
        animParts.push({ mesh: droneOrbit, kind: "spinY", speed: 2.6 });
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
      const hdAnim = this._hasAnim(`${spriteKey}_0`);
      const spriteSize = (isFinal ? 78 : isBoss ? 62 : c.bonus ? 44 : isSwarm ? 31 : 39) * (hdAnim ? 1.3 : 1);
      const frames = hdAnim ? [this._getAnimTexture(`${spriteKey}_0`), null, null, null] : null;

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

      const bodyMat = this._makeAnimSpriteMaterial({
        map: frames ? frames[0] : this._getWorldSpriteTexture(spriteKey),
        color: 0xffffff,
        transparent: true,
        alphaTest: hdAnim ? 0.08 : 0.16,
        side: THREE.DoubleSide,
      });
      const spriteMesh = new THREE.Mesh(this.geo.planeSeg, bodyMat);
      spriteMesh.position.y = spriteSize * 0.48;
      spriteMesh.scale.set(spriteSize, spriteSize, 1);
      tiltGroup.add(spriteMesh);

      // Crisp white hit-flash overlay sprite (blinks cleanly on impact!)
      const flashMat = this._makeAnimSpriteMaterial(
        {
          map: frames ? frames[0] : this._getWorldSpriteTexture(spriteKey),
          color: 0xffffff,
          transparent: true,
          opacity: 0.0,
          alphaTest: 0.18,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        },
        bodyMat.userData.u
      );
      const flashMesh = new THREE.Mesh(this.geo.planeSeg, flashMat);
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
        spriteKey,
        kind: isAir
          ? "air"
          : isBoss
          ? "boss"
          : spriteKey === "creep_wolf"
          ? "gallop"
          : spriteKey === "creep_phantom"
          ? "ghost"
          : spriteKey === "creep_tank"
          ? "tank"
          : "walk",
        walkPhase: Math.random() * Math.PI * 2,
        lastStepS: 1,
        spawnT: 1,
        hitKick: 0,
        lastDist: undefined,
        hdAnim,
        frames,
        frameIdx: 0,
        shadow: shadowDisk,
      };
    }

    /** Acquire a reusable volumetric 3D beam cylinder between two 3D points. */
    _createVolumetricSegment(p1, p2, radius, colorHex, opacity = 0.92) {
      this._dirVec.subVectors(p2, p1);
      const len = Math.max(1, this._dirVec.length());
      this._midVec.addVectors(p1, p2).multiplyScalar(0.5);
      this._dirVec.normalize();
      this._quat.setFromUnitVectors(this._upVec, this._dirVec);

      const group = this._acquireFxPool("beam");
      group.position.copy(this._midVec);
      group.quaternion.copy(this._quat);
      group.scale.set(1, 1, 1);

      const outer = group.userData._outer;
      outer.material.color.setHex(colorHex);
      outer.material.opacity = opacity * 0.55;
      outer.scale.set(radius * 2.1, len, radius * 2.1);

      const core = group.userData._core;
      core.material.opacity = opacity;
      core.scale.set(radius * 0.85, len, radius * 0.85);
      return group;
    }

    /** Expanding flat 3D ground shockwave torus ring for juicy impacts! */
    _spawnShockwaveRing(x, y, z, maxR, colorHex, dur = 0.34) {
      if (this.shockwaves.length >= 48) return;
      const ring = this._acquireFxPool("ring");
      ring.material.color.setHex(colorHex);
      ring.material.opacity = 0.92;
      ring.position.set(x, y, z);
      ring.scale.setScalar(4);
      this.shockwaves.push({ mesh: ring, poolName: "ring", maxR, t: 0, dur });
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
    ingestAllFx(lanes, myPid, speed, paused) {
      this.lastSnapTime = performance.now();
      this.simSpeed = speed || 1.0;
      this.paused = !!paused;
      if (!lanes || !lanes.length) return;
      this._updateVisibleSectors();
      const focusPid = this.getCameraFocusPlayerId();
      const cullRivals = this._qualityPreset && this._qualityPreset.cullRivalFx && this.sectors.length > 1;
      for (const lane of lanes) {
        if (!lane.fx || !lane.fx.length) continue;
        const isMine = lane.player_id === myPid;
        // Skip off-screen sectors (and rival FX on Low quality) except leak flash alerts for own lane
        const inView = this.visibleSectorIds.size === 0 || this.visibleSectorIds.has(lane.player_id);
        if (!inView && !isMine) continue;
        if (cullRivals && !isMine && lane.player_id !== focusPid && this.camZoom < 1.5) continue;
        const sec = this.sectorByPid.get(lane.player_id);
        const ox = sec ? sec.ox : 0;
        const oz = sec ? sec.oz : 0;
        const playAudio = isMine || lane.player_id === focusPid;
        this._ingestLaneFx(lane.player_id, lane.fx, ox, oz, playAudio, isMine, inView);
      }
    }

    ingestFx(fxList, speed, paused) {
      this.lastSnapTime = performance.now();
      this.simSpeed = speed || 1.0;
      this.paused = !!paused;
      if (!fxList || !fxList.length) return;
      const pid = this.sectors.length ? this.sectors[0].player_id : "_default";
      this._ingestLaneFx(pid, fxList, 0, 0, true, true, true);
    }

    _ingestLaneFx(pid, fxList, ox, oz, playAudio, isMine, inView = true) {
      const multi = this.sectors.length > 1;
      const qScale = this._qualityPreset ? this._qualityPreset.fxScale : 1.0;
      const projCap = Math.max(24, Math.round((multi ? 180 : 110) * qScale));
      const slashCap = Math.max(12, Math.round((multi ? 65 : 40) * qScale));
      const expCap = Math.max(10, Math.round((multi ? 70 : 45) * qScale));

      for (const ev of fxList) {
        if (!inView) {
          if (ev.kind === "leak" && isMine) {
            this.leakFlash = 0.5;
            this.shakeTime = 0.22;
            this.shakeAmp = 8.5;
            if (window.SoundEngine) window.SoundEngine.playLeak();
          }
          continue;
        }
        if (ev.kind === "proj") {
          const col = new THREE.Color(ev.color || "#38bdf8").getHex();
          const tKey = ev.tid ? `${pid}:${ev.tid}` : null;
          const tRec = tKey ? this.towerMeshes.get(tKey) : null;
          const startY = tRec ? TERRACE_H + (tRec.weaponY || 22) : 34;
          const wx1 = ox + ev.x1;
          const wz1 = oz + ev.y1;
          const wx2 = ox + ev.x2;
          const wz2 = oz + ev.y2;
          const p1 = new THREE.Vector3(wx1, startY, wz1);
          const p2 = new THREE.Vector3(wx2, 14, wz2);

          if (tRec) {
            tRec.recoil = 1.0;
            tRec.lastFire = performance.now();
            if (tRec.magicCircle) tRec.castFlare = 1.0;
            if (this._isNearCamera(wx1, wz1)) {
              const aimA = Math.atan2(wz2 - wz1, wx2 - wx1);
              if (tRec.animStyle === "gun" && Math.random() < 0.65) {
                this._spawnShellCasing(wx1, startY, wz1, aimA);
              } else if (tRec.animStyle === "cannon") {
                this._spawnDustPuff(wx1 + Math.cos(aimA) * 16, wz1 + Math.sin(aimA) * 16, 0.9, 0x9ca3af, 2, startY);
              }
            }
          }

          if (ev.cid) {
            const cRec = this.creepMeshes.get(`${pid}:${ev.cid}`);
            if (cRec) {
              cRec.hitFlash = 0.085;
              cRec.hitKick = Math.max(cRec.hitKick || 0, ev.crit ? 1 : 0.55);
            }
          }

          if (ev.style === "beam" || ev.style === "lightning") {
            if (this.projectiles.length < projCap) {
              const rad = ev.crit ? 3.2 : 1.9;
              const beam = this._createVolumetricSegment(p1, p2, rad, ev.crit ? 0xfacc15 : col, 0.96);
              this.projectiles.push({ mesh: beam, poolName: "beam", isBeam: true, t: 0, dur: 0.19 });
            }
            this._spawnShockwaveRing(wx2, 8, wz2, ev.crit ? 36 : 22, ev.crit ? 0xfacc15 : col, 0.24);
            this._spawn3DBurst(wx2, 16, wz2, col, multi ? 3 : 5, 80);
          } else if (ev.style === "slash") {
            if (this.slashes.length < slashCap) {
              const slashMesh = this._acquireFxPool("slash");
              const baseR = ev.crit ? 22 : 16;
              slashMesh.material.color.setHex(ev.crit ? 0xfef08a : col);
              slashMesh.material.opacity = 0.96;
              slashMesh.position.set(wx2, 16, wz2);
              slashMesh.rotation.set(Math.PI * 0.35 + (Math.random() - 0.5) * 0.6, 0, Math.atan2(wz2 - wz1, wx2 - wx1) - 1.2);
              slashMesh.scale.setScalar(baseR);
              this.slashes.push({ mesh: slashMesh, poolName: "slash", baseR, t: 0, dur: 0.22 });
            }
            this._spawn3DBurst(wx2, 16, wz2, ev.crit ? 0xfacc15 : col, multi ? 3 : 6, 95);
          } else if (this.projectiles.length < projCap) {
            const pName = ev.style === "glaive" ? "projGlaive" : "projSphere";
            const g = this._acquireFxPool(pName);
            const isKi = ev.style === "ki";
            const isCannon = ev.style === "cannon";
            const sz = isKi ? 8.2 : isCannon ? 6.4 : ev.crit ? 5.2 : 4.0;

            g.userData._outer.material.color.setHex(ev.crit ? 0xfef08a : col);
            g.userData._outer.material.opacity = 0.9;
            g.userData._outer.scale.set(sz, sz, isCannon || isKi || ev.style === "glaive" ? sz : sz * 2.8);
            g.userData._core.scale.setScalar(sz * 0.56);
            g.position.copy(p1);
            g.rotation.set(0, 0, 0);
            g.lookAt(p2);

            this.projectiles.push({
              mesh: g,
              poolName: pName,
              p1,
              p2,
              arc: isCannon ? 64 : isKi ? 24 : 10,
              spin: ev.style === "glaive",
              t: 0,
              dur: isCannon ? 0.26 : isKi ? 0.24 : 0.18,
            });
            if (this.projectiles.length < projCap) {
              const tracer = this._createVolumetricSegment(p1, p2, isKi ? 1.8 : 1.05, ev.crit ? 0xfef08a : col, 0.52);
              this.projectiles.push({ mesh: tracer, poolName: "beam", isBeam: true, t: 0, dur: 0.13 });
            }
            this._spawn3DBurst(wx2, 15, wz2, ev.crit ? 0xfacc15 : col, isKi || isCannon ? 5 : 2, 85);
            if (isKi || isCannon) {
              this._spawnShockwaveRing(wx2, 5, wz2, isKi ? 32 : 24, col, 0.25);
            }
          }

          if (ev.splash > 0) {
            if (this.explosions.length < expCap) {
              const dome = this._acquireFxPool("exp");
              dome.material.color.setHex(col);
              dome.material.opacity = 0.44;
              dome.position.set(wx2, 10, wz2);
              dome.scale.setScalar(Math.max(1, ev.splash * 0.14));
              this.explosions.push({ mesh: dome, poolName: "exp", maxR: ev.splash * 0.68, t: 0, dur: 0.34 });
            }
            this._spawnShockwaveRing(wx2, 4, wz2, ev.splash * 0.85, col, 0.36);
            this._spawn3DBurst(wx2, 14, wz2, col, multi ? 5 : 10, 115);

            if (playAudio) {
              this.flashLight.color.setHex(col);
              this.flashLight.position.set(wx2, 38, wz2);
              this.flashLight.intensity = 3.2;
            }
          }
          if (ev.crit) {
            this._spawnShockwaveRing(wx2, 6, wz2, 42, 0xfacc15, 0.30);
            this._spawn3DBurst(wx2, 18, wz2, 0xfacc15, multi ? 5 : 9, 110);
            if (isMine) {
              this.shakeTime = Math.max(this.shakeTime, 0.10);
              this.shakeAmp = Math.max(this.shakeAmp, 4.5);
            }
          }
          if (playAudio && window.SoundEngine) window.SoundEngine.playShot(ev.style, ev.crit);
        } else if (ev.kind === "chain" && ev.points && ev.points.length >= 2) {
          const col = new THREE.Color(ev.color || "#38bdf8").getHex();
          for (let j = 0; j < ev.points.length - 1; j++) {
            const a = new THREE.Vector3(ox + ev.points[j][0], 18, oz + ev.points[j][1]);
            const b = new THREE.Vector3(ox + ev.points[j + 1][0], 18, oz + ev.points[j + 1][1]);
            const mid = new THREE.Vector3(
              (a.x + b.x) * 0.5 + (Math.random() - 0.5) * 20,
              26 + Math.random() * 14,
              (a.z + b.z) * 0.5 + (Math.random() - 0.5) * 20
            );
            const seg1 = this._createVolumetricSegment(a, mid, 1.7, col, 0.96);
            this.projectiles.push({ mesh: seg1, poolName: "beam", isBeam: true, t: 0, dur: 0.22 });
            const seg2 = this._createVolumetricSegment(mid, b, 1.7, col, 0.96);
            this.projectiles.push({ mesh: seg2, poolName: "beam", isBeam: true, t: 0, dur: 0.22 });
            this._spawn3DBurst(b.x, 18, b.z, col, 2, 65);
          }
        } else if (ev.kind === "upgrade") {
          const col = new THREE.Color(ev.color || "#facc15").getHex();
          const wx = ox + ev.x;
          const wz = oz + ev.y;
          this._spawnShockwaveRing(wx, TERRACE_H + 4, wz, 48, col, 0.42);
          this._spawn3DBurst(wx, TERRACE_H + 22, wz, 0xfacc15, multi ? 8 : 16, 125);
          if (playAudio) {
            this.flashLight.color.setHex(col);
            this.flashLight.position.set(wx, 48, wz);
            this.flashLight.intensity = 3.2;
          }
        } else if (ev.kind === "gold" || ev.kind === "crit" || ev.kind === "text" || ev.kind === "leak") {
          const wx = ox + ev.x;
          const wz = oz + ev.y;
          if (this.floats.length < 180) {
            this.floats.push({
              wx: wx + (Math.random() - 0.5) * 14,
              wy: ev.kind === "crit" ? 30 : 22,
              wz,
              text: ev.text,
              color: ev.color,
              big: ev.kind === "crit" || ev.kind === "leak",
              t: 0,
              dur: ev.kind === "crit" ? 0.72 : 0.88,
            });
          }
          if (ev.kind === "gold") {
            this._spawn3DBurst(wx, 14, wz, 0xfacc15, multi ? 2 : 5, 75);
          } else if (ev.kind === "leak" && isMine) {
            this.leakFlash = 0.5;
            this.shakeTime = 0.22;
            this.shakeAmp = 8.5;
            if (window.SoundEngine) window.SoundEngine.playLeak();
          }
        }
      }
    }

    _spawn3DBurst(x, y, z, colorHex, count, speed) {
      const cap = Math.round(160 * (this._qualityPreset ? this._qualityPreset.fxScale : 1));
      if (this.particles.length >= cap) return;
      const n = Math.max(1, Math.round(count * (this._qualityPreset ? this._qualityPreset.fxScale : 1)));
      for (let i = 0; i < n; i++) {
        const m = this._acquireFxPool("partOcta");
        m.material.color.setHex(colorHex);
        m.material.opacity = 1;
        m.rotation.set(0, 0, 0);
        const bs = 1.8 + Math.random() * 1.8;
        m.scale.setScalar(bs);
        m.position.set(x, y, z);
        const a = Math.random() * Math.PI * 2;
        const spd = speed * (0.35 + Math.random() * 0.7);
        this.particles.push({
          mesh: m,
          poolName: "partOcta",
          vx: Math.cos(a) * spd,
          vy: 35 + Math.random() * 65,
          vz: Math.sin(a) * spd,
          t: 0,
          baseScale: bs,
          dur: 0.32 + Math.random() * 0.24,
        });
      }
    }

    clearFx() {
      for (const obj of [...this.projectiles, ...this.explosions, ...this.shockwaves, ...this.slashes, ...this.chains, ...this.particles]) {
        this._releaseFxPool(obj);
      }
      this.projectiles.length = 0;
      this.explosions.length = 0;
      this.shockwaves.length = 0;
      this.slashes.length = 0;
      this.chains.length = 0;
      this.particles.length = 0;
      this.floats.length = 0;
      for (const rec of this.dyingCreeps) this.scene.remove(rec.group);
      this.dyingCreeps.length = 0;
      for (const rec of this.towerMeshes.values()) this.scene.remove(rec.group);
      this.towerMeshes.clear();
      for (const rec of this.creepMeshes.values()) this.scene.remove(rec.group);
      this.creepMeshes.clear();
    }

    // =========================================================================
    // Main 60 FPS Render Loop (Unified All-Players 3D Scene + Synced 2D HUD!)
    _updateVisibleSectors() {
      this.visibleSectorIds.clear();
      this._visibleSectors.length = 0;
      if (!this.sectors.length) return;
      this.camera.updateMatrixWorld();
      this._projScreenMat.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
      this._frustum.setFromProjectionMatrix(this._projScreenMat);
      for (const s of this.sectors) {
        this._secBox.min.set(s.ox - 120, -40, s.oz - 120);
        this._secBox.max.set(s.ox + this.mapW + 120, 240, s.oz + this.mapH + 120);
        if (this._frustum.intersectsBox(this._secBox)) {
          this.visibleSectorIds.add(s.player_id);
          this._visibleSectors.push(s);
        }
      }
    }

    getAoiSectorIds() {
      const out = new Set(this.visibleSectorIds);
      if (this.sectors.length && this.camTarget.distanceToSquared(this.camGoal) > 4) {
        const gx = this.camGoal.x;
        const gz = this.camGoal.z;
        for (const s of this.sectors) {
          if (gx >= s.ox - 240 && gx <= s.ox + this.mapW + 240 && gz >= s.oz - 240 && gz <= s.oz + this.mapH + 240) {
            out.add(s.player_id);
          }
        }
      }
      return out;
    }

    _isPointVisible(x, z) {
      for (let i = 0; i < this._visibleSectors.length; i++) {
        const s = this._visibleSectors[i];
        if (x >= s.ox - 120 && x <= s.ox + this.mapW + 120 && z >= s.oz - 120 && z <= s.oz + this.mapH + 120) {
          return true;
        }
      }
      return this._visibleSectors.length === 0;
    }

    // =========================================================================
    render(lanesOrLane, uiState, dtSec, meta = null) {
      const now = performance.now();
      const lanes = Array.isArray(lanesOrLane) ? lanesOrLane : lanesOrLane ? [lanesOrLane] : [];
      const ownLane = (meta && meta.ownLane) || lanes[0] || null;
      const standings = (meta && meta.standings) || [];
      const myPid = meta ? meta.myPid : ownLane ? ownLane.player_id : null;
      const buildersById = (meta && meta.buildersById) || null;
      this._frameDt = Math.min(0.1, dtSec || 0.016);
      this._myPid = myPid;

      // Smooth camera glide (when clicking a player card, Space, or Overview!) + shake
      let camDirty = false;
      const glideAlpha = Math.min(1, dtSec * 9.5);
      if (this.camTarget.distanceToSquared(this.camGoal) > 0.25) {
        this.camTarget.lerp(this.camGoal, glideAlpha);
        camDirty = true;
      }
      if (Math.abs(this.camZoom - this.camZoomGoal) > 0.002) {
        this.camZoom += (this.camZoomGoal - this.camZoom) * glideAlpha;
        camDirty = true;
      }
      if (this.shakeTime > 0) {
        this.shakeTime = Math.max(0, this.shakeTime - dtSec);
        camDirty = true;
      }
      if (camDirty) this._updateCamera();
      this._updateVisibleSectors();

      // Animate torches, portals, crossroads, snow, and explosion flash decay (only inside visible camera frustum!)
      if (this.flashLight.intensity > 0.02) {
        this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dtSec * 12);
      }
      const camPos = this.camera.position;
      const lowQ = this.quality === "low";
      for (const pb of this.propBillboards) {
        if (!this._isPointVisible(pb.x, pb.z)) continue;
        pb.holder.rotation.y = Math.atan2(camPos.x - pb.x, camPos.z - pb.z);
        pb.tilt.rotation.x = -this.camPitch * 0.56;
      }
      if (!lowQ) {
        for (const t of this.torchLights) {
          if (t.x !== undefined && !this._isPointVisible(t.x, t.z)) continue;
          const fl = 1 + 0.14 * Math.sin(now * 0.015 + t.phase);
          if (t.light) t.light.intensity = 1.45 * fl;
          if (!t.isSprite) t.flame.scale.set(1, fl, 1);
        }
        for (const p of this.portalObjects) {
          if (p.x !== undefined && !this._isPointVisible(p.x, p.z)) continue;
          if (p.kind === "spawn") {
            if (p.light) p.light.intensity = 2.1 + 0.5 * Math.sin(now * 0.008);
          } else {
            p.mesh.position.y = (p.baseY || 37) + Math.sin(now * 0.004) * 2.6;
            if (p.halo) p.halo.rotation.z = -now * 0.0025;
          }
        }
        for (const cr of this.crossroadRings) {
          if (!this._isPointVisible(cr.position.x, cr.position.z)) continue;
          cr.material.opacity = 0.45 + 0.25 * Math.sin(now * 0.004);
        }
      }
      this._updateSnow(dtSec);

      // Sync ALL players' 3D Towers, Creeps & Helpers on ONE unified world (off-screen sectors culled!)
      let hoveredCreep = null;
      if (lanes.length) {
        this._syncTowers3D(lanes, myPid, dtSec, now);
        hoveredCreep = this._syncCreeps3D(lanes, uiState, now);
        this._syncHelpers3D(lanes, ownLane, myPid, uiState);
        this._updateDyingCreeps(this._frameDt);
      } else {
        this.hoverBox.visible = false;
        this.rangeCircle.visible = false;
        this.rangeDisk.visible = false;
        this.auraCircle.visible = false;
        this.selectRing.visible = false;
      }

      // Update 3D FX
      this._update3DFx(dtSec);

      // 1. Render Full Unified 3D PBR Scene!
      this.renderer.render(this.scene, this.camera);

      // 2. Render Crisp High-DPI 2D Overlay (Sector Banners, HP Bars, Floating Gold, Unified Minimap!)
      this._renderHudOverlay(lanes, ownLane, standings, myPid, buildersById, uiState, hoveredCreep, dtSec, now);
    }

    _updateSnow(dt) {
      if (!this.snowPoints || !this.snowPoints.visible) return;
      const pos = this.snowPoints.geometry.attributes.position;
      const cx = this.camTarget.x;
      const cz = this.camTarget.z;
      const span = 1200 * Math.max(1.0, this.camZoom * 0.85);
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i) + 9 * dt;
        let y = pos.getY(i) - 24 * dt;
        let z = pos.getZ(i);
        if (y < 0 || Math.abs(x - cx) > span || Math.abs(z - cz) > span) {
          y = 240 + Math.random() * 80;
          x = cx + (Math.random() - 0.5) * span * 1.6;
          z = cz + (Math.random() - 0.5) * span * 1.4;
        }
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true;
    }

    _syncTowers3D(lanes, myPid, dt, now) {
      const seen = new Set();
      const camPos = this.camera.position;
      const allowUltLight = this.sectors.length <= 2;

      for (const lane of lanes) {
        const pid = lane.player_id;
        const secVis = this.visibleSectorIds.size === 0 || this.visibleSectorIds.has(pid);
        const sec = this.sectorByPid.get(pid);
        const ox = sec ? sec.ox : 0;
        const oz = sec ? sec.oz : 0;
        for (const t of lane.towers) {
          const key = `${pid}:${t.id}`;
          seen.add(key);
          const sig = `${t.bp_id}`;
          let rec = this.towerMeshes.get(key);
          if (!secVis) {
            if (rec) rec.group.visible = false;
            continue;
          }
          if (!rec || rec.sig !== sig) {
            if (rec) this.scene.remove(rec.group);
            rec = this._createTower3D(t, ox, oz, allowUltLight || pid === myPid);
            rec.sig = sig;
            this.scene.add(rec.group);
            this.towerMeshes.set(key, rec);
          }
          rec.group.visible = true;
          const wx = ox + t.x;
          const wz = oz + t.y;
          const yaw = Math.atan2(camPos.x - wx, camPos.z - wz);
          rec.billboard.rotation.y = yaw;
          if (rec.tiltGroup) rec.tiltGroup.rotation.x = -this.camPitch * 0.62;

          const ang = t.angle || 0;
          const screenRightDot = Math.cos(ang) * Math.cos(yaw) - Math.sin(ang) * Math.sin(yaw);
          if (screenRightDot < -0.08) rec.faceSign = -1;
          else if (screenRightDot > 0.08) rec.faceSign = 1;
          const faceSign = rec.faceSign || 1;

          const sz = rec.spriteSize || 44;
          const style = rec.animStyle;
          const u = rec.spriteMat.userData.u;
          const phase = now * 0.0055 + t.id * 1.37;
          const idleBreath = Math.sin(phase) * 0.032;

          // Predict the next shot from attack speed so heroes visibly WIND UP before every strike / spell
          const spdMul = this.paused ? 0.0001 : Math.max(0.25, this.simSpeed || 1);
          const period = 1000 / Math.max(0.2, (t.attack_speed || 1) * spdMul);
          const sinceFire = now - (rec.lastFire || -1e9);
          const inCombat = sinceFire < period * 2.4;
          const windup = Math.min(280, period * 0.5);
          const untilNext = period - sinceFire;
          const chargeTarget =
            inCombat && rec.recoil <= 0.05 && untilNext < windup ? Math.min(1, Math.max(0, 1 - untilNext / windup)) : 0;
          rec.charge += (chargeTarget - rec.charge) * Math.min(1, dt * 18);
          const c = rec.charge;
          const isCaster = style === "cast" || style === "ki";

          // Idle life: breathing, weight-shift sway, casters hover above their rune
          let lean = Math.sin(phase * 0.5 + rec.idleSeed) * 0.03;
          let leg = 0;
          let wave = 0;
          let liftY = isCaster ? 1.6 + Math.sin(phase * 0.8) * 1.6 : 0;
          let scaleX = 1;
          let scaleY = 1 + idleBreath;
          let rotZ = 0;
          let dist = 0;

          // Wind-up / charge (anticipation)
          if (c > 0.01) {
            if (style === "slash") {
              lean -= 0.17 * c;
              rotZ += faceSign * 0.16 * c;
              scaleY *= 1 - 0.07 * c;
              scaleX *= 1 + 0.05 * c;
              dist -= 2.2 * c;
            } else if (style === "bow") {
              lean -= 0.1 * c;
              scaleX *= 1 - 0.06 * c;
            } else if (style === "gun" || style === "cannon") {
              lean -= 0.045 * c;
              scaleY *= 1 - 0.03 * c;
            } else {
              liftY += 5.5 * c;
              wave = 0.025 * c;
              scaleY *= 1 + 0.05 * c;
            }
          }

          // Release / strike
          if (rec.recoil > 0) {
            const decay = rec.hdAnim ? Math.max(4.6, 1400 / period) : style === "slash" ? 5.4 : 7.0;
            rec.recoil = Math.max(0, rec.recoil - dt * decay);
            const p = 1 - rec.recoil;
            const w = Math.sin(p * Math.PI);
            if (style === "gun") {
              dist -= w * 3.6;
              lean -= w * 0.1;
              scaleX *= 1 + w * 0.06;
            } else if (style === "cannon") {
              dist -= w * 6.0;
              lean -= w * 0.17;
              scaleY *= 1 - w * 0.1;
              scaleX *= 1 + w * 0.1;
            } else if (style === "bow") {
              lean += w * 0.11;
              scaleX *= 1 + w * 0.08;
            } else if (style === "slash") {
              dist += w * 9.0;
              lean += w * 0.27;
              rotZ -= faceSign * w * 0.3;
              scaleX *= 1 + w * 0.18;
              scaleY *= 1 - w * 0.06;
              liftY += w * 3.5;
              leg = w * 0.12;
            } else {
              lean += w * 0.15;
              wave = 0.05 * w;
              scaleY *= 1 + w * 0.06;
              liftY += (1 - p) * 4.0;
            }
          }

          // HD frame swap: lazy-load attack frame on first visible strike, swap only once decoded (zero flicker!)
          if (rec.hdAnim) {
            if (rec.recoil > 0.12 && !rec.texAtk && rec.atkName) {
              rec.texAtk = this._getAnimTexture(rec.atkName);
            }
            if (rec.texAtk && rec.texAtk.image && !rec._ghostAtkSynced) {
              rec._ghostAtkSynced = true;
              for (const gm of rec.ghosts || []) gm.material.map = rec.texAtk;
            }
            const atkReady = rec.texAtk && rec.texAtk.image;
            const want = rec.recoil > 0.12 && atkReady ? rec.texAtk : rec.texIdle;
            if (rec.spriteMat.map !== want) rec.spriteMat.map = want;
            lean *= 0.6;
            leg = 0;
            wave *= 0.5;
          }
          // Smooth "paper flip" turning + damped lean so motion eases instead of snapping
          rec.faceX = rec.faceX === undefined ? faceSign : rec.faceX + (faceSign - rec.faceX) * Math.min(1, dt * 12);
          rec.leanS = (rec.leanS || 0) + (lean - (rec.leanS || 0)) * Math.min(1, dt * 16);

          rec.billboard.position.x = Math.cos(ang) * dist;
          rec.billboard.position.z = Math.sin(ang) * dist;
          rec.billboard.position.y = rec.baseH + liftY;
          const sxF = sz * scaleX * rec.faceX;
          const syF = sz * scaleY;
          rec.spriteMesh.scale.set(sxF, syF, 1);
          rec.spriteMesh.position.y = syF * 0.48;
          rec.spritePivot.rotation.z = rotZ;
          u.uLean.value = rec.leanS;
          u.uLeg.value = leg;
          u.uWave.value = wave;
          u.uPhase.value = now * 0.02;

          if (rec.muzzleFlash) {
            const showFlash = rec.recoil > 0.34 && style !== "slash";
            const kiCharge = style === "ki" && c > 0.25;
            rec.muzzleFlash.visible = showFlash || kiCharge;
            if (rec.muzzleFlash.visible) {
              rec.muzzleFlash.position.x = faceSign * sz * 0.38;
              rec.muzzleFlash.scale.setScalar(showFlash ? 0.75 + rec.recoil * 0.78 : 0.25 + c * 0.55);
              rec.muzzleFlash.rotation.z = now * 0.04;
            }
          }
          if (rec.magicCircle) {
            rec.castFlare = Math.max(0, (rec.castFlare || 0) - dt * 2.6);
            const op = Math.max(c * 0.85, rec.castFlare * 0.95, inCombat ? 0.14 : 0);
            rec.magicCircle.material.opacity = op;
            rec.magicCircle.visible = op > 0.02;
            rec.magicCircle.rotation.z += dt * (1.2 + c * 5 + rec.castFlare * 6);
            rec.magicCircle.scale.setScalar(sz * (rec.hdAnim ? 0.72 : 1) * (0.7 + c * 0.25 + rec.castFlare * 0.55));
          }
          if (rec.chargeOrbs) {
            const vis = c > 0.05;
            rec.chargeOrbs.visible = vis;
            if (vis) {
              rec.chargeOrbs.rotation.y += dt * (4 + c * 10);
              const r = 17 * (1 - c * 0.75);
              const n = rec.chargeOrbs.children.length;
              rec.chargeOrbs.children.forEach((o, i) => {
                const a = (i / n) * Math.PI * 2;
                o.position.set(Math.cos(a) * r, Math.sin(now * 0.01 + i) * 2.5, Math.sin(a) * r);
              });
              rec.chargeOrbs.position.set(rec.billboard.position.x, rec.baseH + liftY + sz * 0.5, rec.billboard.position.z);
            }
          }
          if (rec.ghosts && rec.ghosts.length) {
            const gw = rec.recoil > 0 ? Math.sin((1 - rec.recoil) * Math.PI) : 0;
            rec.ghosts.forEach((gm, gi) => {
              gm.visible = gw > 0.05;
              if (!gm.visible) return;
              gm.material.opacity = gw * (0.55 - gi * 0.2);
              gm.scale.set(sxF, syF, 1);
              gm.position.x = -faceSign * (gi + 1) * gw * 7.5;
              gm.position.y = syF * 0.48;
            });
          }
          for (const ap of rec.animParts || []) {
            if (ap.kind === "spinY") ap.mesh.rotation.y += dt * ap.speed;
            else if (ap.kind === "bob") ap.mesh.position.y = ap.baseY + Math.sin(now * 0.005 + t.id) * ap.amp;
          }
          if (rec.ultHalo) rec.ultHalo.rotation.z = now * 0.002;
        }
      }
      for (const [key, rec] of this.towerMeshes.entries()) {
        if (!seen.has(key)) {
          this.scene.remove(rec.group);
          this.towerMeshes.delete(key);
        }
      }
    }

    _syncCreeps3D(lanes, uiState, now) {
      const elapsedSinceSnap = this.paused ? 0 : Math.min(0.14, (now - this.lastSnapTime) / 1000) * this.simSpeed;
      const seen = new Set();
      const aoiCulledPids = new Set();
      let hovered = null;
      let bestDist = 30;
      const camPos = this.camera.position;

      for (const lane of lanes) {
        const pid = lane.player_id;
        if (lane._inAoi === false) aoiCulledPids.add(pid);
        const secVis = this.visibleSectorIds.size === 0 || this.visibleSectorIds.has(pid);
        if (!secVis) {
          for (const c of lane.creeps) {
            const key = `${pid}:${c.id}`;
            seen.add(key);
            const rec = this.creepMeshes.get(key);
            if (rec) rec.group.visible = false;
          }
          continue;
        }
        const sec = this.sectorByPid.get(pid);
        const ox = sec ? sec.ox : 0;
        const oz = sec ? sec.oz : 0;

        for (const c of lane.creeps) {
          const key = `${pid}:${c.id}`;
          seen.add(key);
          let rec = this.creepMeshes.get(key);
          if (!rec) {
            rec = this._createCreep3D(c);
            this.scene.add(rec.group);
            this.creepMeshes.set(key, rec);
          }
          rec.group.visible = true;
          const interpDist = c.stun ? c.dist : c.dist + c.spd * elapsedSinceSnap;
          const [lx, lz, ang] = this.poseAlongPath(interpDist);
          const wx = ox + lx;
          const wz = oz + lz;
          c._rx = wx;
          c._ry = wz;
          c._pid = pid;
          if (rec.lastDist === undefined && c.dist < 60) {
            // Freshly spawned from the portal -> elastic pop-in + portal flash ring
            rec.spawnT = 0;
            if (this._isNearCamera(wx, wz)) this._spawnShockwaveRing(wx, 3, wz, rec.isBoss ? 40 : 22, 0xa855f7, 0.32);
          }
          rec.lastDist = interpDist;

          // ---- Procedural locomotion: walk cycle, gallop, heavy boss stomp, flying flap, ghost float ----
          const dtF = this._frameDt;
          const simMul = this.paused ? 0 : Math.max(0.25, this.simSpeed || 1);
          const moving = !c.stun && !this.paused;
          const kind = rec.kind;
          if (moving) {
            const kindRate = kind === "boss" ? 0.55 : kind === "gallop" ? 1.35 : kind === "tank" ? 0.7 : 1;
            rec.walkPhase += dtF * (3.2 + (c.spd || 60) * 0.075) * simMul * kindRate;
          }
          const sPh = Math.sin(rec.walkPhase);
          let hop = 0;
          let leg = 0;
          let lean = 0.05;
          let wave = 0;
          let rotZ = 0;
          let sxM = 1;
          let syM = 1;
          let baseY = 0;
          if (kind === "air") {
            baseY = 34 + Math.sin(now * 0.004 + c.id) * 4.5;
            const flap = Math.sin(now * 0.022 * Math.max(1, simMul * 0.7) + c.id);
            sxM = 1 + flap * 0.07;
            syM = 1 - flap * 0.05;
            rotZ = Math.sin(now * 0.003 + c.id) * 0.12;
            lean = 0.08;
            wave = 0.02 * flap;
          } else if (kind === "ghost") {
            baseY = 6 + Math.sin(now * 0.005 + c.id) * 3;
            wave = 0.05;
            lean = 0.1;
            rotZ = Math.sin(now * 0.003 + c.id) * 0.05;
          } else if (moving) {
            const amp = kind === "boss" ? 2.6 : kind === "gallop" ? 5.0 : kind === "tank" ? 1.2 : 3.4;
            hop = Math.abs(sPh) * amp;
            const contact = 1 - Math.abs(sPh);
            syM = 1 - contact * (kind === "boss" ? 0.08 : 0.06) + (1 - contact) * 0.03;
            sxM = 1 + contact * (kind === "boss" ? 0.06 : 0.04);
            leg = sPh * (kind === "gallop" ? 0.16 : kind === "tank" ? 0.04 : 0.11);
            lean = kind === "gallop" ? 0.12 : kind === "boss" ? 0.04 : 0.06;
            rotZ = sPh * (kind === "boss" ? 0.05 : kind === "tank" ? 0.02 : 0.075);
            const stepS = sPh >= 0 ? 1 : -1;
            if (stepS !== rec.lastStepS) {
              rec.lastStepS = stepS;
              this._onCreepFootstep(rec, wx, wz, pid);
            }
          } else if (c.stun) {
            rotZ = Math.sin(now * 0.02 + c.id) * 0.18;
            syM = 0.94;
            sxM = 1.04;
            lean = -0.04;
          }
          // Hit knock-back reaction
          if (rec.hitKick > 0) {
            rec.hitKick = Math.max(0, rec.hitKick - dtF * 6.5);
            lean -= rec.hitKick * 0.22;
            sxM *= 1 + rec.hitKick * 0.1;
            syM *= 1 - rec.hitKick * 0.08;
          }
          // Elastic spawn pop-in
          let spawnS = 1;
          if (rec.spawnT < 1) {
            rec.spawnT = Math.min(1, rec.spawnT + dtF * 3.2 * Math.max(1, simMul * 0.8));
            const s = rec.spawnT;
            spawnS = Math.max(0.05, 1 - Math.pow(1 - s, 3) * Math.cos(s * Math.PI * 2.5));
          }

          // HD walk-cycle frames: real stepping legs / wing flaps; procedural motion becomes subtle secondary motion
          if (rec.hdAnim) {
            const TAU = Math.PI * 2;
            let fi;
            if (kind === "air") fi = Math.floor((((now * 0.0085 * Math.max(1, simMul * 0.7) + c.id) % 4) + 4) % 4);
            else if (kind === "ghost") fi = Math.floor((((now * 0.005 + c.id) % 4) + 4) % 4);
            else if (moving) fi = Math.floor(((((rec.walkPhase * 1.3) / TAU) * 4) % 4 + 4) % 4);
            else fi = rec.frameIdx || 0;
            if (fi !== rec.frameIdx) {
              if (!rec.frames[fi]) {
                rec.frames[fi] = this._getAnimTexture(`${rec.spriteKey}_${fi}`);
              }
              const nextTex = rec.frames[fi] && rec.frames[fi].image ? rec.frames[fi] : rec.frames[0];
              rec.frameIdx = fi;
              rec.bodyMat.map = nextTex;
              rec.flashMat.map = nextTex;
            }
            leg = 0;
            hop *= 0.5;
            lean *= 0.55;
            rotZ *= 0.45;
          }
          rec.faceX = rec.faceX === undefined ? 1 : rec.faceX;
          rec.leanS = (rec.leanS || 0) + (lean - (rec.leanS || 0)) * Math.min(1, dtF * 14);
          if (rec.shadow) {
            const lift = kind === "air" ? 0.72 : 1 - Math.min(0.3, hop * 0.05);
            rec.shadow.scale.setScalar(lift);
          }

          const yaw = Math.atan2(camPos.x - wx, camPos.z - wz);
          rec.group.position.set(wx, 0, wz);
          rec.bodyGroup.position.y = baseY + hop;
          rec.bodyGroup.rotation.y = yaw;
          if (rec.tiltGroup) rec.tiltGroup.rotation.x = -this.camPitch * 0.60;

          const screenRightDot = Math.cos(ang) * Math.cos(yaw) - Math.sin(ang) * Math.sin(yaw);
          if (screenRightDot < -0.08) rec.faceSign = -1;
          else if (screenRightDot > 0.08) rec.faceSign = 1;
          const faceSign = rec.faceSign || 1;
          rec.faceX += (faceSign - rec.faceX) * Math.min(1, dtF * 12);
          const sz = (rec.spriteSize || 38) * spawnS;
          const sxW = sz * sxM;
          const syW = sz * syM;
          rec.spriteMesh.scale.set(sxW * rec.faceX, syW, 1);
          rec.spriteMesh.position.y = syW * 0.48;
          rec.spriteMesh.rotation.z = rotZ;
          const au = rec.bodyMat.userData.u;
          au.uLeg.value = leg;
          au.uLean.value = rec.leanS;
          au.uWave.value = wave;
          au.uPhase.value = now * 0.012 + c.id;
          if (kind === "ghost") rec.bodyMat.opacity = 0.72 + 0.2 * Math.sin(now * 0.006 + c.id);

          if (rec.hitFlash > 0) {
            rec.hitFlash = Math.max(0, rec.hitFlash - 0.016);
            rec.flashMesh.visible = rec.hitFlash > 0;
            rec.flashMesh.scale.set(sxW * 1.06 * rec.faceX, syW * 1.06, 1);
            rec.flashMesh.position.y = syW * 0.48;
            rec.flashMesh.rotation.z = rotZ;
            rec.flashMat.opacity = Math.min(0.92, rec.hitFlash * 11);
          } else if (rec.flashMesh) {
            rec.flashMesh.visible = false;
          }
          rec.bodyMat.color.setHex(c.slow ? 0x7dd3fc : 0xffffff);

          rec.slowMesh.visible = !!c.slow;
          rec.shredRing.visible = !!c.shred;
          rec.stunGroup.visible = !!c.stun;
          if (c.stun) rec.stunGroup.rotation.y = now * 0.008;

          const headY = baseY + hop + sz * 0.94;
          const [sx, sy, szNdc] = this.projectToScreen(wx, headY, wz);
          const [cx2, cy2] = this.projectToScreen(wx, baseY + hop + sz * 0.45, wz);
          c._sx = sx;
          c._sy = sy;
          c._szNdc = szNdc;
          c._cx = cx2;
          c._cy = cy2;

          if (uiState.hoverScreen && szNdc < 1) {
            const d = Math.hypot(uiState.hoverScreen.x - cx2, uiState.hoverScreen.y - cy2);
            if (d < bestDist) {
              bestDist = d;
              hovered = c;
            }
          }
        }
      }

      for (const [key, rec] of this.creepMeshes.entries()) {
        if (!seen.has(key)) {
          this.creepMeshes.delete(key);
          const sep = key.indexOf(":");
          const recPid = sep >= 0 ? key.slice(0, sep) : "";
          if (!aoiCulledPids.has(recPid) && rec.group.visible && rec.lastDist !== undefined && this.dyingCreeps.length < 48) {
            this._beginCreepDeath(rec, rec.lastDist >= this.pathTotalLen - 30);
          } else {
            this.scene.remove(rec.group);
          }
        }
      }
      return hovered;
    }

    _syncHelpers3D(lanes, ownLane, myPid, uiState) {
      const ts = this.tileSize;
      // Build ghost tile + range ring strictly on YOUR own sector!
      if (ownLane && ownLane.alive && uiState.buildBlueprint && uiState.hoverTile && uiState.hoverTile.playerId === myPid) {
        const sec = this.sectorByPid.get(myPid);
        const ox = sec ? sec.ox : 0;
        const oz = sec ? sec.oz : 0;
        const bp = uiState.buildBlueprint;
        const { col, row } = uiState.hoverTile;
        const occupied = ownLane.towers.some((t) => t.col === col && t.row === row);
        const valid = this.isBuildable(col, row) && !occupied && ownLane.gold >= bp.cost && ownLane.lumber >= bp.lumber_cost;
        const cx = ox + col * ts + ts * 0.5;
        const cz = oz + row * ts + ts * 0.5;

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

      // Selected tower range & aura circle (works on BOTH your own towers AND any rival's tower you click!)
      const selPid = uiState.selectedTowerPid || myPid;
      const selLane = lanes.find((l) => l.player_id === selPid) || ownLane;
      const sel = selLane && uiState.selectedTowerId ? selLane.towers.find((t) => t.id === uiState.selectedTowerId) : null;
      if (sel) {
        const sec = this.sectorByPid.get(selLane.player_id);
        const wx = (sec ? sec.ox : 0) + sel.x;
        const wz = (sec ? sec.oz : 0) + sel.y;

        this.selectRing.visible = true;
        this.selectRing.position.set(wx, TERRACE_H + 1.8, wz);

        this.rangeCircle.visible = true;
        this.rangeCircle.position.set(wx, TERRACE_H + 2.2, wz);
        this.rangeCircle.scale.setScalar(sel.range);
        this.rangeCircle.material.color.setHex(selLane.player_id === myPid ? 0xfacc15 : 0x38bdf8);

        this.rangeDisk.visible = true;
        this.rangeDisk.position.set(wx, TERRACE_H + 1.9, wz);
        this.rangeDisk.scale.setScalar(sel.range);
        this.rangeDisk.material.color.setHex(selLane.player_id === myPid ? 0xfacc15 : 0x38bdf8);

        if (sel.ability && sel.ability.aura_range) {
          this.auraCircle.visible = true;
          this.auraCircle.position.set(wx, TERRACE_H + 2.3, wz);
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
          this._releaseFxPool(pr);
          this.projectiles.splice(i, 1);
          continue;
        }
        const p = pr.t / pr.dur;
        if (pr.isBeam) {
          const fade = 1 - p;
          if (pr.mesh.userData && pr.mesh.userData._outer) {
            pr.mesh.userData._outer.material.opacity = fade * 0.55;
            pr.mesh.userData._core.material.opacity = fade * 0.96;
          }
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
          this._releaseFxPool(e);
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
          this._releaseFxPool(sw);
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
          this._releaseFxPool(sl);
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
          this._releaseFxPool(ch);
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
          this._releaseFxPool(pt);
          this.particles.splice(i, 1);
          continue;
        }
        pt.vy -= (pt.gravity !== undefined ? pt.gravity : 190) * dt;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y = Math.max(1, pt.mesh.position.y + pt.vy * dt);
        pt.mesh.position.z += pt.vz * dt;
        const a = 1 - pt.t / pt.dur;
        pt.mesh.material.opacity = a * (pt.maxOpacity || 1);
        if (pt.grow) pt.mesh.scale.setScalar(pt.baseScale * (1 + (pt.t / pt.dur) * 1.6));
        else pt.mesh.scale.setScalar(Math.max(0.2, (pt.baseScale || 2.7) * a));
        if (pt.spin) {
          pt.mesh.rotation.x += pt.spin * dt;
          pt.mesh.rotation.z += pt.spin * 0.7 * dt;
        }
      }
    }

    // =========================================================================
    // Crisp High-DPI 2D Overlay Projected over the Unified 3D World
    // =========================================================================
    _renderHudOverlay(lanes, ownLane, standings, myPid, buildersById, uiState, hoveredCreep, dtSec, now) {
      const ctx = this.hudCtx;
      const dpr = this.hudDpr || 1;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, this.viewW, this.viewH);

      if (!lanes.length) {
        ctx.restore();
        return;
      }

      const standingByPid = new Map(standings.map((s) => [s.id, s]));
      const multi = this.sectors.length > 1;

      // 0. Crisp Floating Sector Territory Nameplates above EVERY player's fortress!
      if (multi) {
        for (const lane of lanes) {
          const sec = this.sectorByPid.get(lane.player_id);
          if (!sec) continue;
          const [sx, sy, ndcZ] = this.projectToScreen(sec.cx, TERRACE_H + 34, sec.oz - 12);
          if (ndcZ >= 1 || sx < -180 || sx > this.viewW + 180 || sy < -60 || sy > this.viewH + 60) continue;
          const st = standingByPid.get(lane.player_id);
          const isMe = lane.player_id === myPid;
          const bIcon = st ? st.builder_icon : buildersById && buildersById[lane.builder_id] ? buildersById[lane.builder_id].icon : "🏰";
          const biomeTag = sec.biome ? ` [${sec.biome.label}]` : "";
          const rankTxt = st ? `#${st.rank} ` : "";
          const lifeTxt = lane.alive ? `❤️${lane.lives}` : "💀탈락";
          const stackTxt = lane.alive && lane.stacked_waves >= 2 ? ` 🔥x${lane.stacked_waves}` : "";
          const burstTxt = lane.alive && lane.full_burst ? " ⚡FULL BURST!" : "";
          const label = `${rankTxt}${bIcon} ${lane.name}${isMe ? " ★" : ""}${biomeTag}  ${lifeTxt} · ${lane.gold}G${stackTxt}${burstTxt}`;

          ctx.font = isMe ? "bold 11.5px sans-serif" : "bold 10.5px sans-serif";
          const tw = ctx.measureText(label).width;
          const bw = Math.max(138, tw + 22);
          const bh = 24;
          ctx.fillStyle = !lane.alive
            ? "rgba(30, 14, 18, 0.86)"
            : lane.full_burst
            ? "rgba(74, 16, 52, 0.94)"
            : isMe
            ? "rgba(15, 29, 54, 0.92)"
            : "rgba(9, 15, 28, 0.86)";
          ctx.strokeStyle = !lane.alive ? "#ef4444" : lane.full_burst ? "#f472b6" : isMe ? "#facc15" : lane.color || "#38bdf8";
          ctx.lineWidth = isMe || lane.full_burst ? 2 : 1.4;
          ctx.beginPath();
          ctx.roundRect(sx - bw * 0.5, sy - bh * 0.5, bw, bh, 7);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = !lane.alive ? "#fca5a5" : lane.full_burst ? "#fbcfe8" : isMe ? "#fef08a" : "#f1f5f9";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(label, sx, sy + 0.5);
        }
      } else if (ownLane && ownLane.full_burst) {
        // Solo Full Burst Hype Banner!
        const bLabel = "⚡ FULL BURST ACTIVE! (+28% 공격 · +35% 공속 · +15% 치명)";
        ctx.font = "bold 12px sans-serif";
        const tw = ctx.measureText(bLabel).width + 26;
        ctx.fillStyle = "rgba(74, 16, 52, 0.92)";
        ctx.strokeStyle = "#f472b6";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect((this.viewW - tw) * 0.5, 12, tw, 28, 14);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#fbcfe8";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(bLabel, this.viewW * 0.5, 26);
      }

      // 1. Ultimate Hero Badges across visible sectors
      for (const lane of lanes) {
        if (this.visibleSectorIds.size && !this.visibleSectorIds.has(lane.player_id)) continue;
        const sec = this.sectorByPid.get(lane.player_id);
        const ox = sec ? sec.ox : 0;
        const oz = sec ? sec.oz : 0;
        for (const t of lane.towers) {
          if (!t.is_ultimate && !t.is_shared) continue;
          const [sx, sy, ndcZ] = this.projectToScreen(ox + t.x, TERRACE_H + 3, oz + t.y + 14);
          if (ndcZ >= 1 || sx < -24 || sx > this.viewW + 24 || sy < -24 || sy > this.viewH + 24) continue;
          ctx.fillStyle = t.is_ultimate ? "#d97706" : (t.bp_id === "common_shred" ? "#dc2626" : "#0284c7");
          ctx.beginPath();
          ctx.roundRect(sx - 9, sy - 6, 18, 12, 3);
          ctx.fill();
          ctx.fillStyle = "#fff";
          ctx.font = "bold 8.5px sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(t.is_ultimate ? "★" : (t.bp_id === "common_shred" ? "방감" : "감속"), sx, sy + 0.5);
        }
      }

      // 2. Creep Overhead Warcraft III HP Bars + Focus Crosshair across ALL visible sectors
      const compactBars = this.camZoom > 1.75;
      for (const lane of lanes) {
        if (this.visibleSectorIds.size && !this.visibleSectorIds.has(lane.player_id)) continue;
        for (const c of lane.creeps) {
          if (c._sx === undefined || c._szNdc >= 1) continue;
          if (c._sx < -40 || c._sx > this.viewW + 40 || c._sy < -40 || c._sy > this.viewH + 40) continue;
          const isFinal = c.traits.includes("final_boss");
          const isBoss = c.traits.includes("boss") || isFinal;
          const scale = compactBars ? 0.65 : 1.0;
          const barW = (isFinal ? 56 : isBoss ? 44 : c.bonus ? 38 : 28) * scale;
          const barH = Math.max(3, (isBoss ? 6 : 4) * scale);
          const bx = c._sx - barW * 0.5;
          const by = c._sy - 8 * scale;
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

          if ((isBoss || c.bonus) && !compactBars) {
            ctx.fillStyle = "#fef08a";
            ctx.font = "bold 9.5px sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(c.bonus ? "💰 BONUS" : isFinal ? "👑 FINAL BOSS" : `👹 BOSS W${c.w}`, c._sx, by - 5);
          }

          if (lane.focus_creep_id === c.id) {
            const r = (18 + Math.sin(now * 0.015) * 2) * scale;
            ctx.strokeStyle = "#ef4444";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(c._cx, c._cy, r, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }

      // 3. Live Strategic Coverage Badge while placing tower on YOUR own sector!
      if (ownLane && ownLane.alive && uiState.buildBlueprint && uiState.hoverTile && uiState.hoverTile.playerId === myPid) {
        const sec = this.sectorByPid.get(myPid);
        const ox = sec ? sec.ox : 0;
        const oz = sec ? sec.oz : 0;
        const bp = uiState.buildBlueprint;
        const { col, row } = uiState.hoverTile;
        const occupied = ownLane.towers.some((t) => t.col === col && t.row === row);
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
          const [sx, sy] = this.projectToScreen(ox + cx, TERRACE_H + 24, oz + cz);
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

      // 4. Floating Crit / Gold / Leak Numbers projected from 3D across all sectors!
      for (let i = this.floats.length - 1; i >= 0; i--) {
        const fl = this.floats[i];
        fl.t += dtSec;
        if (fl.t >= fl.dur) {
          this.floats.splice(i, 1);
          continue;
        }
        const p = fl.t / fl.dur;
        const [sx, sy, ndcZ] = this.projectToScreen(fl.wx, fl.wy + p * 36, fl.wz);
        if (ndcZ >= 1 || sx < -40 || sx > this.viewW + 40 || sy < -40 || sy > this.viewH + 40) continue;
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

      // 5. Own-sector Stacked Wave / Leak Danger OR Full Burst Edge Glow
      if ((ownLane && ownLane.stacked_waves >= 2) || this.leakFlash > 0) {
        if (this.leakFlash > 0) this.leakFlash = Math.max(0, this.leakFlash - dtSec);
        const alpha = Math.max(
          ownLane && ownLane.stacked_waves >= 2 ? 0.22 + 0.14 * Math.sin(now * 0.008) : 0,
          this.leakFlash * 0.9
        );
        ctx.strokeStyle = `rgba(239, 68, 68, ${alpha})`;
        ctx.lineWidth = 10;
        ctx.strokeRect(5, 5, this.viewW - 10, this.viewH - 10);
      } else if (ownLane && ownLane.full_burst) {
        const bAlpha = 0.26 + 0.14 * Math.sin(now * 0.014);
        ctx.strokeStyle = `rgba(236, 72, 153, ${bAlpha})`;
        ctx.lineWidth = 8;
        ctx.strokeRect(4, 4, this.viewW - 8, this.viewH - 8);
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
        ctx.fillText(
          trList.length ? `특성: ${trList.join(" · ")}` : hoveredCreep._pid === myPid ? "클릭 시 🎯 점사 타깃 지정" : "관전 중인 라이벌 구역 크립",
          bx + 10,
          by + 72
        );
      }

      // 7. Clickable Unified World Radar Minimap (bottom-right of 3D viewport when multi-player!)
      if (multi && this.viewW >= 330 && this.viewH >= 300) {
        this._drawUnifiedWorldMinimap(ctx, lanes, myPid);
      } else {
        this.minimapRect = null;
      }

      // 8. Subtle Unified World Camera Controls Hint (bottom-left of 3D stage)
      ctx.fillStyle = "rgba(203, 213, 225, 0.62)";
      ctx.font = this.viewW < 620 ? "9.5px sans-serif" : "10.5px sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(
        this.isTouchUI
          ? "👆 드래그: 이동 · 두 손가락: 줌 · 탭: 선택/건설 · 길게 누르기: 취소"
          : "🖱️ 좌드래그/WASD/방향키: 맵 이동 · 휠: 줌(전체 전장) · 우클릭드래그: 3D 회전 · [Space]: 내 진영 · [G]: 전체 보기",
        10,
        this.viewH - 9
      );

      ctx.restore();
    }

    _drawUnifiedWorldMinimap(ctx, lanes, myPid) {
      const aspect = this.worldSpanX / Math.max(1, this.worldSpanZ);
      const compactMap = this.viewW < 700;
      const maxW = compactMap ? 112 : 176;
      const maxH = compactMap ? 96 : 148;
      let mw = maxW;
      let mh = mw / aspect;
      if (mh > maxH) {
        mh = maxH;
        mw = mh * aspect;
      }
      const pad = 12;
      const mx = this.viewW - mw - pad;
      const my = this.viewH - mh - pad;
      this.minimapRect = { x: mx, y: my, w: mw, h: mh };

      ctx.fillStyle = "rgba(6, 12, 22, 0.88)";
      ctx.strokeStyle = "#c9973e";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(mx - 4, my - 4, mw + 8, mh + 8, 7);
      ctx.fill();
      ctx.stroke();

      const scaleX = mw / this.worldSpanX;
      const scaleZ = mh / this.worldSpanZ;

      for (const lane of lanes) {
        const sec = this.sectorByPid.get(lane.player_id);
        if (!sec) continue;
        const sx = mx + (sec.ox - this.worldMinX) * scaleX;
        const sy = my + (sec.oz - this.worldMinZ) * scaleZ;
        const sw = this.mapW * scaleX;
        const sh = this.mapH * scaleZ;
        const isMe = lane.player_id === myPid;

        ctx.fillStyle = lane.alive ? (sec.biome ? sec.biome.mini : "rgba(20, 34, 52, 0.92)") : "rgba(38, 16, 20, 0.82)";
        ctx.fillRect(sx, sy, sw, sh);
        ctx.strokeStyle = isMe ? "#facc15" : lane.color || "#38bdf8";
        ctx.lineWidth = isMe ? 1.5 : 1.0;
        ctx.strokeRect(sx, sy, sw, sh);

        // Track polyline
        if (this.waypointsPx.length >= 2) {
          ctx.strokeStyle = "#3b4f69";
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(sx + this.waypointsPx[0][0] * scaleX, sy + this.waypointsPx[0][1] * scaleZ);
          for (let i = 1; i < this.waypointsPx.length; i++) {
            ctx.lineTo(sx + this.waypointsPx[i][0] * scaleX, sy + this.waypointsPx[i][1] * scaleZ);
          }
          ctx.stroke();
        }

        // Towers
        ctx.fillStyle = lane.color || "#38bdf8";
        for (const t of lane.towers) {
          const px = sx + t.x * scaleX;
          const py = sy + t.y * scaleZ;
          ctx.fillRect(px - 1, py - 1, 2.2, 2.2);
        }
        // Creeps (live 10Hz inside AOI, or lightweight 1Hz _miniCreeps for off-screen sectors)
        if (lane.creeps.length) {
          for (const c of lane.creeps) {
            const px = sx + ((c._rx !== undefined ? c._rx - sec.ox : c.x) * scaleX);
            const py = sy + ((c._ry !== undefined ? c._ry - sec.oz : c.y) * scaleZ);
            ctx.fillStyle = c.bonus ? "#facc15" : c.traits.includes("boss") || c.traits.includes("final_boss") ? "#fb923c" : "#ef4444";
            ctx.fillRect(px - 1, py - 1, 2, 2);
          }
        } else if (lane._miniCreeps && lane._miniCreeps.length) {
          for (const [nx, ny, kind] of lane._miniCreeps) {
            const px = sx + nx * sw;
            const py = sy + ny * sh;
            ctx.fillStyle = kind === 2 ? "#facc15" : kind === 1 ? "#fb923c" : "#ef4444";
            ctx.fillRect(px - 1, py - 1, 2, 2);
          }
        }
      }

      // Live Camera Viewport Indicator Box (shows exactly where on the unified map you're looking!)
      const viewWorldW = Math.min(this.worldSpanX, this.mapW * 1.12 * this.camZoom);
      const viewWorldH = Math.min(this.worldSpanZ, this.mapH * 1.04 * this.camZoom);
      const vx = mx + (this.camTarget.x - viewWorldW * 0.5 - this.worldMinX) * scaleX;
      const vy = my + (this.camTarget.z - viewWorldH * 0.5 - this.worldMinZ) * scaleZ;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
      ctx.lineWidth = 1.4;
      ctx.strokeRect(
        Math.max(mx, vx),
        Math.max(my, vy),
        Math.min(mw, viewWorldW * scaleX),
        Math.min(mh, viewWorldH * scaleZ)
      );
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
