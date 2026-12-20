import * as THREE from 'three';
import {
  createKartMesh,
  disposeObject3D,
  setKartBrakeLight,
  setKartLiveryColor,
  updateKartHudSprite,
} from './kartModel.js';

const SERVER_TICK_MS = 1000 / 30;
const INTERP_DELAY_MS = 68;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpAngle(a, b, t) {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

function createSnowFloorTexture(theme = 'alpine') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = theme === 'cavern' ? '#13223b' : theme === 'caldera' ? '#241d20' : theme === 'alpine_dusk' ? '#cbd5f5' : '#ddeaf8';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 65; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const w = 70 + Math.random() * 140;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, w * 0.5);
    const c1 =
      theme === 'cavern'
        ? 'rgba(56,189,248,0.22)'
        : theme === 'caldera'
          ? 'rgba(249,115,22,0.18)'
          : 'rgba(255,255,255,0.6)';
    const c2 =
      theme === 'cavern'
        ? 'rgba(139,92,246,0.14)'
        : theme === 'caldera'
          ? 'rgba(234,88,12,0.08)'
          : 'rgba(186,214,248,0.4)';
    grad.addColorStop(0, i % 2 === 0 ? c1 : c2);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(x, y, w * 0.5, 18, -0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(32, 32);
  return tex;
}

function createHighwayRoadTexture(maxAnisotropy = 4) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#151e2e';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 3, 3);
  }

  const leftFrost = ctx.createLinearGradient(0, 0, 68, 0);
  leftFrost.addColorStop(0, 'rgba(219, 234, 254, 0.48)');
  leftFrost.addColorStop(1, 'rgba(219, 234, 254, 0)');
  ctx.fillStyle = leftFrost;
  ctx.fillRect(0, 0, 68, 512);

  const rightFrost = ctx.createLinearGradient(444, 0, 512, 0);
  rightFrost.addColorStop(0, 'rgba(219, 234, 254, 0)');
  rightFrost.addColorStop(1, 'rgba(219, 234, 254, 0.48)');
  ctx.fillStyle = rightFrost;
  ctx.fillRect(444, 0, 68, 512);

  ctx.fillStyle = 'rgba(7, 11, 20, 0.45)';
  ctx.fillRect(120, 0, 34, 512);
  ctx.fillRect(202, 0, 34, 512);
  ctx.fillRect(276, 0, 34, 512);
  ctx.fillRect(358, 0, 34, 512);

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(22, 0, 12, 512);
  ctx.fillRect(478, 0, 12, 512);

  ctx.fillStyle = '#facc15';
  ctx.fillRect(250, 28, 12, 180);
  ctx.fillRect(250, 284, 12, 180);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createCurbTexture(maxAnisotropy = 4) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 64, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createChevronTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = '#facc15';
  for (let x = -16; x < 128; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 8);
    ctx.lineTo(x + 22, 8);
    ctx.lineTo(x + 42, 32);
    ctx.lineTo(x + 22, 56);
    ctx.lineTo(x, 56);
    ctx.lineTo(x + 20, 32);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkyDome(theme = 'alpine') {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  if (theme === 'cavern') {
    grad.addColorStop(0, '#02040a');
    grad.addColorStop(0.45, '#0b1530');
    grad.addColorStop(0.78, '#164e63');
    grad.addColorStop(1, '#312e81');
  } else if (theme === 'caldera') {
    grad.addColorStop(0, '#130705');
    grad.addColorStop(0.38, '#451a03');
    grad.addColorStop(0.7, '#c2410c');
    grad.addColorStop(1, '#f97316');
  } else if (theme === 'alpine_dusk') {
    grad.addColorStop(0, '#0c0820');
    grad.addColorStop(0.4, '#4c1d95');
    grad.addColorStop(0.72, '#ea580c');
    grad.addColorStop(1, '#fde68a');
  } else {
    grad.addColorStop(0, '#091426');
    grad.addColorStop(0.38, '#1d3c63');
    grad.addColorStop(0.64, '#60a5fa');
    grad.addColorStop(0.84, '#dbeafe');
    grad.addColorStop(1, '#f8fafc');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.SphereGeometry(5400, 20, 14);
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false });
  return new THREE.Mesh(geo, mat);
}

function pointElevation(p, offset, yOff) {
  return (p.z || 0) + offset * Math.sin(p.bank || 0) + yOff;
}

function buildRibbonGeometry(points, offsetInner, offsetOuter, yInner, yOuter, uvRepeatPerSeg = 0.5, closed = true) {
  const n = points.length;
  const limit = closed ? n : n - 1;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= limit; i++) {
    const p = points[i % n];
    const x0 = p.x + p.nx * offsetInner;
    const z0 = p.y + p.ny * offsetInner;
    const y0 = pointElevation(p, offsetInner, yInner);
    const x1 = p.x + p.nx * offsetOuter;
    const z1 = p.y + p.ny * offsetOuter;
    const y1 = pointElevation(p, offsetOuter, yOuter);

    positions.push(x0, y0, z0);
    positions.push(x1, y1, z1);

    const v = i * uvRepeatPerSeg;
    uvs.push(0, v);
    uvs.push(1, v);

    if (i < limit) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2);
      indices.push(base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function computeTerrainHeight(vx, vz, pts) {
  let bestDistSq = Infinity;
  let bestP = null;
  for (let i = 0; i < pts.length; i += 3) {
    const p = pts[i];
    const dx = vx - p.x;
    const dz = vz - p.y;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestP = p;
    }
  }

  const lakeDist = Math.hypot(vx + 550, vz + 1780);
  let hillY =
    20 +
    Math.sin(vx * 0.0016) * Math.cos(vz * 0.0016) * 75 +
    Math.sin((vx + vz) * 0.00085) * 48;
  if (lakeDist < 760) {
    const lf = clamp((lakeDist - 380) / 380, 0, 1);
    hillY *= lf;
  }

  if (!bestP) return hillY;

  const dist = Math.sqrt(bestDistSq);
  const lat = (vx - bestP.x) * bestP.nx + (vz - bestP.y) * bestP.ny;
  // Clear -10.5 offset under road corridor so coarse triangles never poke through banked curves
  const roadEdgeY = (bestP.z || 0) + clamp(lat, -220, 220) * Math.sin(bestP.bank || 0) - 10.5;

  if (dist < 245) return roadEdgeY;
  if (dist < 580) {
    const t = (dist - 245) / 335;
    const smooth = t * t * (3 - 2 * t);
    return lerp(roadEdgeY, hillY, smooth);
  }
  return hillY;
}

function buildAlpineMountains() {
  const mtnCount = 26;
  const radialSegs = 7;
  const positions = [];
  const colors = [];
  const indices = [];

  const rockColor = new THREE.Color(0x2c3a4f);
  const midColor = new THREE.Color(0x475569);
  const snowColor = new THREE.Color(0xf1f5f9);

  for (let m = 0; m < mtnCount; m++) {
    const ang = (m / mtnCount) * Math.PI * 2;
    const dist = 3350 + (m % 3) * 260;
    const cx = Math.cos(ang) * dist;
    const cz = Math.sin(ang) * dist;
    const h = 580 + (m % 4) * 170;
    const r = 360 + (m % 3) * 85;
    const snowFrac = 0.56 + (m % 2) * 0.06;

    const baseStart = positions.length / 3;
    for (let s = 0; s < radialSegs; s++) {
      const a = (s / radialSegs) * Math.PI * 2 + ang;
      positions.push(cx + Math.cos(a) * r, -20, cz + Math.sin(a) * r);
      colors.push(rockColor.r, rockColor.g, rockColor.b);
    }
    const snowStart = positions.length / 3;
    const rMid = r * (1 - snowFrac);
    const yMid = h * snowFrac;
    for (let s = 0; s < radialSegs; s++) {
      const a = (s / radialSegs) * Math.PI * 2 + ang;
      positions.push(cx + Math.cos(a) * rMid, yMid, cz + Math.sin(a) * rMid);
      colors.push(midColor.r, midColor.g, midColor.b);
    }
    const upperStart = positions.length / 3;
    const rUp = r * (1 - snowFrac - 0.03);
    const yUp = h * (snowFrac + 0.03);
    for (let s = 0; s < radialSegs; s++) {
      const a = (s / radialSegs) * Math.PI * 2 + ang;
      positions.push(cx + Math.cos(a) * rUp, yUp, cz + Math.sin(a) * rUp);
      colors.push(snowColor.r, snowColor.g, snowColor.b);
    }
    const peakIdx = positions.length / 3;
    positions.push(cx, h, cz);
    colors.push(snowColor.r, snowColor.g, snowColor.b);

    for (let s = 0; s < radialSegs; s++) {
      const next = (s + 1) % radialSegs;
      indices.push(baseStart + s, snowStart + s, baseStart + next);
      indices.push(baseStart + next, snowStart + s, snowStart + next);
      indices.push(snowStart + s, upperStart + s, snowStart + next);
      indices.push(snowStart + next, upperStart + s, upperStart + next);
      indices.push(upperStart + s, peakIdx, upperStart + next);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  return new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      flatShading: true,
    })
  );
}

