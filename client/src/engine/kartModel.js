import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

let sharedCarbonTex = null;
const SHARED_ASSETS = new Set();
let sharedMats = null;
let sharedGeos = null;
const sharedWheelGeos = new Map();

function markShared(asset) {
  SHARED_ASSETS.add(asset);
  return asset;
}

function getCarbonTexture() {
  if (sharedCarbonTex) return sharedCarbonTex;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      ctx.fillStyle = ((x + y) / 8) % 2 === 0 ? '#162033' : '#0f172a';
      ctx.fillRect(x, y, 4, 4);
      ctx.fillRect(x + 4, y + 4, 4, 4);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  sharedCarbonTex = markShared(tex);
  return tex;
}

function getSharedKartMaterials() {
  if (sharedMats) return sharedMats;
  sharedMats = {
    carbonMat: markShared(new THREE.MeshStandardMaterial({ map: getCarbonTexture(), roughness: 0.45, metalness: 0.35 })),
    darkMat: markShared(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.3 })),
    chromeMat: markShared(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.88 })),
    accentMat: markShared(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32 })),
    tireMat: markShared(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.82 })),
    iceWheelMat: markShared(
      new THREE.MeshStandardMaterial({
        color: 0xbae6fd,
        emissive: 0x0284c7,
        emissiveIntensity: 0.35,
        roughness: 0.12,
        transparent: true,
        opacity: 0.88,
      })
    ),
    flameOuterMat: markShared(new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9 })),
    flameInnerMat: markShared(new THREE.MeshBasicMaterial({ color: 0x38bdf8 })),
    shadowDiscMat: markShared(
      new THREE.MeshBasicMaterial({
        color: 0x080f1d,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    ),
    visorMat: markShared(
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        emissive: 0x1e293b,
        emissiveIntensity: 0.4,
        roughness: 0.1,
        metalness: 0.85,
      })
    ),
    helmetMat: markShared(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.18, metalness: 0.12 })),
    glassMat: markShared(new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.12, metalness: 0.85 })),
    fogMat: markShared(new THREE.MeshStandardMaterial({ color: 0xfef9c3, emissive: 0xfde047, emissiveIntensity: 1.4, roughness: 0.2 })),
    plowMat: markShared(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.55,
        roughness: 0.2,
        metalness: 0.4,
      })
    ),
    shieldMat: markShared(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.24,
        wireframe: true,
      })
    ),
  };
  return sharedMats;
}

function getSharedKartGeometries() {
  if (sharedGeos) return sharedGeos;
  const flameOuterGeo = new THREE.ConeGeometry(4.8, 22, 8);
  flameOuterGeo.rotateZ(Math.PI / 2);
  const flameInnerGeo = new THREE.ConeGeometry(2.6, 15, 8);
  flameInnerGeo.rotateZ(Math.PI / 2);
  const plowGeo = new THREE.ConeGeometry(28, 24, 4);
  sharedGeos = {
    shadowDiscGeo: markShared(new THREE.CircleGeometry(29, 14)),
    iceWheelGeo: markShared(new THREE.BoxGeometry(17.5, 17.5, 11)),
    flameOuterGeo: markShared(flameOuterGeo),
    flameInnerGeo: markShared(flameInnerGeo),
    sparkGeo: markShared(new THREE.OctahedronGeometry(4.5, 0)),
    plowGeo: markShared(plowGeo),
    shieldGeo: markShared(new THREE.IcosahedronGeometry(36, 1)),
  };
  return sharedGeos;
}

function getSharedWheelPair(r, w) {
  const key = `${r}_${w}`;
  let pair = sharedWheelGeos.get(key);
  if (!pair) {
    const tireGeo = new THREE.CylinderGeometry(r, r, w, 12);
    tireGeo.rotateX(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(r * 0.54, r * 0.54, w + 0.5, 8);
    rimGeo.rotateX(Math.PI / 2);
    pair = { tireGeo: markShared(tireGeo), rimGeo: markShared(rimGeo) };
    sharedWheelGeos.set(key, pair);
  }
  return pair;
}

function bakeStaticBodyGroups(bodyTilt, skipMeshes = [], paintMat = null) {
  const skipSet = new Set(skipMeshes.filter(Boolean));
  const buckets = new Map();
  const toRemove = [];

  for (const child of bodyTilt.children) {
    if (!child.isMesh || skipSet.has(child)) continue;
    child.updateMatrix();
    const geom = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
    geom.applyMatrix4(child.matrix);
    if (!buckets.has(child.material)) {
      buckets.set(child.material, []);
    }
    buckets.get(child.material).push(geom);
    toRemove.push(child);
  }

  for (const child of toRemove) {
    bodyTilt.remove(child);
    if (!SHARED_ASSETS.has(child.geometry)) {
      child.geometry.dispose();
    }
  }

  for (const [mat, geos] of buckets.entries()) {
    const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
    if (geos.length > 1) {
      for (const g of geos) g.dispose();
    }
    if (merged) {
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = mat === paintMat;
      bodyTilt.add(m);
    }
  }
}

export function disposeObject3D(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry && !SHARED_ASSETS.has(obj.geometry)) {
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m.map && !SHARED_ASSETS.has(m.map)) m.map.dispose();
        if (!SHARED_ASSETS.has(m)) m.dispose();
      }
    }
  });
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function createKartHudSprite(name, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(66, 20.5, 1);
  sprite.position.set(0, 50, 0);

  const hud = { sprite, canvas, ctx, tex, lastHp: -1, lastName: name, color };
  updateKartHudSprite(hud, name, 100, color);
  return hud;
}

export function updateKartHudSprite(hud, name, hp, color) {
  if (!hud) return;
  const safeHp = Math.max(0, Math.min(100, Math.round(hp)));
  if (hud.lastHp === safeHp && hud.lastName === name && hud.color === color) return;
  hud.lastHp = safeHp;
  hud.lastName = name;
  hud.color = color;

  const { ctx, canvas, tex } = hud;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  drawRoundedRect(ctx, 20, 8, 216, 54, 12);
  ctx.fillStyle = 'rgba(11, 18, 32, 0.84)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = color || '#f97316';
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 20px "Barlow", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(name || 'Racer').slice(0, 14), 128, 27);

  const barX = 40;
  const barY = 44;
  const barW = 176;
  const barH = 9;
  drawRoundedRect(ctx, barX, barY, barW, barH, 4);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fill();

  const fillW = Math.max(4, (barW * safeHp) / 100);
  drawRoundedRect(ctx, barX, barY, fillW, barH, 4);
  ctx.fillStyle = safeHp > 55 ? '#22c55e' : safeHp > 25 ? '#f59e0b' : '#ef4444';
  ctx.fill();

  tex.needsUpdate = true;
}

function addOpenDriver(bodyTilt, mats, options = {}) {
  const { seatY = 17.5, helmetY = 25.2, withScarf = true } = options;
  const shared = getSharedKartMaterials();
  const torso = new THREE.Mesh(new THREE.BoxGeometry(9, 7.5, 9.5), mats.darkMat);
  torso.position.set(-1, seatY, 0);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(6.4, 12, 10), shared.helmetMat);
  helmet.position.set(0, helmetY, 0);

  const helmetStripe = new THREE.Mesh(new THREE.BoxGeometry(13.2, 2.0, 2.6), mats.paintMat);
  helmetStripe.position.set(-0.2, helmetY + 3.6, 0);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(5.8, 3.0, 10.8), shared.visorMat);
  visor.position.set(3.0, helmetY + 0.3, 0);
  bodyTilt.add(torso, helmet, helmetStripe, visor);

  let scarf = null;
  if (withScarf) {
    scarf = new THREE.Mesh(
      new THREE.BoxGeometry(13, 2, 4.2),
      new THREE.MeshStandardMaterial({ color: mats.baseColor, roughness: 0.7 })
    );
    scarf.position.set(-9.5, helmetY - 2.8, 2);
    bodyTilt.add(scarf);
  }
  return scarf;
}