export class ArenaRenderer3D {
  constructor(container, initData, options = {}) {
    this.container = container;
    this.initData = initData;
    this.trackTheme = initData?.trackTheme || 'alpine';
    this.graphicsQuality = options.graphics || 'medium';
    this.disposed = false;

    const width = container.clientWidth || 1280;
    const height = container.clientHeight || 720;

    const baseFogHex =
      this.trackTheme === 'cavern'
        ? 0x0b162e
        : this.trackTheme === 'caldera'
          ? 0x291512
          : this.trackTheme === 'alpine_dusk'
            ? 0x3b2a4d
            : 0xcbe1f8;
    const baseSkyHex =
      this.trackTheme === 'cavern'
        ? 0x04091a
        : this.trackTheme === 'caldera'
          ? 0x1c0b07
          : this.trackTheme === 'alpine_dusk'
            ? 0x1f1233
            : 0x93c5fd;

    this.baseFogHex = baseFogHex;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(baseSkyHex);
    this.fog = new THREE.FogExp2(baseFogHex, 0.00021);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(64, width / height, 2, 7400);
    this.camera.position.set(0, 150, -250);

    this.renderer = new THREE.WebGLRenderer({
      antialias: this.graphicsQuality === 'high',
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    const dprMax = this.graphicsQuality === 'low' ? 1.0 : this.graphicsQuality === 'medium' ? 1.15 : 1.35;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprMax));
    this.renderer.shadowMap.enabled = this.graphicsQuality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = this.graphicsQuality === 'high' ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    this.renderer.toneMappingExposure = this.trackTheme === 'cavern' ? 1.18 : 1.06;
    container.appendChild(this.renderer.domElement);

    const hemi = new THREE.HemisphereLight(
      this.trackTheme === 'cavern' ? 0x67e8f9 : this.trackTheme === 'caldera' ? 0xfed7aa : 0xe0f2fe,
      this.trackTheme === 'caldera' ? 0x2a120a : 0x1e293b,
      this.trackTheme === 'cavern' ? 0.95 : 1.1
    );
    this.scene.add(hemi);

    this.sun = new THREE.DirectionalLight(this.trackTheme === 'caldera' ? 0xfdba74 : 0xfffbeb, 1.35);
    this.sun.position.set(500, 780, 420);
    this.sun.castShadow = this.graphicsQuality !== 'low';
    const shSize = this.graphicsQuality === 'high' ? 1024 : 512;
    this.sun.shadow.mapSize.set(shSize, shSize);
    this.sun.shadow.camera.near = 50;
    this.sun.shadow.camera.far = 2100;
    const d = 680;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0006;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    const fill = new THREE.DirectionalLight(0x38bdf8, 0.35);
    fill.position.set(-900, 450, -900);
    this.scene.add(fill);

    this.kartMeshes = new Map();
    this.crateMeshes = new Map();
    this.projMeshes = new Map();
    this.avalancheRings = new Map();
    this.mineMeshes = new Map();
    this.explosionMeshes = [];
    this.seenExplosionIds = new Set();
    this.steamParticles = [];

    // Lock-stepped server-tick interpolation state
    this.snapshots = [];
    this.clockOffset = null;
    this.lastSimMs = 0;
    this.lastFrameAt = performance.now();

    this.camPos = new THREE.Vector3(0, 160, -260);
    this.camLook = new THREE.Vector3(0, 20, 0);
    this.shakeTrauma = 0;
    this.hitStopUntilMs = 0;
    this.slowMoFinishUntilMs = 0;
    this.finishReplayTriggered = false;
    this.wasPlayerNitro = false;
    this.ghostEntry = null;
    this.seenHitShakeIds = new Set();

    this.dummyMat4 = new THREE.Matrix4();
    this.dummyPos = new THREE.Vector3();
    this.dummyQuat = new THREE.Quaternion();
    this.dummyScale = new THREE.Vector3();
    this.dummyColor = new THREE.Color();
    this.dummyEuler = new THREE.Euler();
    this.tmpDesiredPos = new THREE.Vector3();
    this.tmpDesiredLook = new THREE.Vector3();
    this.perfAccumMs = 0;
    this.perfFrameCount = 0;
    this.autoDowngraded = false;

    this.buildCircuitEnvironment();
    this.buildInstancedParticlePool();
    this.buildInstancedSkidPool();
    this.buildSnowParticles();
    this.buildGhostKart();
    this.renderer.compile(this.scene, this.camera);
  }