// 1. INTERCEPTOR — Alpine Hyper-Proto Formula (Shark-fin, needle nose, dual-element aero wings)
function buildInterceptorBody(bodyTilt, mats) {
  const floorPlank = new THREE.Mesh(new THREE.BoxGeometry(49, 2.4, 24), mats.carbonMat);
  floorPlank.position.set(0, 5.4, 0);
  floorPlank.castShadow = true;

  const tub = new THREE.Mesh(new THREE.BoxGeometry(36, 9.5, 13.5), mats.paintMat);
  tub.position.set(0, 11.5, 0);
  tub.castShadow = true;

  const nose = new THREE.Mesh(new THREE.BoxGeometry(20, 5.2, 8.2), mats.paintMat);
  nose.position.set(20, 9.8, 0);
  nose.rotation.z = -0.16;
  nose.castShadow = true;

  const spineStripe = new THREE.Mesh(new THREE.BoxGeometry(34, 1.4, 3.8), mats.accentMat);
  spineStripe.position.set(7, 16.5, 0);

  // Sidepods + vents
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.BoxGeometry(22, 7.2, 7.2), mats.paintMat);
    pod.position.set(-3, 10.4, side * 10.4);
    pod.castShadow = true;
    const vent = new THREE.Mesh(new THREE.BoxGeometry(2, 5.2, 5.4), mats.darkMat);
    vent.position.set(8.2, 10.4, side * 10.4);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(20, 1.3, 1.0), mats.accentMat);
    blade.position.set(-3, 13.6, side * 14.0);
    bodyTilt.add(pod, vent, blade);
  }

  // LMP Dorsal Shark-Fin Engine Cover
  const sharkFin = new THREE.Mesh(new THREE.BoxGeometry(17, 9.5, 1.8), mats.paintMat);
  sharkFin.position.set(-13, 20.4, 0);
  sharkFin.castShadow = true;
  const sharkTrim = new THREE.Mesh(new THREE.BoxGeometry(16, 1.6, 2.0), mats.accentMat);
  sharkTrim.position.set(-13, 25.0, 0);
  const rollIntake = new THREE.Mesh(new THREE.BoxGeometry(7, 4.5, 5), mats.carbonMat);
  rollIntake.position.set(-5.5, 22.0, 0);

  // Wide Front Formula Splitter Wing + Endplates
  const frontWing = new THREE.Mesh(new THREE.BoxGeometry(8, 1.8, 36), mats.carbonMat);
  frontWing.position.set(28.5, 5.8, 0);
  frontWing.castShadow = true;
  for (const side of [-1, 1]) {
    const end = new THREE.Mesh(new THREE.BoxGeometry(9.5, 5.5, 1.8), mats.paintMat);
    end.position.set(28.5, 8.0, side * 18);
    bodyTilt.add(end);
  }

  // Swan-Neck High GT Rear Wing + Diffuser + Tail LED
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(5, 5.5, 16), mats.carbonMat);
  diffuser.position.set(-23.5, 7.6, 0);
  const brakeBar = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.2, 14), mats.brakeLightMat);
  brakeBar.position.set(-26.2, 11.4, 0);

  for (const side of [-1, 1]) {
    const swan = new THREE.Mesh(new THREE.BoxGeometry(2.8, 11.5, 1.6), mats.carbonMat);
    swan.position.set(-23.5, 19.5, side * 4.5);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.4, 7.5, 10), mats.chromeMat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(-25.5, 9.8, side * 4.8);
    const rEnd = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 1.8), mats.carbonMat);
    rEnd.position.set(-24.5, 25.0, side * 18.8);
    bodyTilt.add(swan, pipe, rEnd);
  }
  const rearWing = new THREE.Mesh(new THREE.BoxGeometry(10.5, 2.2, 37.5), mats.paintMat);
  rearWing.position.set(-24.5, 25.8, 0);
  rearWing.rotation.z = 0.14;
  rearWing.castShadow = true;
  const rearFlap = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.5, 37.8), mats.accentMat);
  rearFlap.position.set(-28.6, 26.4, 0);
  rearFlap.rotation.z = 0.14;

  bodyTilt.add(floorPlank, tub, nose, spineStripe, sharkFin, sharkTrim, rollIntake, frontWing, diffuser, brakeBar, rearWing, rearFlap);
  const scarf = addOpenDriver(bodyTilt, mats, { seatY: 16.8, helmetY: 24.4, withScarf: true });

  return {
    scarf,
    strobeMats: [],
    flameCoords: [
      { x: -29.8, y: 9.8, z: 4.8 },
      { x: -29.8, y: 9.8, z: -4.8 },
    ],
    sparkCoords: [
      { x: -19, y: 4.5, z: 17.5 },
      { x: -19, y: 4.5, z: -17.5 },
    ],
    wheelDefs: [
      { x: 15.5, y: 8.5, z: 16.8, front: true, r: 8.5, w: 6.8 },
      { x: 15.5, y: 8.5, z: -16.8, front: true, r: 8.5, w: 6.8 },
      { x: -15.5, y: 8.5, z: 17.6, front: false, r: 8.5, w: 7.4 },
      { x: -15.5, y: 8.5, z: -17.6, front: false, r: 8.5, w: 7.4 },
    ],
  };
}

// 2. APEX DRIFT — Widebody Winter Rally GT Coupe (Enclosed roof, fog lamps, wide fenders, ducktail wing)
function buildApexBody(bodyTilt, mats) {
  const shared = getSharedKartMaterials();
  const glassMat = shared.glassMat;
  const fogMat = shared.fogMat;

  // Rocker carbon skirt + widebody shell wrapping wheels
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(52, 2.8, 34), mats.carbonMat);
  skirt.position.set(-0.5, 5.2, 0);
  skirt.castShadow = true;

  const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(51, 8.8, 32), mats.paintMat);
  lowerBody.position.set(-0.5, 10.6, 0);
  lowerBody.castShadow = true;

  // Hood slope + hood louvers + white racing stripe
  const hood = new THREE.Mesh(new THREE.BoxGeometry(19.5, 3.6, 28), mats.paintMat);
  hood.position.set(14.8, 15.4, 0);
  hood.rotation.z = -0.09;
  const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(20, 1.0, 5.2), mats.accentMat);
  hoodStripe.position.set(14.8, 17.0, 0);
  hoodStripe.rotation.z = -0.09;

  // Closed Coupe Greenhouse (windshield, roof, roof scoop, rear fastback glass)
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(10.5, 7.6, 22), glassMat);
  windshield.position.set(5.5, 19.2, 0);
  windshield.rotation.z = -0.58;

  const roof = new THREE.Mesh(new THREE.BoxGeometry(18, 3.0, 22.5), mats.paintMat);
  roof.position.set(-5.5, 22.6, 0);
  roof.castShadow = true;
  const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(18.2, 0.8, 5.2), mats.accentMat);
  roofStripe.position.set(-5.5, 24.3, 0);
  const roofScoop = new THREE.Mesh(new THREE.BoxGeometry(7.5, 2.8, 5.8), mats.carbonMat);
  roofScoop.position.set(-1.5, 25.2, 0);

  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(12, 6.2, 21.5), glassMat);
  rearGlass.position.set(-16.5, 19.0, 0);
  rearGlass.rotation.z = 0.52;

  // Wide front drift lip + grille + quad rally fog lights
  const frontLip = new THREE.Mesh(new THREE.BoxGeometry(6, 2.0, 35), mats.carbonMat);
  frontLip.position.set(25.8, 5.4, 0);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.5, 5.2, 22), mats.darkMat);
  grille.position.set(25.2, 10.0, 0);
  for (const offsetZ of [-11.5, -6.2, 6.2, 11.5]) {
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 1.6, 10), fogMat);
    lamp.rotation.z = Math.PI / 2;
    lamp.position.set(25.5, 11.4, offsetZ);
    bodyTilt.add(lamp);
  }

  // Time-Attack Wing + Rear Diffuser + Brake Tail Bar + Outboard Dual Exhausts
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(4, 4.5, 28), mats.carbonMat);
  diffuser.position.set(-25.8, 6.8, 0);
  const tailBar = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.6, 28), mats.brakeLightMat);
  tailBar.position.set(-26.3, 12.6, 0);

  const rearWing = new THREE.Mesh(new THREE.BoxGeometry(8.5, 2.2, 34), mats.carbonMat);
  rearWing.position.set(-25.5, 21.4, 0);
  rearWing.rotation.z = 0.16;
  rearWing.castShadow = true;
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(2.5, 7.5, 1.6), mats.darkMat);
    strut.position.set(-24.2, 17.5, side * 9.5);
    const wEnd = new THREE.Mesh(new THREE.BoxGeometry(9.5, 6.5, 1.6), mats.paintMat);
    wEnd.position.set(-25.5, 21.0, side * 17);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.4, 6.5, 10), mats.chromeMat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(-27.2, 8.0, side * 9.5);
    bodyTilt.add(strut, wEnd, pipe);
  }

  bodyTilt.add(
    skirt,
    lowerBody,
    hood,
    hoodStripe,
    windshield,
    roof,
    roofStripe,
    roofScoop,
    rearGlass,
    frontLip,
    grille,
    diffuser,
    tailBar,
    rearWing
  );

  return {
    scarf: null,
    strobeMats: [],
    flameCoords: [
      { x: -30.5, y: 8.0, z: 9.5 },
      { x: -30.5, y: 8.0, z: -9.5 },
    ],
    sparkCoords: [
      { x: -18, y: 4.5, z: 18 },
      { x: -18, y: 4.5, z: -18 },
    ],
    wheelDefs: [
      { x: 15.5, y: 8.5, z: 17.0, front: true, r: 8.5, w: 7.0 },
      { x: 15.5, y: 8.5, z: -17.0, front: true, r: 8.5, w: 7.0 },
      { x: -15.5, y: 8.5, z: 17.6, front: false, r: 8.5, w: 7.6 },
      { x: -15.5, y: 8.5, z: -17.6, front: false, r: 8.5, w: 7.6 },
    ],
  };
}