  setGraphicsQuality(quality = 'medium') {
    if (this.disposed || quality === this.graphicsQuality) return;
    this.graphicsQuality = quality;
    this.autoDowngraded = false;
    this.perfAccumMs = 0;
    this.perfFrameCount = 0;
    const dprMax = quality === 'low' ? 1.0 : quality === 'medium' ? 1.15 : 1.35;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprMax));
    const shadowsOn = quality !== 'low';
    this.renderer.shadowMap.enabled = shadowsOn;
    this.sun.castShadow = shadowsOn;
    this.renderer.toneMapping = quality === 'high' ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    if (this.snowPoints) {
      this.snowPoints.visible = quality !== 'low';
    }
  }

  buildGhostKart() {
    const frames = this.initData?.ghostFrames || [];
    if (frames.length < 4 || this.ghostEntry) return;
    const ghost = createKartMesh({ name: 'Ghost', color: '#38bdf8', spec: 'interceptor' }, { showTag: false });
    ghost.group.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          m.transparent = true;
          m.opacity = 0.34;
          m.depthWrite = false;
        }
      }
    });
    ghost.group.rotation.order = 'YXZ';
    ghost.group.visible = false;
    this.scene.add(ghost.group);
    this.ghostEntry = ghost;
  }

  buildCircuitEnvironment() {
    this.scene.add(createSkyDome(this.trackTheme));

    const pts = this.initData?.trackPoints || [];
    const halfW = this.initData?.roadHalfWidth || 142;
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    const segCount = this.graphicsQuality === 'low' ? 56 : this.graphicsQuality === 'medium' ? 80 : 96;
    const terrainGeo = new THREE.PlaneGeometry(7800, 7800, segCount, segCount);
    terrainGeo.rotateX(-Math.PI / 2);
    const tPos = terrainGeo.attributes.position;
    for (let i = 0; i < tPos.count; i++) {
      const vx = tPos.getX(i);
      const vz = tPos.getZ(i);
      tPos.setY(i, computeTerrainHeight(vx, vz, pts));
    }
    terrainGeo.computeVertexNormals();
    const floor = new THREE.Mesh(
      terrainGeo,
      new THREE.MeshStandardMaterial({
        map: createSnowFloorTexture(this.trackTheme),
        roughness: 0.9,
        metalness: 0.02,
      })
    );
    floor.receiveShadow = true;
    this.scene.add(floor);

    if (pts.length > 4) {
      // 3D Sloped & Banked Highway Surface
      const roadGeo = buildRibbonGeometry(pts, -halfW, halfW, 0.35, 0.35, 0.7, true);
      const roadMat = new THREE.MeshStandardMaterial({
        map: createHighwayRoadTexture(maxAniso),
        roughness: 0.62,
        metalness: 0.1,
      });
      const roadMesh = new THREE.Mesh(roadGeo, roadMat);
      roadMesh.receiveShadow = true;
      this.scene.add(roadMesh);

      // Risky Cliff Ridge Shortcut (no guardrails, narrow rock/ice corridor)
      const scPts = this.initData?.shortcutPoints || [];
      if (scPts.length > 4) {
        const scDeck = new THREE.Mesh(
          buildRibbonGeometry(scPts, -72, 72, 0.5, 0.5, 0.6, false),
          new THREE.MeshStandardMaterial({ color: 0x262e3d, roughness: 0.72, metalness: 0.12 })
        );
        scDeck.receiveShadow = true;
        const scEdgeMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
        const scLeftEdge = new THREE.Mesh(buildRibbonGeometry(scPts, -76, -72, 0.8, 0.8, 0.6, false), scEdgeMat);
        const scRightEdge = new THREE.Mesh(buildRibbonGeometry(scPts, 72, 76, 0.8, 0.8, 0.6, false), scEdgeMat);
        this.scene.add(scDeck, scLeftEdge, scRightEdge);
      }

      // Basin Pool / Lake (Frozen Ice on alpine/cavern, Molten Lava Rift on caldera)
      const icePts = pts.filter((p) => p.surface === 'ice');
      if (icePts.length > 2) {
        const isLava = this.trackTheme === 'caldera';
        const lakePond = new THREE.Mesh(
          new THREE.CircleGeometry(720, 40),
          new THREE.MeshStandardMaterial({
            color: isLava ? 0xf97316 : 0x38bdf8,
            emissive: isLava ? 0xdc2626 : 0x000000,
            emissiveIntensity: isLava ? 0.65 : 0,
            roughness: 0.14,
            metalness: 0.25,
            transparent: true,
            opacity: isLava ? 0.9 : 0.78,
          })
        );
        lakePond.rotation.x = -Math.PI / 2;
        lakePond.position.set(-550, 3.6, -1780);
        lakePond.receiveShadow = true;
        this.lakeMat = lakePond.material;
        this.scene.add(lakePond);
      }

      // Red & White Apex Curbs
      const curbTex = createCurbTexture(maxAniso);
      const curbMat = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.5 });
      const leftCurb = new THREE.Mesh(buildRibbonGeometry(pts, -halfW - 15, -halfW, 0.52, 0.52, 1.0, true), curbMat);
      const rightCurb = new THREE.Mesh(buildRibbonGeometry(pts, halfW, halfW + 15, 0.52, 0.52, 1.0, true), curbMat);
      leftCurb.receiveShadow = true;
      rightCurb.receiveShadow = true;
      this.scene.add(leftCurb, rightCurb);

      // High-Contrast Guardrails + Glowing Cyan Rail Strips + Snowbank Outer Berms
      const railWallMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.35 });
      const cyanStripMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
      const bermMat = new THREE.MeshStandardMaterial({ color: 0xeff6ff, roughness: 0.75 });

      const leftGuard = new THREE.Mesh(buildRibbonGeometry(pts, -halfW - 22, -halfW - 15, 18, 0.5, 0.5, true), railWallMat);
      const rightGuard = new THREE.Mesh(buildRibbonGeometry(pts, halfW + 15, halfW + 22, 0.5, 18, 0.5, true), railWallMat);
      const leftCyan = new THREE.Mesh(buildRibbonGeometry(pts, -halfW - 20, -halfW - 16, 17, 17, 0.5, true), cyanStripMat);
      const rightCyan = new THREE.Mesh(buildRibbonGeometry(pts, halfW + 16, halfW + 20, 17, 17, 0.5, true), cyanStripMat);
      const leftBerm = new THREE.Mesh(buildRibbonGeometry(pts, -halfW - 44, -halfW - 22, 24, 18, 0.5, true), bermMat);
      const rightBerm = new THREE.Mesh(buildRibbonGeometry(pts, halfW + 22, halfW + 44, 18, 24, 0.5, true), bermMat);
      this.scene.add(leftGuard, rightGuard, leftCyan, rightCyan, leftBerm, rightBerm);

      // Instanced Guardrail Posts along 3D sloped borders
      const postGeo = new THREE.BoxGeometry(5, 22, 5);
      const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
      const postInst = new THREE.InstancedMesh(postGeo, postMat, pts.length * 2);
      const m4 = new THREE.Matrix4();
      let pIdx = 0;
      for (const p of pts) {
        const yL = pointElevation(p, -(halfW + 19), 11);
        m4.makeTranslation(p.x - p.nx * (halfW + 19), yL, p.y - p.ny * (halfW + 19));
        postInst.setMatrixAt(pIdx++, m4);

        const yR = pointElevation(p, halfW + 19, 11);
        m4.makeTranslation(p.x + p.nx * (halfW + 19), yR, p.y + p.ny * (halfW + 19));
        postInst.setMatrixAt(pIdx++, m4);
      }
      postInst.instanceMatrix.needsUpdate = true;
      this.scene.add(postInst);

      // Instanced Viaduct Support Pillars under elevated ridge segments (z > 85)
      const bridgePts = pts.filter((p, idx) => idx % 2 === 0 && (p.z || 0) > 85);
      if (bridgePts.length > 0) {
        const colInst = new THREE.InstancedMesh(
          new THREE.BoxGeometry(14, 1, 14),
          new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 }),
          bridgePts.length * 2
        );
        const pos = new THREE.Vector3();
        const q = new THREE.Quaternion();
        const sc = new THREE.Vector3();
        let cIdx = 0;
        for (const bp of bridgePts) {
          const h = (bp.z || 0) + 40;
          sc.set(1, h, 1);
          pos.set(bp.x - bp.nx * (halfW + 10), (bp.z || 0) - h * 0.5, bp.y - bp.ny * (halfW + 10));
          m4.compose(pos, q, sc);
          colInst.setMatrixAt(cIdx++, m4);

          pos.set(bp.x + bp.nx * (halfW + 10), (bp.z || 0) - h * 0.5, bp.y + bp.ny * (halfW + 10));
          m4.compose(pos, q, sc);
          colInst.setMatrixAt(cIdx++, m4);
        }
        colInst.instanceMatrix.needsUpdate = true;
        this.scene.add(colInst);
      }

      // Open-Arch Alpine Snow-Shed Gallery (Tall 148-unit arches -> ZERO camera clipping!)
      const tunnelPts = pts.filter((p) => p.inTunnel);
      if (tunnelPts.length >= 3) {
        const archColor = this.trackTheme === 'cavern' ? 0x164e63 : this.trackTheme === 'caldera' ? 0x3a1c17 : 0x1e293b;
        const beamLightHex = this.trackTheme === 'cavern' ? 0x38bdf8 : this.trackTheme === 'caldera' ? 0xf97316 : 0xfbbf24;
        const archMat = new THREE.MeshStandardMaterial({ color: archColor, roughness: 0.5, metalness: 0.4 });
        const ribCount = tunnelPts.length;
        const postLInst = new THREE.InstancedMesh(new THREE.BoxGeometry(12, 148, 12), archMat, ribCount);
        const postRInst = new THREE.InstancedMesh(new THREE.BoxGeometry(12, 148, 12), archMat, ribCount);
        const beamInst = new THREE.InstancedMesh(
          new THREE.BoxGeometry(14, 14, halfW * 2 + 44),
          archMat,
          ribCount
        );
        const amberInst = new THREE.InstancedMesh(
          new THREE.BoxGeometry(10, 5, 42),
          new THREE.MeshBasicMaterial({ color: beamLightHex }),
          ribCount
        );

        const pos = new THREE.Vector3();
        const q = new THREE.Quaternion();
        const e = new THREE.Euler();
        const sc = new THREE.Vector3(1, 1, 1);

        for (let i = 0; i < ribCount; i++) {
          const tp = tunnelPts[i];
          const next = tunnelPts[Math.min(ribCount - 1, i + 1)];
          const prev = tunnelPts[Math.max(0, i - 1)];
          const ang = Math.atan2(next.y - prev.y, next.x - prev.x);

          e.set(-(tp.bank || 0), -ang, tp.slope || 0, 'YXZ');
          q.setFromEuler(e);

          pos.set(tp.x - tp.nx * (halfW + 18), pointElevation(tp, -(halfW + 18), 74), tp.y - tp.ny * (halfW + 18));
          m4.compose(pos, q, sc);
          postLInst.setMatrixAt(i, m4);

          pos.set(tp.x + tp.nx * (halfW + 18), pointElevation(tp, halfW + 18, 74), tp.y + tp.ny * (halfW + 18));
          m4.compose(pos, q, sc);
          postRInst.setMatrixAt(i, m4);

          pos.set(tp.x, (tp.z || 0) + 148, tp.y);
          m4.compose(pos, q, sc);
          beamInst.setMatrixAt(i, m4);

          pos.set(tp.x, (tp.z || 0) + 139, tp.y);
          m4.compose(pos, q, sc);
          amberInst.setMatrixAt(i, m4);
        }
        postLInst.instanceMatrix.needsUpdate = true;
        postRInst.instanceMatrix.needsUpdate = true;
        beamInst.instanceMatrix.needsUpdate = true;
        amberInst.instanceMatrix.needsUpdate = true;
        this.scene.add(postLInst, postRInst, beamInst, amberInst);

        // Translucent snowy skylight overhead roof high above camera (y = 156)
        const skyRoof = new THREE.Mesh(
          buildRibbonGeometry(tunnelPts, -halfW - 22, halfW + 22, 156, 156, 0.5, false),
          new THREE.MeshStandardMaterial({
            color: 0xe0f2fe,
            roughness: 0.4,
            transparent: true,
            opacity: 0.42,
            side: THREE.DoubleSide,
          })
        );
        this.scene.add(skyRoof);
      }

      // Corner Chevron Signs on sharp turns
      const chevronSpots = [];
      for (let i = 0; i < pts.length; i += 2) {
        const prev = pts[(i - 2 + pts.length) % pts.length];
        const curr = pts[i];
        const next = pts[(i + 2) % pts.length];
        const a1 = Math.atan2(curr.y - prev.y, curr.x - prev.x);
        const a2 = Math.atan2(next.y - curr.y, next.x - curr.x);
        let turn = a2 - a1;
        while (turn > Math.PI) turn -= Math.PI * 2;
        while (turn < -Math.PI) turn += Math.PI * 2;
        if (Math.abs(turn) > 0.085) {
          const side = turn > 0 ? -1 : 1;
          chevronSpots.push({
            x: curr.x + curr.nx * side * (halfW + 25),
            y: pointElevation(curr, side * (halfW + 25), 22),
            z: curr.y + curr.ny * side * (halfW + 25),
            rotY: -a2 + Math.PI / 2,
          });
        }
      }
      if (chevronSpots.length > 0) {
        const chevMesh = new THREE.InstancedMesh(
          new THREE.BoxGeometry(28, 16, 3),
          new THREE.MeshBasicMaterial({ map: createChevronTexture() }),
          chevronSpots.length
        );
        const q = new THREE.Quaternion();
        const e = new THREE.Euler();
        const s = new THREE.Vector3(1, 1, 1);
        const pos = new THREE.Vector3();
        chevronSpots.forEach((cs, idx) => {
          pos.set(cs.x, cs.y, cs.z);
          e.set(0, cs.rotY, 0);
          q.setFromEuler(e);
          m4.compose(pos, q, s);
          chevMesh.setMatrixAt(idx, m4);
        });
        chevMesh.instanceMatrix.needsUpdate = true;
        this.scene.add(chevMesh);
      }

      // Pursuit Tech Gate Pylons
      const gateRatios = [0.09, 0.28, 0.43, 0.67, 0.88];
      const pylonGeo = new THREE.CylinderGeometry(3.5, 5, 48, 8);
      const pylonMat = new THREE.MeshStandardMaterial({
        color: 0x0ea5e9,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.75,
      });
      const pylonInst = new THREE.InstancedMesh(pylonGeo, pylonMat, gateRatios.length * 2);
      let gIdx = 0;
      for (const r of gateRatios) {
        const gp = pts[Math.floor(r * pts.length) % pts.length];
        m4.makeTranslation(gp.x - gp.nx * (halfW - 6), pointElevation(gp, -(halfW - 6), 24), gp.y - gp.ny * (halfW - 6));
        pylonInst.setMatrixAt(gIdx++, m4);
        m4.makeTranslation(gp.x + gp.nx * (halfW - 6), pointElevation(gp, halfW - 6, 24), gp.y + gp.ny * (halfW - 6));
        pylonInst.setMatrixAt(gIdx++, m4);
      }
      pylonInst.instanceMatrix.needsUpdate = true;
      this.scene.add(pylonInst);

      // Start / Finish Gantry Arch
      const startPt = pts[0];
      const startAngle = Math.atan2(
        pts[1].y - pts[pts.length - 1].y,
        pts[1].x - pts[pts.length - 1].x
      );
      const gantry = new THREE.Group();
      gantry.position.set(startPt.x, startPt.z || 0, startPt.y);
      gantry.rotation.y = -startAngle;

      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.5 });
      const pL = new THREE.Mesh(new THREE.BoxGeometry(18, 125, 18), pillarMat);
      pL.position.set(0, 62.5, -halfW - 18);
      const pR = new THREE.Mesh(new THREE.BoxGeometry(18, 125, 18), pillarMat);
      pR.position.set(0, 62.5, halfW + 18);
      const cross = new THREE.Mesh(
        new THREE.BoxGeometry(24, 28, halfW * 2 + 54),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 })
      );
      cross.position.set(0, 122, 0);

      const checkerCanvas = document.createElement('canvas');
      checkerCanvas.width = 64;
      checkerCanvas.height = 256;
      const cctx = checkerCanvas.getContext('2d');
      for (let r = 0; r < 16; r++) {
        for (let c = 0; c < 4; c++) {
          cctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#0f172a';
          cctx.fillRect(c * 16, r * 16, 16, 16);
        }
      }
      const lineStrip = new THREE.Mesh(
        new THREE.PlaneGeometry(28, halfW * 2),
        new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(checkerCanvas) })
      );
      lineStrip.rotation.x = -Math.PI / 2;
      lineStrip.position.y = 0.62;

      this.gantryLights = [];
      for (let l = -1; l <= 1; l++) {
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(7, 10, 8),
          new THREE.MeshBasicMaterial({ color: 0xef4444 })
        );
        bulb.position.set(-13, 122, l * 38);
        gantry.add(bulb);
        this.gantryLights.push(bulb);
      }

      gantry.add(pL, pR, cross, lineStrip);
      this.scene.add(gantry);
    }

    // Instanced Alpine Pine Trees seated cleanly on sculpted terrain
    const treePlacements = [];
    for (let i = 0; i < 160 && treePlacements.length < 120; i++) {
      const tx = (Math.sin(i * 12.9898) * 0.5 + Math.cos(i * 4.14) * 0.5) * 2950;
      const tz = (Math.cos(i * 78.233) * 0.5 + Math.sin(i * 7.31) * 0.5) * 2500;
      let tooClose = false;
      for (const p of pts) {
        if ((tx - p.x) * (tx - p.x) + (tz - p.y) * (tz - p.y) < 300 * 300) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        const ty = computeTerrainHeight(tx, tz, pts);
        treePlacements.push({ x: tx, y: ty, z: tz, scale: 1.15 + (i % 4) * 0.25 });
      }
    }
    if (treePlacements.length > 0) {
      const nTrees = treePlacements.length;
      const trunkInst = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(5, 8, 24, 6),
        new THREE.MeshStandardMaterial({ color: 0x3e2723, roughness: 0.9 }),
        nTrees
      );
      const foliageInst = new THREE.InstancedMesh(
        new THREE.ConeGeometry(28, 66, 7),
        new THREE.MeshStandardMaterial({ color: 0x0f5132, roughness: 0.85 }),
        nTrees
      );
      const capInst = new THREE.InstancedMesh(
        new THREE.ConeGeometry(16, 30, 7),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 }),
        nTrees
      );
      foliageInst.castShadow = this.graphicsQuality === 'high';

      const m4 = new THREE.Matrix4();
      const pos = new THREE.Vector3();
      const q = new THREE.Quaternion();
      const sc = new THREE.Vector3();

      treePlacements.forEach((tp, idx) => {
        sc.set(tp.scale, tp.scale, tp.scale);
        pos.set(tp.x, tp.y + 12 * tp.scale, tp.z);
        m4.compose(pos, q, sc);
        trunkInst.setMatrixAt(idx, m4);

        pos.set(tp.x, tp.y + 52 * tp.scale, tp.z);
        m4.compose(pos, q, sc);
        foliageInst.setMatrixAt(idx, m4);

        pos.set(tp.x, tp.y + 72 * tp.scale, tp.z);
        m4.compose(pos, q, sc);
        capInst.setMatrixAt(idx, m4);
      });
      trunkInst.instanceMatrix.needsUpdate = true;
      foliageInst.instanceMatrix.needsUpdate = true;
      capInst.instanceMatrix.needsUpdate = true;
      this.scene.add(trunkInst, foliageInst, capInst);
    }

    this.scene.add(buildAlpineMountains());

    this.empLockRing = new THREE.Mesh(
      new THREE.TorusGeometry(42, 3, 8, 28),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 })
    );
    this.empLockRing.rotation.x = Math.PI / 2;
    this.empLockRing.visible = false;
    this.scene.add(this.empLockRing);

    this.leaderHalo = new THREE.Mesh(
      new THREE.TorusGeometry(22, 2.2, 6, 18),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9 })
    );
    this.leaderHalo.rotation.x = Math.PI / 2;
    this.leaderHalo.visible = false;
    this.scene.add(this.leaderHalo);
  }

  buildInstancedParticlePool() {
    const count = 200;
    const geo = new THREE.OctahedronGeometry(4.2, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleInst = new THREE.InstancedMesh(geo, mat, count);
    this.particleInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    this.particles = [];
    this.particleCursor = 0;
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    const white = new THREE.Color(0xffffff);

    for (let i = 0; i < count; i++) {
      this.particleInst.setMatrixAt(i, zeroMat);
      this.particleInst.setColorAt(i, white);
      this.particles.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.4, scale: 1 });
    }
    this.particleInst.instanceMatrix.needsUpdate = true;
    if (this.particleInst.instanceColor) this.particleInst.instanceColor.needsUpdate = true;
    this.scene.add(this.particleInst);
  }

  buildInstancedSkidPool() {
    const count = 240;
    const geo = new THREE.PlaneGeometry(16, 4.5);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x090d16,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.skidInst = new THREE.InstancedMesh(geo, mat, count);
    this.skidInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.skidCursor = 0;
    this.skidCount = count;

    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < count; i++) {
      this.skidInst.setMatrixAt(i, zeroMat);
    }
    this.skidInst.instanceMatrix.needsUpdate = true;
    this.scene.add(this.skidInst);
  }

  stampSkidMark(x, y, z, heading, slope, bank) {
    const idx = this.skidCursor;
    this.skidCursor = (this.skidCursor + 1) % this.skidCount;
    this.dummyPos.set(x, y + 0.75, z);
    this.dummyEuler.set(-(bank || 0), -heading, slope || 0, 'YXZ');
    this.dummyQuat.setFromEuler(this.dummyEuler);
    this.dummyScale.set(1, 1, 1);
    this.dummyMat4.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
    this.skidInst.setMatrixAt(idx, this.dummyMat4);
    this.skidDirty = true;
  }

  spawnParticle(x, y, z, vx, vy, vz, colorHex, scale = 1, maxLife = 0.4) {
    const idx = this.particleCursor;
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    const p = this.particles[idx];
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.scale = scale;

    this.dummyColor.setHex(colorHex);
    this.particleInst.setColorAt(idx, this.dummyColor);
    this.particleColorDirty = true;
  }

  buildSnowParticles() {
    const count = 180;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 1600;
      positions[i * 3 + 1] = Math.random() * 320;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 1600;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 5.2, transparent: true, opacity: 0.72 });
    this.snowPoints = new THREE.Points(geo, mat);
    this.snowPoints.visible = this.graphicsQuality !== 'low';
    this.scene.add(this.snowPoints);
  }

  addShake(trauma) {
    this.shakeTrauma = Math.min(1.0, this.shakeTrauma + trauma);
  }

  resize() {
    if (this.disposed || !this.container) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w > 0 && h > 0) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }
  }

  ingestPackets(packetQueue) {
    if (!packetQueue || packetQueue.length === 0) return;
    while (packetQueue.length > 0) {
      const pkt = packetQueue.shift();
      const st = pkt.state;
      const simMs = (st.tickSeq || 0) * SERVER_TICK_MS;
      const offsetSample = pkt.arrivalMs - simMs;

      if (this.clockOffset === null || Math.abs(offsetSample - this.clockOffset) > 400) {
        this.clockOffset = offsetSample;
      } else {
        this.clockOffset += (offsetSample - this.clockOffset) * 0.05;
      }

      // Reset buffer on match restart (tickSeq decreases)
      if (simMs < this.lastSimMs) {
        this.snapshots = [];
      }
      this.lastSimMs = simMs;

      if (this.snapshots.length === 0 || simMs > this.snapshots[this.snapshots.length - 1].simMs) {
        this.snapshots.push({ simMs, state: st });
        if (this.snapshots.length > 8) this.snapshots.shift();
      }
    }
  }

  sampleInterpolatedSnapshots(timeMs) {
    const snaps = this.snapshots;
    if (snaps.length === 0) return null;
    if (snaps.length === 1) {
      return { prev: snaps[0].state, curr: snaps[0].state, alpha: 1 };
    }

    const targetSimMs = (timeMs - (this.clockOffset || 0)) - INTERP_DELAY_MS;

    // Smoothly bound latency variance with small capped extrapolation (<= 35ms)
    const latestSimMs = snaps[snaps.length - 1].simMs;
    if (targetSimMs > latestSimMs) {
      const extrapSec = Math.min(0.035, (targetSimMs - latestSimMs) / 1000);
      return { prev: snaps[snaps.length - 2].state, curr: snaps[snaps.length - 1].state, alpha: 1, extrapSec };
    }

    for (let i = 0; i < snaps.length - 1; i++) {
      const a = snaps[i];
      const b = snaps[i + 1];
      if (targetSimMs >= a.simMs && targetSimMs <= b.simMs) {
        const span = Math.max(1, b.simMs - a.simMs);
        return {
          prev: a.state,
          curr: b.state,
          alpha: clamp((targetSimMs - a.simMs) / span, 0, 1),
          extrapSec: 0,
        };
      }
    }

    return { prev: snaps[0].state, curr: snaps[1].state, alpha: 0, extrapSec: 0 };
  }

  syncAndRender(packetQueue, fallbackState, myPlayerId, timeMs, localInput = null, opts = {}) {
    if (this.disposed) return;

    const rawFrameMs = timeMs - this.lastFrameAt;
    const dt = clamp(rawFrameMs / 1000, 0.001, 0.05);
    this.lastFrameAt = timeMs;

    // Adaptive FPS governor: if sustained < 38 FPS (> 26ms/frame), gracefully lower DPR & shadows
    if (!this.autoDowngraded && this.graphicsQuality !== 'low' && rawFrameMs > 0 && rawFrameMs < 200) {
      this.perfAccumMs += rawFrameMs;
      this.perfFrameCount += 1;
      if (this.perfFrameCount >= 45) {
        const avgMs = this.perfAccumMs / this.perfFrameCount;
        this.perfAccumMs = 0;
        this.perfFrameCount = 0;
        if (avgMs > 26) {
          this.autoDowngraded = true;
          this.renderer.setPixelRatio(1.0);
          this.renderer.shadowMap.enabled = false;
          this.sun.castShadow = false;
          this.renderer.toneMapping = THREE.NoToneMapping;
        }
      }
    }

    if (this.initData?.ghostFrames?.length >= 4 && !this.ghostEntry) {
      this.buildGhostKart();
    }

    if (timeMs < this.hitStopUntilMs) {
      this.camera.position.copy(this.camPos);
      if (this.shakeTrauma > 0.01) {
        const shakeAmt = this.shakeTrauma * this.shakeTrauma * 11;
        this.camera.position.x += (Math.random() - 0.5) * shakeAmt;
        this.camera.position.y += (Math.random() - 0.5) * shakeAmt;
      }
      this.camera.lookAt(this.camLook);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    this.ingestPackets(packetQueue);
    if (this.snapshots.length === 0 && fallbackState) {
      this.snapshots.push({ simMs: (fallbackState.tickSeq || 0) * SERVER_TICK_MS, state: fallbackState });
    }

    const sample = this.sampleInterpolatedSnapshots(timeMs);
    if (!sample) return;

    const { prev: prevState, curr: state, alpha, extrapSec = 0 } = sample;
    this.skidDirty = false;
    this.particleColorDirty = false;

    if (state.phase === 'finished' && !this.finishReplayTriggered && state.mode !== 'time_trial') {
      this.finishReplayTriggered = true;
      this.slowMoFinishUntilMs = timeMs + 2200;
    }

    const targetDensity = state.blizzardActive ? 0.00145 : this.trackTheme === 'cavern' ? 0.00038 : 0.00021;
    this.fog.density += (targetDensity - this.fog.density) * (1 - Math.exp(-3.5 * dt));
    const targetFogHex = state.blizzardActive ? (this.trackTheme === 'caldera' ? 0x7c2d12 : 0xe2e8f0) : this.baseFogHex;
    this.fog.color.lerp(this.dummyColor.setHex(targetFogHex), 1 - Math.exp(-2.8 * dt));
    if (this.lakeMat && this.trackTheme !== 'caldera') {
      this.lakeMat.color.setHex(state.pondCracked ? 0x0c4a6e : 0x38bdf8);
    }

    if (this.gantryLights?.length) {
      const lightColor =
        state.phase === 'countdown'
          ? state.countdownSec <= 1
            ? 0xfacc15
            : 0xef4444
          : 0x22c55e;
      for (const b of this.gantryLights) {
        b.material.color.setHex(lightColor);
      }
    }

    for (const sp of this.steamParticles) {
      sp.phase = (sp.phase + dt * 0.75) % 1;
      sp.mesh.position.set(sp.baseX, sp.baseY + 5 + sp.phase * 52, sp.baseZ);
      const sc = 0.65 + sp.phase * 0.7;
      sp.mesh.scale.set(sc, sc, 1);
      sp.mesh.material.opacity = (1 - sp.phase) * 0.48;
    }

    if (!this.crateAssets) {
      this.crateAssets = {
        boxGeo: new THREE.BoxGeometry(28, 28, 28),
        ribAGeo: new THREE.BoxGeometry(30, 30, 6.5),
        ribBGeo: new THREE.BoxGeometry(6.5, 30, 30),
        haloGeo: new THREE.RingGeometry(20, 27, 16),
        beaconGeo: new THREE.CylinderGeometry(10, 22, 160, 8, 1, true),
        redBoxMat: new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.28, metalness: 0.15 }),
        goldBoxMat: new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.28, metalness: 0.2 }),
        ribMat: new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.22, metalness: 0.35 }),
        redHaloMat: new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }),
        goldHaloMat: new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.65 }),
        beaconMat: new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
      };
    }
    const ca = this.crateAssets;
    for (const c of state.crates || []) {
      let mesh = this.crateMeshes.get(c.id);
      if (!mesh) {
        mesh = new THREE.Group();
        const box = new THREE.Mesh(ca.boxGeo, ca.redBoxMat);
        const ribbonA = new THREE.Mesh(ca.ribAGeo, ca.ribMat);
        const ribbonB = new THREE.Mesh(ca.ribBGeo, ca.ribMat);
        const halo = new THREE.Mesh(ca.haloGeo, ca.redHaloMat);
        halo.rotation.x = -Math.PI / 2;
        halo.position.y = -15;

        const beacon = new THREE.Mesh(ca.beaconGeo, ca.beaconMat);
        beacon.position.y = 75;
        beacon.visible = false;

        mesh.add(box, ribbonA, ribbonB, halo, beacon);
        mesh.userData = { box, halo, beacon };
        this.scene.add(mesh);
        this.crateMeshes.set(c.id, mesh);
      }
      mesh.visible = Boolean(c.active);
      if (!c.active) continue;
      const bob = Math.sin(timeMs * 0.005 + c.x * 0.01) * 5;
      mesh.position.set(c.x, (c.z || 0) + 20 + bob, c.y);
      mesh.userData.box.rotation.y = timeMs * 0.0022;
      mesh.userData.box.material = c.golden ? ca.goldBoxMat : ca.redBoxMat;
      mesh.userData.halo.position.y = -(19 + bob);
      mesh.userData.halo.material = c.golden ? ca.goldHaloMat : ca.redHaloMat;
      mesh.userData.beacon.visible = Boolean(c.golden);
    }

    const prevKartMap = new Map();
    if (prevState?.karts) {
      for (const pk of prevState.karts) prevKartMap.set(pk.id, pk);
    }

    const seenKarts = new Set();
    const interpPosMap = new Map();
    let myKartInterp = null;
    let leaderPos = null;

    for (const k of state.karts || []) {
      seenKarts.add(k.id);
      const pk = prevKartMap.get(k.id);
      const canInterp = pk && !pk.respawning && !k.respawning && Math.hypot(k.x - pk.x, k.y - pk.y) < 350;

      const isMe = k.id === myPlayerId;
      let renderSource = k;

      let ix = canInterp ? lerp(pk.x, k.x, alpha) + (alpha >= 1 && !isMe ? (k.vx || 0) * extrapSec : 0) : k.x;
      let iy = canInterp ? lerp(pk.y, k.y, alpha) + (alpha >= 1 && !isMe ? (k.vy || 0) * extrapSec : 0) : k.y;
      let iz = canInterp ? lerp(pk.z, k.z, alpha) + (alpha >= 1 && !isMe ? (k.vz || 0) * extrapSec : 0) : k.z;
      let iSlope = canInterp ? lerp(pk.slope || 0, k.slope || 0, alpha) : k.slope || 0;
      let iBank = canInterp ? lerp(pk.bank || 0, k.bank || 0, alpha) : k.bank || 0;
      let iHeading = canInterp ? lerpAngle(pk.heading, k.heading, alpha) : k.heading;
      let iDrift = canInterp ? lerp(pk.driftAngle, k.driftAngle, alpha) : k.driftAngle;
      let iSteer = canInterp ? lerp(pk.steer || 0, k.steer || 0, alpha) : k.steer || 0;
      let iSuspZ = canInterp ? lerp(pk.suspZ || 0, k.suspZ || 0, alpha) : k.suspZ || 0;
      let iPitch = canInterp ? lerp(pk.pitch || 0, k.pitch || 0, alpha) : k.pitch || 0;
      let iRoll = canInterp ? lerp(pk.roll || 0, k.roll || 0, alpha) : k.roll || 0;

      if (isMe && opts.predictor) {
        const latestAuthState = opts.latestState || state;
        const latestKart = latestAuthState?.karts?.find((lk) => lk.id === k.id) || k;
        const predKart = opts.predictor.updateFrame(latestKart, latestAuthState, localInput, dt);
        renderSource = predKart;
        ix = predKart.x;
        iy = predKart.y;
        iz = predKart.z;
        iSlope = predKart.slope ?? iSlope;
        iBank = predKart.bank ?? iBank;
        iHeading = predKart.heading;
        iDrift = predKart.driftAngle ?? iDrift;
        iSteer = predKart.steer ?? iSteer;
        iSuspZ = predKart.suspZ ?? iSuspZ;
        iPitch = predKart.pitch ?? iPitch;
        iRoll = predKart.roll ?? iRoll;
      }

      const followId = opts.spectateId || myPlayerId;
      interpPosMap.set(k.id, { x: ix, y: iy, z: iz });
      if (k.isLeader && !k.respawning) {
        leaderPos = { x: ix, y: iy, z: iz };
      }
      if (k.id === followId) {
        const rvx = typeof renderSource.vx === 'number' ? renderSource.vx : Math.cos(iHeading) * (renderSource.speed || 0);
        const rvy = typeof renderSource.vy === 'number' ? renderSource.vy : Math.sin(iHeading) * (renderSource.speed || 0);
        const spd2d = Math.hypot(rvx, rvy);
        const travelHeading = spd2d > 80 && (renderSource.speed || 0) >= 0 ? Math.atan2(rvy, rvx) : iHeading;
        myKartInterp = {
          ...renderSource,
          x: ix,
          y: iy,
          z: iz,
          slope: iSlope,
          bank: iBank,
          heading: iHeading,
          travelHeading,
          driftAngle: iDrift,
          suspZ: iSuspZ,
          pitch: iPitch,
          roll: iRoll,
        };
      }

      const targetSpec = k.spec || 'interceptor';
      let entry = this.kartMeshes.get(k.id);
      if (entry && entry.spec !== targetSpec) {
        this.scene.remove(entry.group);
        disposeObject3D(entry.group);
        entry = null;
      }
      if (!entry) {
        entry = createKartMesh(k, { showTag: !isMe });
        entry.group.rotation.order = 'YXZ';
        this.scene.add(entry.group);
        this.kartMeshes.set(k.id, entry);
      }

      if (k.respawning || k.eliminated) {
        entry.group.visible = false;
        continue;
      }

      entry.group.visible = true;
      const iceHop = renderSource.iceTires ? Math.abs(Math.sin(timeMs * 0.018)) * 7 : 0;
      entry.group.position.set(ix, iz + iceHop, iy);
      entry.group.rotation.y = -(iHeading + iDrift * 0.14);
      entry.group.rotation.z = clamp(iSlope, -0.35, 0.35);
      entry.group.rotation.x = -clamp(iBank, -0.25, 0.25);

      entry.shadowDisc.position.y = 0.45;
      entry.shadowDisc.scale.setScalar(1);

      entry.bodyTilt.position.y = iSuspZ;
      entry.bodyTilt.rotation.x = -clamp(iRoll || iSteer * 0.08 + iDrift * 0.12, -0.18, 0.18);
      entry.bodyTilt.rotation.z = clamp(iPitch, -0.12, 0.12);
      if (entry.scarf) {
        entry.scarf.rotation.y = Math.sin(timeMs * 0.016 + ix * 0.02) * 0.28;
      }

      for (const fp of entry.frontPivots) {
        fp.rotation.y = -iSteer * 0.44;
      }
      entry.wheelSpinAngle -= ((renderSource.speed || 0) * dt) / 8.5;
      for (const ws of entry.wheelSpinners) {
        ws.rotation.z = entry.wheelSpinAngle;
      }

      entry.roundWheels.forEach((w) => {
        w.visible = !renderSource.iceTires;
      });
      entry.iceWheels.forEach((w) => {
        w.visible = Boolean(renderSource.iceTires);
      });

      const isBraking = isMe && localInput ? Boolean(localInput.brake) : Boolean(k.braking);
      setKartBrakeLight(entry, isBraking);

      const showFlame = renderSource.boosted || renderSource.yetiActive || renderSource.nitroActive;
      entry.flameL.visible = showFlame;
      entry.flameR.visible = showFlame;
      if (showFlame) {
        const sc = (renderSource.nitroActive ? 1.15 : 0.85) + Math.sin(timeMs * 0.045) * 0.35;
        entry.flameL.scale.set(sc, sc, sc);
        entry.flameR.scale.set(sc, sc, sc);
      }

      if (isMe && (renderSource.wallHitTimer || 0) > 0.08 && Math.abs(renderSource.speed || 0) > 120) {
        if (
          (renderSource.wallHitTimer || 0) > 0.12 &&
          (renderSource.wallImpactSpeed || 0) > 220 &&
          timeMs - (this.lastWallShakeAt || 0) > 240
        ) {
          this.lastWallShakeAt = timeMs;
          this.addShake(0.11);
        }
        this.spawnParticle(
          ix + (Math.random() - 0.5) * 24,
          iz + 8,
          iy + (Math.random() - 0.5) * 24,
          (Math.random() - 0.5) * 140,
          45 + Math.random() * 65,
          (Math.random() - 0.5) * 140,
          0xfacc15,
          0.9,
          0.26
        );
      }

      const latSlipMag = Math.abs(renderSource.vLat || 0);
      const showSparks = (renderSource.driftTier || 0) > 0;
      const showTireSkid = showSparks || (latSlipMag > 160 && Math.abs(renderSource.speed || 0) > 260);
      entry.sparkL.visible = showSparks;
      entry.sparkR.visible = showSparks;
      if (showSparks) {
        entry.sparkMat.color.setHex(renderSource.driftTier >= 2 ? 0xf97316 : 0x38bdf8);
        const sScale = (renderSource.driftTier >= 2 ? 1.45 : 1.0) + Math.sin(timeMs * 0.06) * 0.35;
        entry.sparkL.scale.setScalar(sScale);
        entry.sparkR.scale.setScalar(sScale);
      }

      if (showTireSkid) {
        if (Math.random() < (showSparks ? 0.72 : 0.45)) {
          const perpX = -Math.sin(iHeading) * 15;
          const perpY = Math.cos(iHeading) * 15;
          this.stampSkidMark(ix + perpX, iz, iy + perpY, iHeading, iSlope, iBank);
          this.stampSkidMark(ix - perpX, iz, iy - perpY, iHeading, iSlope, iBank);
        }

        if (Math.random() < (showSparks ? 0.65 : 0.35)) {
          this.spawnParticle(
            ix - Math.cos(iHeading) * 20 + (Math.random() - 0.5) * 14,
            iz + 5,
            iy - Math.sin(iHeading) * 20 + (Math.random() - 0.5) * 14,
            (Math.random() - 0.5) * 60,
            35 + Math.random() * 45,
            (Math.random() - 0.5) * 60,
            showSparks ? (renderSource.driftTier >= 2 ? 0xf97316 : 0x38bdf8) : 0xe2e8f0,
            0.75,
            0.28
          );
        }
      } else if (Math.abs(renderSource.speed || 0) > 360 && Math.random() < (k.trail && k.trail !== 'standard' ? 0.45 : 0.22)) {
        const trailHex =
          k.trail === 'frost_mist'
            ? 0x7dd3fc
            : k.trail === 'ember_sparks'
              ? 0xf97316
              : k.trail === 'gold_plasma'
                ? 0xfacc15
                : 0xf8fafc;
        this.spawnParticle(
          ix - Math.cos(iHeading) * 22 + (Math.random() - 0.5) * 16,
          iz + 3,
          iy - Math.sin(iHeading) * 22 + (Math.random() - 0.5) * 16,
          (Math.random() - 0.5) * 30,
          20 + Math.random() * 20,
          (Math.random() - 0.5) * 30,
          trailHex,
          k.trail === 'gold_plasma' ? 0.72 : 0.55,
          0.28
        );
      }

      entry.plow.visible = Boolean(k.yetiActive);
      entry.shield.visible = Boolean(k.shielded);
      if (entry.strobeMats?.length === 2) {
        const phase = Math.floor(timeMs / 150) % 2;
        entry.strobeMats[0].emissiveIntensity = phase === 0 ? 2.1 : 0.25;
        entry.strobeMats[1].emissiveIntensity = phase === 1 ? 2.1 : 0.25;
      }
      if (k.shielded) entry.shield.rotation.y += dt * 1.8;

      if (entry.hud) {
        updateKartHudSprite(entry.hud, k.name, k.hp, k.color);
      }
    }

    for (const [id, entry] of this.kartMeshes.entries()) {
      if (!seenKarts.has(id)) {
        this.scene.remove(entry.group);
        disposeObject3D(entry.group);
        this.kartMeshes.delete(id);
      }
    }

    if (leaderPos) {
      this.leaderHalo.visible = true;
      this.leaderHalo.position.set(leaderPos.x, leaderPos.z + 38 + Math.sin(timeMs * 0.008) * 3, leaderPos.y);
    } else {
      this.leaderHalo.visible = false;
    }

    // Ghost Kart Interpolation for Time Trial
    if (this.ghostEntry && this.initData?.ghostFrames?.length >= 4 && state.phase === 'racing') {
      const frames = this.initData.ghostFrames;
      const maxT = frames[frames.length - 1][0] || 1;
      const lapTimeNow = (state.raceElapsedMs || 0) % maxT;
      let idx = 0;
      while (idx < frames.length - 2 && frames[idx + 1][0] < lapTimeNow) idx += 1;
      const f0 = frames[idx];
      const f1 = frames[Math.min(frames.length - 1, idx + 1)];
      const frac = f1[0] > f0[0] ? (lapTimeNow - f0[0]) / (f1[0] - f0[0]) : 0;
      this.ghostEntry.group.visible = true;
      this.ghostEntry.group.position.set(lerp(f0[1], f1[1], frac), lerp(f0[3], f1[3], frac), lerp(f0[2], f1[2], frac));
      this.ghostEntry.group.rotation.y = -lerpAngle(f0[4], f1[4], frac);
    } else if (this.ghostEntry) {
      this.ghostEntry.group.visible = false;
    }

    if (myKartInterp?.empTargetId && interpPosMap.has(myKartInterp.empTargetId)) {
      const tp = interpPosMap.get(myKartInterp.empTargetId);
      this.empLockRing.visible = true;
      this.empLockRing.position.set(tp.x, tp.z + 10, tp.y);
      const pulse = 0.85 + Math.sin(timeMs * 0.018) * 0.16;
      this.empLockRing.scale.setScalar(pulse);
    } else {
      this.empLockRing.visible = false;
    }

    if (myKartInterp) {
      this.snowPoints.position.set(myKartInterp.x, myKartInterp.z, myKartInterp.y);
      // Texel-snap shadow frustum to 16-unit grid to prevent edge shimmer
      const sx = Math.round(myKartInterp.x / 16) * 16;
      const sy = Math.round(myKartInterp.z / 16) * 16;
      const sz = Math.round(myKartInterp.y / 16) * 16;
      this.sun.target.position.set(sx, sy, sz);
      this.sun.position.set(sx + 520, sy + 780, sz + 420);
    }
    if (this.snowPoints.visible) {
      const posAttr = this.snowPoints.geometry.getAttribute('position');
      const fallSpeed = (state.blizzardActive ? 310 : 120) * dt;
      const rawWind = state.windForce ? state.windForce * 2.2 : state.blizzardActive ? 210 : 28;
      const windSpeed = rawWind * dt;
      for (let i = 0; i < posAttr.count; i++) {
        let y = posAttr.getY(i) - fallSpeed;
        let x = posAttr.getX(i) + windSpeed;
        if (y < -40) y = 320;
        if (x > 800) x = -800;
        else if (x < -800) x = 800;
        posAttr.setXY(i, x, y);
      }
      posAttr.needsUpdate = true;
    }

    const prevProjMap = new Map();
    if (prevState?.projectiles) {
      for (const pp of prevState.projectiles) prevProjMap.set(pp.id, pp);
    }

    const seenProj = new Set();
    for (const p of state.projectiles || []) {
      seenProj.add(p.id);
      const pp = prevProjMap.get(p.id);
      const px = pp ? lerp(pp.x, p.x, alpha) : p.x;
      const py = pp ? lerp(pp.y, p.y, alpha) : p.y;
      const pz = pp ? lerp(pp.z, p.z, alpha) : p.z;
      const ph = pp ? lerpAngle(pp.heading, p.heading, alpha) : p.heading;

      let mesh = this.projMeshes.get(p.id);
      if (!mesh) {
        if (p.kind === 'ICICLE') {
          const geo = new THREE.ConeGeometry(7, 32, 6);
          geo.rotateZ(-Math.PI / 2);
          mesh = new THREE.Mesh(
            geo,
            new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.75 })
          );
        } else if (p.kind === 'AVALANCHE' || p.kind === 'ICICLE_DROP' || p.kind === 'MAGMA_BOMB') {
          const isMagma = p.kind === 'MAGMA_BOMB';
          const isDrop = p.kind === 'ICICLE_DROP';
          mesh = new THREE.Mesh(
            isDrop ? new THREE.ConeGeometry(12, 38, 6) : new THREE.DodecahedronGeometry(16, 1),
            new THREE.MeshStandardMaterial({
              color: isMagma ? 0xf97316 : isDrop ? 0xbae6fd : 0xf8fafc,
              emissive: isMagma ? 0xdc2626 : isDrop ? 0x0284c7 : 0x64748b,
              emissiveIntensity: isMagma ? 0.9 : 0.35,
              roughness: 0.4,
            })
          );
          if (isDrop) mesh.rotation.x = Math.PI;
        } else if (p.kind === 'SHARD') {
          const geo = new THREE.ConeGeometry(4.5, 20, 4);
          geo.rotateZ(-Math.PI / 2);
          mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x7dd3fc }));
        } else {
          mesh = new THREE.Mesh(
            new THREE.SphereGeometry(9.5, 12, 10),
            new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x93c5fd, emissiveIntensity: 0.35 })
          );
        }
        mesh.castShadow = true;
        this.scene.add(mesh);
        this.projMeshes.set(p.id, mesh);
      }
      mesh.position.set(px, pz, py);
      mesh.rotation.y = -ph;
      if (p.kind === 'AVALANCHE' || p.kind === 'ICICLE_DROP' || p.kind === 'MAGMA_BOMB') {
        if (p.kind !== 'ICICLE_DROP') {
          mesh.rotation.x += dt * 7;
          mesh.rotation.z += dt * 5;
        }
        if (p.targetX !== undefined && p.targetY !== undefined) {
          let ring = this.avalancheRings.get(p.id);
          if (!ring) {
            ring = new THREE.Mesh(
              new THREE.RingGeometry(140, 195, 28),
              new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
            );
            ring.rotation.x = -Math.PI / 2;
            ring.position.set(p.targetX, (p.targetZ || 0) + 1.5, p.targetY);
            this.scene.add(ring);
            this.avalancheRings.set(p.id, ring);
          }
          ring.scale.setScalar(0.88 + Math.sin(timeMs * 0.02) * 0.12);
        }
      }

      if (Math.random() < 0.45) {
        this.spawnParticle(
          px,
          pz,
          py,
          (Math.random() - 0.5) * 20,
          (Math.random() - 0.5) * 20,
          (Math.random() - 0.5) * 20,
          p.kind === 'ICICLE' ? 0x38bdf8 : p.kind === 'AVALANCHE' ? 0xf97316 : 0xe0f2fe,
          0.55,
          0.22
        );
      }
    }

    for (const [id, mesh] of this.projMeshes.entries()) {
      if (!seenProj.has(id)) {
        this.scene.remove(mesh);
        disposeObject3D(mesh);
        this.projMeshes.delete(id);
        const ring = this.avalancheRings.get(id);
        if (ring) {
          this.scene.remove(ring);
          disposeObject3D(ring);
          this.avalancheRings.delete(id);
        }
      }
    }

    const seenMines = new Set();
    for (const m of state.mines || []) {
      seenMines.add(m.id);
      let mesh = this.mineMeshes.get(m.id);
      if (!mesh) {
        mesh = new THREE.Group();
        mesh.rotation.order = 'YXZ';
        const bar = new THREE.Mesh(
          new THREE.BoxGeometry(12, 4, 78),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.5 })
        );
        mesh.add(bar);
        const spikes = [];
        for (let s = -2; s <= 2; s++) {
          const sp = new THREE.Mesh(
            new THREE.ConeGeometry(4.5, 14, 5),
            new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.75 })
          );
          sp.position.set(0, 7, s * 15);
          mesh.add(sp);
          spikes.push(sp);
        }
        mesh.userData.spikes = spikes;
        this.scene.add(mesh);
        this.mineMeshes.set(m.id, mesh);
      }
      mesh.position.set(m.x, (m.z || 0) + 2, m.y);
      mesh.rotation.y = -(m.angle || 0);
      mesh.rotation.z = m.slope || 0;
      mesh.rotation.x = -(m.bank || 0);
      const glow = m.armed ? 0.65 + Math.sin(timeMs * 0.015) * 0.35 : 0.12;
      for (const sp of mesh.userData.spikes) {
        sp.material.emissiveIntensity = glow;
      }
    }
    for (const [id, mesh] of this.mineMeshes.entries()) {
      if (!seenMines.has(id)) {
        this.scene.remove(mesh);
        disposeObject3D(mesh);
        this.mineMeshes.delete(id);
      }
    }

    for (const ex of state.explosions || []) {
      const exKey = ex.id || `${ex.x}-${ex.y}-${ex.kind}`;
      if (!this.seenExplosionIds.has(exKey)) {
        this.seenExplosionIds.add(exKey);
        const isFiery = ex.kind === 'KO' || ex.kind === 'AVALANCHE';
        const ringColor = ex.kind === 'SHATTER' ? 0xbae6fd : isFiery ? 0xf97316 : 0x38bdf8;
        const shock = new THREE.Mesh(
          new THREE.TorusGeometry(ex.radius * 0.42, 4.5, 8, 24),
          new THREE.MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.85 })
        );
        shock.rotation.x = Math.PI / 2;
        shock.position.set(ex.x, (ex.z || 0) + 12, ex.y);
        this.scene.add(shock);
        this.explosionMeshes.push({ mesh: shock, life: 0.42, maxLife: 0.42 });

        const burstCount = isFiery ? 16 : 9;
        for (let b = 0; b < burstCount; b++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 90 + Math.random() * 220;
          this.spawnParticle(
            ex.x,
            (ex.z || 0) + 18,
            ex.y,
            Math.cos(ang) * spd,
            90 + Math.random() * 190,
            Math.sin(ang) * spd,
            b % 2 === 0 ? ringColor : 0xf8fafc,
            isFiery ? 1.35 : 0.95,
            0.48
          );
        }

        if (myKartInterp && Math.hypot(ex.x - myKartInterp.x, ex.y - myKartInterp.y) < 360) {
          this.addShake(isFiery ? 0.55 : 0.25);
        }
      }
    }
    if (this.seenExplosionIds.size > 120) this.seenExplosionIds.clear();

    for (const h of state.hitEvents || []) {
      if (!this.seenHitShakeIds.has(h.id)) {
        this.seenHitShakeIds.add(h.id);
        if (h.attackerId === myPlayerId || h.victimId === myPlayerId) {
          const isBig = h.ko || h.weapon === 'CRYO_SHATTER';
          this.addShake(isBig ? 0.72 : h.weapon === 'PURSUIT_SLAM' ? 0.45 : 0.28);
          if (isBig && h.attackerId === myPlayerId) {
            this.hitStopUntilMs = timeMs + 55;
          }
        }
      }
    }
    if (this.seenHitShakeIds.size > 120) this.seenHitShakeIds.clear();

    for (let i = this.explosionMeshes.length - 1; i >= 0; i--) {
      const em = this.explosionMeshes[i];
      em.life -= dt;
      const progress = 1 - Math.max(0, em.life / em.maxLife);
      const sc = 0.55 + progress * 1.45;
      em.mesh.scale.set(sc, sc, 1);
      em.mesh.material.opacity = Math.max(0, (1 - progress) * 0.85);
      if (em.life <= 0) {
        this.scene.remove(em.mesh);
        disposeObject3D(em.mesh);
        this.explosionMeshes.splice(i, 1);
      }
    }

    let anyParticleDirty = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.life <= 0) continue;
      anyParticleDirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        this.dummyScale.set(0, 0, 0);
        this.dummyMat4.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
        this.particleInst.setMatrixAt(i, this.dummyMat4);
        continue;
      }
      p.vy -= 360 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const s = p.scale * (p.life / p.maxLife);
      this.dummyPos.set(p.x, p.y, p.z);
      this.dummyScale.set(s, s, s);
      this.dummyMat4.compose(this.dummyPos, this.dummyQuat, this.dummyScale);
      this.particleInst.setMatrixAt(i, this.dummyMat4);
    }
    if (anyParticleDirty) {
      this.particleInst.instanceMatrix.needsUpdate = true;
    }
    if (this.particleColorDirty && this.particleInst.instanceColor) {
      this.particleInst.instanceColor.needsUpdate = true;
    }
    if (this.skidDirty) {
      this.skidInst.instanceMatrix.needsUpdate = true;
    }

    // AAA Velocity-Tracking & Suspension-Aware Chase Camera
    if (myKartInterp) {
      if (myKartInterp.nitroActive && !this.wasPlayerNitro) {
        this.addShake(0.24);
      }
      this.wasPlayerNitro = Boolean(myKartInterp.nitroActive);

      const speedPct = clamp(Math.abs(myKartInterp.speed || 0) / 860, 0, 1.3);
      const boostFov = myKartInterp.nitroActive || myKartInterp.yetiActive ? 8 : myKartInterp.boosted ? 4.5 : 0;
      const targetFov = 61 + speedPct * 9.5 + boostFov;
      if (Math.abs(this.camera.fov - targetFov) > 0.03) {
        this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-8.5 * dt));
        this.camera.updateProjectionMatrix();
      }

      const slopeVal = myKartInterp.slope || 0;
      const suspBounce = myKartInterp.suspZ || 0;
      const isFinishReplay = timeMs < this.slowMoFinishUntilMs;
      if (isFinishReplay) {
        const orbitAngle = timeMs * 0.0018;
        this.tmpDesiredPos.set(
          myKartInterp.x + Math.cos(orbitAngle) * 145,
          myKartInterp.z + 62,
          myKartInterp.y + Math.sin(orbitAngle) * 145
        );
        this.tmpDesiredLook.set(myKartInterp.x, myKartInterp.z + 18, myKartInterp.y);
      } else {
        // Swing camera slightly outside drift trajectory so driver looks smoothly toward corner exit
        const camYaw = lerpAngle(myKartInterp.travelHeading ?? myKartInterp.heading, myKartInterp.heading, 0.34);
        const distBack = 160 + speedPct * 16 + (myKartInterp.nitroActive ? 22 : 0);
        this.tmpDesiredPos.set(
          myKartInterp.x - Math.cos(camYaw) * distBack,
          myKartInterp.z + 82 + suspBounce * 0.35 - slopeVal * 62,
          myKartInterp.y - Math.sin(camYaw) * distBack
        );
        this.tmpDesiredLook.set(
          myKartInterp.x + Math.cos(myKartInterp.heading) * 148,
          myKartInterp.z + 22 + suspBounce * 0.2 + slopeVal * 135,
          myKartInterp.y + Math.sin(myKartInterp.heading) * 148
        );
      }

      this.camPos.lerp(this.tmpDesiredPos, 1 - Math.exp(-18 * dt));
      this.camLook.lerp(this.tmpDesiredLook, 1 - Math.exp(-22 * dt));

      this.camera.position.copy(this.camPos);
      if (this.shakeTrauma > 0.01) {
        const shakeAmt = this.shakeTrauma * this.shakeTrauma * 9;
        this.camera.position.x += (Math.random() - 0.5) * shakeAmt;
        this.camera.position.y += (Math.random() - 0.5) * shakeAmt;
        this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.4);
      }
      this.camera.lookAt(this.camLook);
    }

    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    disposeObject3D(this.scene);
    this.renderer.dispose();
    if (this.renderer.domElement && this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

export class KartShowcase3D {
  constructor(container, initialColor = '#f97316', initialSpec = 'interceptor') {
    this.container = container;
    this.disposed = false;
    this.currentColor = initialColor;
    this.currentSpec = String(initialSpec || 'interceptor').toLowerCase();

    const width = container.clientWidth || 620;
    const height = container.clientHeight || 380;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(39, width / height, 1, 500);
    this.camera.position.set(82, 40, 86);
    this.camera.lookAt(0, 12, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.cursor = 'grab';
    container.appendChild(this.renderer.domElement);

    // Warm overhead halogen + cool bay skylight + amber worklight rim (no cyan neon)
    const hemi = new THREE.HemisphereLight(0xf3efe6, 0x16171a, 1.05);
    const key = new THREE.DirectionalLight(0xfff1d6, 1.65);
    key.position.set(55, 118, 70);
    key.castShadow = true;
    key.shadow.mapSize.set(512, 512);
    key.shadow.camera.left = -72;
    key.shadow.camera.right = 72;
    key.shadow.camera.top = 72;
    key.shadow.camera.bottom = -72;
    const rim = new THREE.DirectionalLight(0xf59e0b, 0.72);
    rim.position.set(-76, 46, -70);
    const fill = new THREE.DirectionalLight(0xd4d4d8, 0.48);
    fill.position.set(-55, 68, 78);
    this.scene.add(hemi, key, rim, fill);

    // Procedural asphalt pit bay floor with amber hazard safety ring
    const floorCanvas = document.createElement('canvas');
    floorCanvas.width = 512;
    floorCanvas.height = 512;
    const fCtx = floorCanvas.getContext('2d');
    fCtx.fillStyle = '#181a1e';
    fCtx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 1600; i += 1) {
      fCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.16)';
      fCtx.fillRect((i * 73) % 512, (i * 139) % 512, 2, 2);
    }
    fCtx.strokeStyle = 'rgba(245, 158, 11, 0.68)';
    fCtx.lineWidth = 7;
    fCtx.setLineDash([20, 12]);
    fCtx.beginPath();
    fCtx.arc(256, 256, 154, 0, Math.PI * 2);
    fCtx.stroke();
    fCtx.setLineDash([]);
    fCtx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    fCtx.lineWidth = 2;
    fCtx.beginPath();
    fCtx.arc(256, 256, 174, 0, Math.PI * 2);
    fCtx.stroke();

    const floorTex = new THREE.CanvasTexture(floorCanvas);
    floorTex.anisotropy = 4;

    const floorDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(96, 98, 2, 48),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.9, metalness: 0.08 })
    );
    floorDisc.position.y = -3.4;
    floorDisc.receiveShadow = true;
    this.scene.add(floorDisc);

    // Octagonal machined steel turntable + hydraulic floor lift rails
    this.turntable = new THREE.Group();
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(42, 45, 2.4, 8),
      new THREE.MeshStandardMaterial({ color: 0x22252b, roughness: 0.42, metalness: 0.68 })
    );
    deck.position.y = -1.7;
    deck.receiveShadow = true;
    this.turntable.add(deck);

    const railMat = new THREE.MeshStandardMaterial({ color: 0x353942, roughness: 0.36, metalness: 0.72 });
    const stopMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45, metalness: 0.2 });
    for (const side of [-14, 14]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(52, 0.8, 9), railMat);
      rail.position.set(0, -0.45, side);
      rail.receiveShadow = true;
      this.turntable.add(rail);
      for (const endX of [-24.5, 24.5]) {
        const chock = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.3, 9.4), stopMat);
        chock.position.set(endX, -0.2, side);
        this.turntable.add(chock);
      }
    }

    this.kartEntry = createKartMesh(
      { name: 'Showcase', color: this.currentColor, spec: this.currentSpec },
      { showTag: false }
    );
    this.turntable.add(this.kartEntry.group);
    this.scene.add(this.turntable);

    // Interactive pointer drag-to-orbit
    this.isDragging = false;
    this.lastPointerX = 0;
    this.spinVel = 0.42;

    this.onPointerDown = (e) => {
      this.isDragging = true;
      this.lastPointerX = e.clientX;
      this.renderer.domElement.style.cursor = 'grabbing';
    };
    this.onPointerMove = (e) => {
      if (!this.isDragging) return;
      const dx = e.clientX - this.lastPointerX;
      this.lastPointerX = e.clientX;
      this.turntable.rotation.y += dx * 0.011;
      this.spinVel = clamp(dx * 0.16, -3.5, 3.5);
    };
    this.onPointerUp = () => {
      if (!this.isDragging) return;
      this.isDragging = false;
      this.renderer.domElement.style.cursor = 'grab';
    };

    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);

    this.lastTime = performance.now();
    this.paused = false;
    this.rafId = 0;
    this.animate = this.animate.bind(this);
    this.rafId = requestAnimationFrame(this.animate);
  }

  setPaused(paused) {
    const next = Boolean(paused);
    if (this.disposed || next === this.paused) return;
    this.paused = next;
    if (next) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    } else {
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this.animate);
    }
  }

  setColor(hex) {
    this.currentColor = hex;
    setKartLiveryColor(this.kartEntry, hex);
  }

  setSpec(spec) {
    const nextSpec = String(spec || 'interceptor').toLowerCase();
    if (this.disposed || nextSpec === this.currentSpec) return;
    this.currentSpec = nextSpec;
    if (this.kartEntry) {
      this.turntable.remove(this.kartEntry.group);
      disposeObject3D(this.kartEntry.group);
    }
    this.kartEntry = createKartMesh(
      { name: 'Showcase', color: this.currentColor, spec: this.currentSpec },
      { showTag: false }
    );
    this.turntable.add(this.kartEntry.group);
  }

  resize() {
    if (this.disposed || !this.container) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w > 0 && h > 0) {
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }
  }

  animate(now) {
    if (this.disposed) return;
    const dt = clamp((now - this.lastTime) / 1000, 0.001, 0.05);
    this.lastTime = now;

    if (!this.isDragging) {
      this.turntable.rotation.y += this.spinVel * dt;
      this.spinVel += (0.42 - this.spinVel) * Math.min(1, dt * 2.4);
    }
    for (const ws of this.kartEntry.wheelSpinners) {
      ws.rotation.z -= dt * 2.4;
    }
    if (this.kartEntry.scarf) {
      this.kartEntry.scarf.rotation.y = Math.sin(now * 0.005) * 0.16;
    }
    if (this.kartEntry.strobeMats?.length === 2) {
      const phase = Math.floor(now / 150) % 2;
      this.kartEntry.strobeMats[0].emissiveIntensity = phase === 0 ? 2.1 : 0.25;
      this.kartEntry.strobeMats[1].emissiveIntensity = phase === 1 ? 2.1 : 0.25;
    }

    this.renderer.render(this.scene, this.camera);
    this.rafId = requestAnimationFrame(this.animate);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    disposeObject3D(this.scene);
    this.renderer.dispose();
    if (this.renderer.domElement && this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

// Animated 3D Winner Ceremony Podium Scene for Top 3 Finishers
export class PodiumScene3D {
  constructor(container, winners = []) {
    this.container = container;
    this.disposed = false;

    const width = container.clientWidth || 560;
    const height = container.clientHeight || 240;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, width / height, 1, 600);
    this.camera.position.set(0, 62, 165);
    this.camera.lookAt(0, 22, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.shadowMap.enabled = true;
    container.appendChild(this.renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xfff1d6, 0x16181c, 1.15);
    const spot = new THREE.DirectionalLight(0xffffff, 1.55);
    spot.position.set(45, 130, 85);
    spot.castShadow = true;
    const amber = new THREE.DirectionalLight(0xf59e0b, 0.75);
    amber.position.set(-70, 55, -50);
    this.scene.add(hemi, spot, amber);

    const slots = [
      { idx: 0, x: 0, y: 18, accent: 0xfacc15 },
      { idx: 1, x: -56, y: 10, accent: 0xd4d4d8 },
      { idx: 2, x: 56, y: 6, accent: 0xf97316 },
    ];

    this.entries = [];
    for (const s of slots) {
      const winner = winners[s.idx];
      const pedH = s.y;
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(46, pedH, 46),
        new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.45, metalness: 0.5 })
      );
      box.position.set(s.x, pedH * 0.5, 0);
      box.receiveShadow = true;
      const rim = new THREE.Mesh(
        new THREE.BoxGeometry(48, 2.2, 48),
        new THREE.MeshBasicMaterial({ color: s.accent })
      );
      rim.position.set(s.x, pedH - 1.1, 0);
      this.scene.add(box, rim);

      if (winner) {
        const entry = createKartMesh(
          { name: winner.name, color: winner.color || '#f97316', spec: winner.spec || 'interceptor' },
          { showTag: false }
        );
        entry.group.scale.setScalar(0.68);
        entry.group.position.set(s.x, pedH + 0.4, 0);
        entry.group.rotation.y = Math.PI * 0.42 - s.idx * 0.25;
        this.scene.add(entry.group);
        this.entries.push(entry);
      }
    }

    // Gold/Orange/White Celebration Confetti Snow
    const confCount = 90;
    const confGeo = new THREE.BufferGeometry();
    const pos = new Float32Array(confCount * 3);
    for (let i = 0; i < confCount; i += 1) {
      pos[i * 3] = (Math.random() - 0.5) * 180;
      pos[i * 3 + 1] = Math.random() * 110;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    confGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.confetti = new THREE.Points(
      confGeo,
      new THREE.PointsMaterial({ color: 0xfacc15, size: 3.4, transparent: true, opacity: 0.85 })
    );
    this.scene.add(this.confetti);

    this.lastTime = performance.now();
    this.paused = false;
    this.rafId = 0;
    this.animate = this.animate.bind(this);
    this.rafId = requestAnimationFrame(this.animate);
  }

  setPaused(paused) {
    const next = Boolean(paused);
    if (this.disposed || next === this.paused) return;
    this.paused = next;
    if (next) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    } else {
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this.animate);
    }
  }

  animate(now) {
    if (this.disposed) return;
    const dt = clamp((now - this.lastTime) / 1000, 0.001, 0.05);
    this.lastTime = now;

    this.camera.position.x = Math.sin(now * 0.0007) * 28;
    this.camera.lookAt(0, 22, 0);

    const attr = this.confetti.geometry.getAttribute('position');
    for (let i = 0; i < attr.count; i += 1) {
      let y = attr.getY(i) - 24 * dt;
      if (y < 0) y = 108;
      attr.setY(i, y);
    }
    attr.needsUpdate = true;

    for (const e of this.entries) {
      if (e.strobeMats?.length === 2) {
        const phase = Math.floor(now / 150) % 2;
        e.strobeMats[0].emissiveIntensity = phase === 0 ? 2.1 : 0.25;
        e.strobeMats[1].emissiveIntensity = phase === 1 ? 2.1 : 0.25;
      }
    }

    this.renderer.render(this.scene, this.camera);
    this.rafId = requestAnimationFrame(this.animate);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    disposeObject3D(this.scene);
    this.renderer.dispose();
    if (this.renderer.domElement && this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