// 3. ENFORCER — Armored Ice-Breaker Pursuit Rig (Bullbar rammer, lifted chassis, rollcage, strobe roofbar)
function buildEnforcerBody(bodyTilt, mats) {
  const strobeRedMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 1.6,
    roughness: 0.2,
  });
  const strobeAmberMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.35,
    roughness: 0.2,
  });

  // Lifted heavy chassis frame + front aluminum bash skidplate
  const frame = new THREE.Mesh(new THREE.BoxGeometry(46, 4.2, 23), mats.darkMat);
  frame.position.set(0, 8.6, 0);
  frame.castShadow = true;

  const skidplate = new THREE.Mesh(new THREE.BoxGeometry(12, 2.2, 20), mats.chromeMat);
  skidplate.position.set(23.5, 9.6, 0);
  skidplate.rotation.z = 0.42;

  // Boxy armored body core + flared boxy armor fenders
  const armorHull = new THREE.Mesh(new THREE.BoxGeometry(36, 10.5, 22), mats.paintMat);
  armorHull.position.set(-1.5, 14.8, 0);
  armorHull.castShadow = true;
  const armorStripe = new THREE.Mesh(new THREE.BoxGeometry(36.4, 2.4, 5.5), mats.accentMat);
  armorStripe.position.set(-1.5, 19.8, 0);

  // Heavy Chrome Pursuit Ram Bullbar up front
  const bullBarBeam = new THREE.Mesh(new THREE.BoxGeometry(4.4, 5.5, 34), mats.chromeMat);
  bullBarBeam.position.set(27.2, 13.8, 0);
  bullBarBeam.castShadow = true;
  const bullLower = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.5, 28), mats.carbonMat);
  bullLower.position.set(26.5, 10.2, 0);
  for (const side of [-1, 1]) {
    const upright = new THREE.Mesh(new THREE.BoxGeometry(3.6, 10.0, 2.6), mats.chromeMat);
    upright.position.set(26.4, 15.6, side * 9.0);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(16, 2.8, 5.5), mats.darkMat);
    guard.position.set(-0.5, 15.2, side * 12.8);
    bodyTilt.add(upright, guard);
  }

  // Tubular Roll-Cage + Rear Bed Slant Bars + Vertical Chrome Exhaust Stacks + Strobe Lightbar
  const roofPlate = new THREE.Mesh(new THREE.BoxGeometry(16, 2.0, 19), mats.carbonMat);
  roofPlate.position.set(-1.5, 26.2, 0);
  for (const side of [-1, 1]) {
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 11.5, 2.2), mats.darkMat);
    aPillar.position.set(7.5, 21.5, side * 8.6);
    aPillar.rotation.z = 0.25;
    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(2.4, 11.0, 2.4), mats.darkMat);
    bPillar.position.set(-8.5, 21.5, side * 8.6);
    const slantBar = new THREE.Mesh(new THREE.BoxGeometry(18, 2.2, 2.2), mats.paintMat);
    slantBar.position.set(-16.5, 22.0, side * 8.2);
    slantBar.rotation.z = 0.45;
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.2, 12, 8), mats.chromeMat);
    stack.position.set(-11.5, 23.0, side * 11.4);
    const rearPipe = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.6, 7.5, 10), mats.chromeMat);
    rearPipe.rotation.z = Math.PI / 2;
    rearPipe.position.set(-24.2, 11.2, side * 7.0);
    bodyTilt.add(aPillar, bPillar, slantBar, stack, rearPipe);
  }

  // Pursuit Roof Strobe Bar
  const strobeBase = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.0, 17), mats.darkMat);
  strobeBase.position.set(-0.5, 27.6, 0);
  const strobeLeft = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.6, 7.2), strobeRedMat);
  strobeLeft.position.set(-0.5, 28.0, -4.4);
  const strobeRight = new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.6, 7.2), strobeAmberMat);
  strobeRight.position.set(-0.5, 28.0, 4.4);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(4.5, 4.2, 28), mats.darkMat);
  rearBumper.position.set(-22.5, 10.5, 0);
  const brakeBar = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.8, 20), mats.brakeLightMat);
  brakeBar.position.set(-24.5, 15.2, 0);

  bodyTilt.add(
    frame,
    skidplate,
    armorHull,
    armorStripe,
    bullBarBeam,
    bullLower,
    roofPlate,
    strobeBase,
    strobeLeft,
    strobeRight,
    rearBumper,
    brakeBar
  );

  const scarf = addOpenDriver(bodyTilt, mats, { seatY: 18.2, helmetY: 22.8, withScarf: false });

  return {
    scarf,
    strobeMats: [strobeRedMat, strobeAmberMat],
    flameCoords: [
      { x: -28.8, y: 11.2, z: 7.0 },
      { x: -28.8, y: 11.2, z: -7.0 },
    ],
    sparkCoords: [
      { x: -19, y: 5.2, z: 18.5 },
      { x: -19, y: 5.2, z: -18.5 },
    ],
    wheelDefs: [
      { x: 15.5, y: 9.2, z: 17.5, front: true, r: 9.2, w: 8.0 },
      { x: 15.5, y: 9.2, z: -17.5, front: true, r: 9.2, w: 8.0 },
      { x: -15.5, y: 10.2, z: 18.5, front: false, r: 10.2, w: 8.8 },
      { x: -15.5, y: 10.2, z: -18.5, front: false, r: 10.2, w: 8.8 },
    ],
  };
}

export function createKartMesh(kartData, options = {}) {
  const { showTag = true } = options;
  const spec = String(kartData.spec || 'interceptor').toLowerCase();
  const root = new THREE.Group();
  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);

  const sharedMatsObj = getSharedKartMaterials();
  const sharedGeosObj = getSharedKartGeometries();

  const baseColor = new THREE.Color(kartData.color || '#f97316');
  const paintMat = new THREE.MeshStandardMaterial({
    color: baseColor,
    roughness: 0.22,
    metalness: 0.3,
  });
  const brakeLightMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.7,
    roughness: 0.2,
  });
  const rimMat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.28, metalness: 0.55 });

  // Ground contact shadow disc
  const shadowDisc = new THREE.Mesh(sharedGeosObj.shadowDiscGeo, sharedMatsObj.shadowDiscMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.45;
  root.add(shadowDisc);

  const mats = {
    baseColor,
    paintMat,
    carbonMat: sharedMatsObj.carbonMat,
    darkMat: sharedMatsObj.darkMat,
    chromeMat: sharedMatsObj.chromeMat,
    accentMat: sharedMatsObj.accentMat,
    brakeLightMat,
  };
  let chassis;
  if (spec === 'apex') {
    chassis = buildApexBody(bodyTilt, mats);
  } else if (spec === 'enforcer') {
    chassis = buildEnforcerBody(bodyTilt, mats);
  } else {
    chassis = buildInterceptorBody(bodyTilt, mats);
  }

  // Merge all static hull meshes per material into 1 draw call each (~14 -> ~5 draw calls total)
  bakeStaticBodyGroups(bodyTilt, [chassis.scarf], paintMat);

  // Articulated Wheels + Cryo-Freeze Ice Cubes using shared geometries & rubber mat
  const frontPivots = [];
  const wheelSpinners = [];
  const roundWheels = [];
  const iceWheels = [];

  for (const wd of chassis.wheelDefs) {
    const { tireGeo, rimGeo } = getSharedWheelPair(wd.r, wd.w);

    const pivot = new THREE.Group();
    pivot.position.set(wd.x, wd.y, wd.z);
    bodyTilt.add(pivot);
    if (wd.front) frontPivots.push(pivot);

    const spinner = new THREE.Group();
    pivot.add(spinner);
    wheelSpinners.push(spinner);

    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, sharedMatsObj.tireMat);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    wheelGroup.add(tire, rim);
    spinner.add(wheelGroup);
    roundWheels.push(wheelGroup);

    const iceCube = new THREE.Mesh(sharedGeosObj.iceWheelGeo, sharedMatsObj.iceWheelMat);
    iceCube.visible = false;
    spinner.add(iceCube);
    iceWheels.push(iceCube);
  }

  // Dual Exhaust Flames
  const makeFlame = (coord) => {
    const g = new THREE.Group();
    g.position.set(coord.x, coord.y, coord.z);
    const outer = new THREE.Mesh(sharedGeosObj.flameOuterGeo, sharedMatsObj.flameOuterMat);
    outer.position.x = -8;
    const inner = new THREE.Mesh(sharedGeosObj.flameInnerGeo, sharedMatsObj.flameInnerMat);
    inner.position.x = -5;
    g.add(outer, inner);
    g.visible = false;
    bodyTilt.add(g);
    return g;
  };
  const flameL = makeFlame(chassis.flameCoords[0]);
  const flameR = makeFlame(chassis.flameCoords[1]);

  // Drift spark cones
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const sparkL = new THREE.Mesh(sharedGeosObj.sparkGeo, sparkMat);
  sparkL.position.set(chassis.sparkCoords[0].x, chassis.sparkCoords[0].y, chassis.sparkCoords[0].z);
  sparkL.visible = false;
  const sparkR = new THREE.Mesh(sharedGeosObj.sparkGeo, sparkMat);
  sparkR.position.set(chassis.sparkCoords[1].x, chassis.sparkCoords[1].y, chassis.sparkCoords[1].z);
  sparkR.visible = false;
  bodyTilt.add(sparkL, sparkR);

  // Yeti Snowplow Blade
  const plowGroup = new THREE.Group();
  const plowBlade = new THREE.Mesh(sharedGeosObj.plowGeo, sharedMatsObj.plowMat);
  plowBlade.rotation.z = -Math.PI / 2;
  plowBlade.rotation.x = Math.PI / 4;
  plowGroup.add(plowBlade);
  plowGroup.position.set(36, 12, 0);
  plowGroup.visible = false;
  bodyTilt.add(plowGroup);

  // Respawn Shield Dome
  const shield = new THREE.Mesh(sharedGeosObj.shieldGeo, sharedMatsObj.shieldMat);
  shield.position.y = 16;
  shield.visible = false;
  root.add(shield);

  const hud = showTag ? createKartHudSprite(kartData.name, kartData.color) : null;
  if (hud) root.add(hud.sprite);

  return {
    spec,
    group: root,
    bodyTilt,
    shadowDisc,
    scarf: chassis.scarf,
    strobeMats: chassis.strobeMats || [],
    paintMat,
    rimMat,
    brakeLightMat,
    frontPivots,
    wheelSpinners,
    roundWheels,
    iceWheels,
    flameL,
    flameR,
    sparkL,
    sparkR,
    sparkMat,
    plow: plowGroup,
    shield,
    hud,
    wheelSpinAngle: 0,
  };
}

export function setKartLiveryColor(entry, hex) {
  if (!entry || !hex) return;
  entry.paintMat.color.set(hex);
  entry.rimMat.color.set(hex);
  if (entry.scarf) {
    entry.scarf.material.color.set(hex);
  }
}

export function setKartBrakeLight(entry, braking) {
  if (!entry?.brakeLightMat) return;
  entry.brakeLightMat.emissiveIntensity = braking ? 3.2 : 0.65;
}
