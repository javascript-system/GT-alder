import * as THREE from 'three';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { DesertWorld } from './desert_world.js';
import { createDesertBoss } from './desert_boss.js';

/* ================= CONFIG ================= */
const LANES = [-3.4, 0, 3.4];                                   // estrada: 3 faixas
const LANES9 = Array.from({ length: 9 }, (_, i) => (i - 4) * 3); // céu: 9 filas (o avião ocupa 3)
const ALT = 24;                                                  // altitude de voo
const LEVELS = {
  1: { finish: 3000, cruise: 24, min: 8,  max: 40, obsGap: [30, 60], missile: [14, 26], enemy: null },
  2: { finish: 3000, cruise: 28, min: 10, max: 44, obsGap: [24, 48], missile: [11, 20], enemy: [2.4, 4.2], enemySpeed: [9, 15] },
  3: { finish: 3000, cruise: 30, min: 14, max: 46, obsGap: [26, 52], missile: [9999, 9999], enemy: null, boat: true },   // barco + jacaré
  4: { finish: 3000, cruise: 38, min: 24, max: 54, obsGap: [48, 75], missile: [24, 36], warnT: 2.4, enemy: null, plane: true, night: true },
  // fase 5 (chefão): começa igual ao fim da fase 4 (avião pousando) e segue para a cena do avião inimigo e a luta (BOSS_LV)
  5: { finish: 3000, cruise: 38, min: 24, max: 54, obsGap: [48, 75], missile: [9999, 9999], warnT: 2.4, enemy: null, plane: true, night: true, bossIntro: true },
};
// a luta em si: só estrada, noite vermelha, um pouco mais rápida
const BOSS_LV = { finish: 1e9, cruise: 46, min: 30, max: 64, obsGap: [40, 60], missile: [9999, 9999], enemy: null, night: true, red: true, bossFight: true };
let level = 1, LV = LEVELS[1];
let FINISH = 3000, STOP_Z = -3016, CRUISE = 24, MIN_SPEED = 8, MAX_SPEED = 40, LAND = 95;

// size = tamanho alvo (maior dimensão, ou altura se byY). rot = giro em Y caso o modelo venha virado.
const MODELS = {
  car:      { dir: 'fiat-uno', size: 4.2, rot: -Math.PI / 2 },
  plane:    { dir: 'plane',    size: 9,   rot: Math.PI },            // 9 = envergadura aproximada de 3 filas
  chicken:  { dir: 'chicken',  size: 2.0, rot: 0 },
  capybara: { dir: 'capybara', file: 'Capybara', noTex: true, size: 2.8, rot: 0 },
  tree:     { dir: 'tree',     size: 7,   rot: 0, byY: true },
  rock:     { dir: 'rock',     size: 2.6, rot: 0 },
  house:    { dir: 'house',    file: 'model_house', noTex: true, size: 18, rot: 0 },
  // align: o código gira o modelo sozinho para o comprimento ficar no eixo Z e a ponta certa apontar para a frente
  // ('narrow' = proa mais estreita na frente; 'wide' = cabeça mais larga na frente). Se ficar de costas, use flip: true.
  boat:      { dir: 'boat',      size: 6.5, rot: 0, align: 'narrow', flip: true, noTex: true },   // noTex: cor única (branco); flip: vira 180°
  crocodile: { dir: 'crocodile', size: 8,   rot: 0, align: 'wide' },
  crate:     { dir: 'crate',     size: 2.4, rot: 0 },
};
// Alunos: sem .png vira quadrado colorido (henrique azul, leonardo vermelho). .mp3 é opcional.
const students = { henrique: { color: 0x2a5bff }, leonardo: { color: 0xe0212b } };

const FALLBACK_COLOR = { capybara: 0x8b5a2b, house: 0xb5533c, chicken: 0xf2f2f2, tree: 0x2f7a32, rock: 0x808080, car: 0xd8d8d8, plane: 0xc9ccd4, boat: 0xf2f2f2, crocodile: 0x3d7a3a, crate: 0x9c6b30 };
Object.assign(MODELS, DesertWorld.models);               // modelos do mundo secreto (cactus...)
Object.assign(FALLBACK_COLOR, DesertWorld.fallbackColor);
function fixMaterials() {
  for (const [key, t] of Object.entries(templates)) {
    t.traverse((m) => {
      if (!m.isMesh) return;
      [].concat(m.material).forEach((mt) => {
        const broken = mt.map && !(mt.map.image && mt.map.image.width);
        const black = mt.color && mt.color.getHex() < 0x0a0a0a && !mt.map;
        mt.transparent = false; mt.opacity = 1;
        if (broken || black || MODELS[key].noTex) {
          mt.map = null;
          mt.color.setHex(FALLBACK_COLOR[key] ?? 0x999999);
          mt.needsUpdate = true;
        }
      });
    });
  }
}

/* ================= CENA ================= */
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.localClippingEnabled = true;   // usado para mostrar só a cabeça do jacaré
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const FOG = 0xbfdcff;
scene.fog = new THREE.Fog(FOG, 60, 160);
const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 400);
const hemi = new THREE.HemisphereLight(0xffffff, 0x557744, 1.2);
const sun = new THREE.DirectionalLight(0xffffff, 1.8);
sun.position.set(20, 40, 10);
scene.add(hemi, sun);

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

/* ================= ASSETS ================= */
const templates = {};
const texLoader = new THREE.TextureLoader();
let skyTex = null, grassTex = null, ground, road, music, loadPromise, stars, streaks, headlight;
let roadTex = null, water = null, deepPlane = null, snow = null, snowBase = null, slabs = [];
let waterY = 0, waveBase = 1, waveAmp = 1, waveT = 0, uw = false;   // água, ondas e modo 'debaixo d'água'

function loadTex(url) {
  return new Promise((res) => texLoader.load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; res(t); }, undefined, () => res(null)));
}

function fit(obj, size, byY) {
  const b = new THREE.Box3().setFromObject(obj);
  const s = b.getSize(new THREE.Vector3());
  const c = b.getCenter(new THREE.Vector3());
  const k = size / (byY ? s.y : Math.max(s.x, s.z));
  obj.position.set(-c.x, -b.min.y, -c.z);
  const wrap = new THREE.Group();
  wrap.add(obj);
  wrap.scale.setScalar(k);
  return wrap;
}

function alignObj(obj, cfg) {
  obj.updateMatrixWorld(true);
  let b = new THREE.Box3().setFromObject(obj);
  const s0 = b.getSize(new THREE.Vector3());
  if (s0.x > s0.z) { obj.rotation.y += Math.PI / 2; obj.updateMatrixWorld(true); b = new THREE.Box3().setFromObject(obj); }
  const span = b.max.z - b.min.z, v = new THREE.Vector3();
  const neg = [Infinity, -Infinity], pos = [Infinity, -Infinity];
  obj.traverse((m) => {
    if (!m.isMesh || !m.geometry.attributes.position) return;
    const a = m.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) {
      v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld);
      const r = v.z < b.min.z + span * 0.2 ? neg : v.z > b.max.z - span * 0.2 ? pos : null;
      if (r) { r[0] = Math.min(r[0], v.x); r[1] = Math.max(r[1], v.x); }
    }
  });
  const wNeg = neg[1] - neg[0], wPos = pos[1] - pos[0];
  let flip = cfg.align === 'narrow' ? wNeg > wPos : wNeg < wPos;
  if (cfg.flip) flip = !flip;
  if (flip) obj.rotation.y += Math.PI;
  console.log(`[GTAlder] ${cfg.dir}: alinhado (virou 180°: ${flip ? 'sim' : 'não'}). Se estiver de costas, ponha flip: true em MODELS.`);
}

const HIT = {}; // hitbox real de cada modelo
const jetOn = () => !!(curWorld && LV.jet && jetModel);    // deserto fase 4: jato (ocupa só 1 das 9 filas)
const planeHW = () => (jetOn() ? 2.0 : 4.0);                // meia largura de colisão no ar

function loadModel(key) {
  const cfg = MODELS[key];
  const path = `objects/${cfg.dir}/`;
  const file = cfg.file || cfg.dir;
  return new Promise((resolve) => {
    const done = (obj) => {
      const outer = new THREE.Group();
      outer.add(fit(obj, cfg.size, cfg.byY));
      outer.rotation.y = cfg.rot;
      templates[key] = outer;
      const sz = new THREE.Box3().setFromObject(outer).getSize(new THREE.Vector3());
      HIT[key] = { hw: Math.max(0.4, Math.min(1.4, sz.x / 2)), hd: Math.max(0.4, Math.min(1.2, sz.z / 2)), hh: sz.y };
      console.log(`[GTAlder] ${key}: ${sz.x.toFixed(2)} x ${sz.y.toFixed(2)} x ${sz.z.toFixed(2)} (largura x altura x comprimento)`);
      resolve();
    };
    const fallback = (err) => {
      console.warn(`Modelo "${key}" não carregou, usando caixa.`, err);
      done(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 2), new THREE.MeshLambertMaterial({ color: 0xff00ff })));
    };
    const onMtl = (mats) => {
      mats.preload();
      new OBJLoader().setMaterials(mats).setPath(path).load(`${file}.obj`, (obj) => {
        obj.traverse((m) => {
          if (!m.isMesh) return;
          [].concat(m.material).forEach((mt) => { mt.side = THREE.DoubleSide; mt.transparent = false; mt.opacity = 1; mt.alphaMap = null; });
        });
        if (cfg.align) alignObj(obj, cfg);
        done(obj);
      }, undefined, fallback);
    };
    if (cfg.noTex) {
      fetch(path + file + '.mtl')
        .then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); })
        .then((t) => onMtl(new MTLLoader().setPath(path).parse(t.split('\n').filter((l) => !/^\s*(map_|bump|disp|decal|refl)/i.test(l)).join('\n'), path)))
        .catch(fallback);
    } else {
      new MTLLoader().setPath(path).load(`${file}.mtl`, onMtl, undefined, fallback);
    }
  });
}

function loadAssets(onProgress = () => {}) {
  if (loadPromise) return loadPromise;
  const keys = Object.keys(MODELS), names = Object.keys(students);
  let n = 0;
  const total = keys.length + names.length + 2;
  const tick = (p) => p.then(() => onProgress(++n / total));
  loadPromise = Promise.all([
    tick(loadTex('texture/sky.jpeg').then((t) => { skyTex = t; scene.background = t || new THREE.Color(FOG); })),
    tick(loadTex('texture/grass.jpeg').then(buildWorld)),
    ...keys.map((k) => tick(loadModel(k))),
    ...names.map((nm) => tick(loadTex(`students/${nm}/${nm}.png`).then((t) => { students[nm].tex = t; }))),
  ]).then(() => {
    names.forEach((nm) => {                       // .mp3 opcional: só vale se carregar
      const a = new Audio(`students/${nm}/${nm}.mp3`);
      a.preload = 'auto'; a.volume = 0.85;
      a.addEventListener('canplaythrough', () => { students[nm].audio = a; }, { once: true });
    });
    carObj = new THREE.Group();
    carModel = templates.car.clone(true);
    planeModel = templates.plane.clone(true);
    planeModel.visible = false;
    jetModel = templates.jet ? templates.jet.clone(true) : null;   // deserto fase 4: jato no lugar do avião (objects/jet/jet.obj)
    if (jetModel) jetModel.visible = false;
    boatModel = templates.boat.clone(true);
    boatModel.visible = false;
    headlight = new THREE.PointLight(0xbfd4ff, 300, 70);
    headlight.position.set(0, 3, -8);
    geckoModel = templates.lizard.clone(true); geckoModel.visible = false;
    lzModel = templates.lizard.clone(true); lzModel.visible = false; greenify(lzModel);   // power-up do deserto: lagartixa VERDE
    carObj.add(carModel, planeModel, ...(jetModel ? [jetModel] : []), boatModel, geckoModel, lzModel, gun = buildGun(), headlight);
    scene.add(carObj);

    crocL = Math.max(1, new THREE.Box3().setFromObject(templates.crocodile).getSize(new THREE.Vector3()).z);
    crocModel = templates.crocodile.clone(true);
    crocModel.traverse((m) => { if (m.isMesh) [].concat(m.material).forEach((mt) => { mt.clippingPlanes = [crocClip]; }); });
    crocModel.visible = false;
    scene.add(crocModel);

    const sp = new Float32Array(900);
    for (let i = 0; i < 300; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * 1.3 + 0.1, r = 300;
      sp.set([Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false }));
    stars.visible = false; stars.frustumCulled = false;
    scene.add(stars);

    streaks = new THREE.Group();                  // riscos de velocidade quando voando
    const smat = new THREE.MeshBasicMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.55 });
    for (let i = 0; i < 70; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 3), smat);
      m.position.set(rnd(-35, 35), ALT + rnd(-16, 16), -rnd(0, 200));
      streaks.add(m);
    }
    streaks.visible = false;
    scene.add(streaks);

    music = new Audio('music.mp3?v=2');
    music.loop = true;
    music.volume = 0.55;
    bossMusic = new Audio('boss.mp3');               // música do chefão (fase 5)
    bossMusic.loop = true;
    bossMusic.volume = 0.6;
  });
  return loadPromise;
}

const sandU = { uSand: { value: new THREE.Color(0xe3c06a) }, uAmt: { value: 0 } };   // filtro de areia sobre a grama (deserto)
function buildWorld(gt) {
  grassTex = gt;
  const T = 10, SIZE = 800;
  if (gt) { gt.wrapS = gt.wrapT = THREE.RepeatWrapping; gt.repeat.set(SIZE / T, SIZE / T); gt.anisotropy = 8; }
  ground = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE), new THREE.MeshLambertMaterial(gt ? { map: gt } : { color: 0x3f8f3a }));
  ground.rotation.x = -Math.PI / 2;
  ground.material.onBeforeCompile = (sh) => {
    patchRift(sh);
    sh.uniforms.uSand = sandU.uSand; sh.uniforms.uAmt = sandU.uAmt;
    sh.fragmentShader = 'uniform vec3 uSand;\nuniform float uAmt;\n' + sh.fragmentShader.replace('#include <map_fragment>',
      '#include <map_fragment>\n  float lm = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));\n  diffuseColor.rgb = mix(diffuseColor.rgb, uSand * (0.55 + lm * 1.0), uAmt);');
  };
  scene.add(ground);

  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#3a3a3e'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#e8c21a'; g.fillRect(4, 0, 6, 256); g.fillRect(246, 0, 6, 256);
  g.fillStyle = '#f2f2f2';
  [256 / 3, 512 / 3].forEach((x) => g.fillRect(x - 3, 20, 6, 110));
  const rt = new THREE.CanvasTexture(cv);
  rt.colorSpace = THREE.SRGBColorSpace;
  rt.wrapS = rt.wrapT = THREE.RepeatWrapping;
  rt.repeat.set(1, SIZE / T);
  rt.anisotropy = 8;
  road = new THREE.Mesh(new THREE.PlaneGeometry(LANES[2] * 2 + 3.4, SIZE), new THREE.MeshLambertMaterial({ map: rt }));
  road.material.onBeforeCompile = (sh) => patchRift(sh, true);
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.02;
  scene.add(road);
  roadTex = rt;
  buildWater();
}

/* ---------- ÁGUA (fases 3 e 4) ---------- */
// cada onda: [dir x, dir z, comprimento, amplitude]. A mesma função roda na GPU (malha) e na CPU (barco/caixas).
const WV = [[1, 0.25, 52, 0.7], [0.45, 1, 31, 0.42], [-0.7, 0.7, 17, 0.2], [0.25, -1, 9.5, 0.1]].map(([dx, dz, l, a]) => {
  const n = Math.hypot(dx, dz), k = (2 * Math.PI) / l;
  return { dx: dx / n, dz: dz / n, k, a, w: Math.sqrt(9.81 * k) * 0.85 };
});
function waveH(x, z) {
  let h = 0;
  for (const w of WV) h += w.a * Math.sin(w.k * (w.dx * x + w.dz * z) + w.w * waveT);
  return h * waveAmp;
}

const WATER_VS = `
uniform float uTime, uAmp;
uniform vec4 uW[4];
varying vec3 vWorld; varying vec3 vN; varying float vH;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float h = 0.0; vec2 g = vec2(0.0);
  for (int i = 0; i < 4; i++) {
    float ph = dot(wp.xz, uW[i].xy) + uW[i].w * uTime;
    h += uW[i].z * sin(ph);
    g += uW[i].z * uW[i].xy * cos(ph);
  }
  h *= uAmp; g *= uAmp;
  wp.y += h;
  vWorld = wp.xyz; vH = h;
  vN = normalize(vec3(-g.x, 1.0, -g.y));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const WATER_FS = `
uniform vec3 uSun, uFogColor, uDeep, uShallow, uSky;
uniform float uTime, uAmp, uNight, uFogNear, uFogFar;
varying vec3 vWorld; varying vec3 vN; varying float vH;
float caustic(vec2 p, float t) {
  vec2 q = p + vec2(sin(p.y * 1.3 + t * 0.6), cos(p.x * 1.1 - t * 0.5)) * 0.8;
  float a = sin(q.x * 2.1 + sin(q.y * 1.7 + t * 0.7));
  float b = sin(q.y * 2.3 + cos(q.x * 1.9 - t * 0.6));
  return pow(1.0 - abs(a * b), 5.0);
}
void main() {
  vec3 V = normalize(cameraPosition - vWorld);
  vec3 N = normalize(vN);
  bool front = gl_FrontFacing;
  if (!front) N = -N;
  float ndv = max(dot(N, V), 0.0);
  float fres = pow(1.0 - ndv, 3.0);
  float cs = caustic(vWorld.xz * 0.22, uTime);
  float wob = 0.5 + 0.5 * sin(vWorld.x * 0.07 + uTime * 0.3) * sin(vWorld.z * 0.06 - uTime * 0.25);
  vec3 col; float alpha;
  if (front) {
    vec3 body = mix(uDeep, uShallow, 0.25 + 0.45 * wob + 0.5 * clamp(vH * 0.5, 0.0, 1.0));
    body += uShallow * cs * 0.18;
    col = mix(body, uSky, clamp(fres * 0.8 + 0.05, 0.0, 1.0));
    vec3 Hh = normalize(uSun + V);
    col += vec3(1.0, 0.95, 0.8) * pow(max(dot(N, Hh), 0.0), 140.0) * 1.4;
    float hn = vH / (1.47 * max(uAmp, 0.01));
    float foam = smoothstep(0.62, 0.95, hn) * (0.5 + 0.5 * sin(vWorld.x * 1.7 + vWorld.z * 1.3 + uTime * 2.0));
    col = mix(col, vec3(0.9, 0.97, 1.0), foam * 0.35);
    alpha = mix(0.78, 1.0, fres);
  } else {
    vec3 up = mix(vec3(0.05, 0.35, 0.6), vec3(0.55, 0.88, 1.0), pow(1.0 - ndv, 1.5) * 0.7);
    col = up + vec3(0.5, 0.9, 1.0) * cs * 0.25;
    alpha = 0.95;
  }
  col *= mix(1.0, 0.2, uNight);
  float f = smoothstep(uFogNear, uFogFar, length(cameraPosition - vWorld));
  col = mix(col, uFogColor, f);
  gl_FragColor = vec4(col, alpha);
}`;

const SPRAY_GEO = new THREE.SphereGeometry(0.2, 5, 5);
const SPRAY_MAT = new THREE.MeshBasicMaterial({ color: 0xeaf8ff });
const SNOW_N = 700;

function buildWater() {
  const g = new THREE.PlaneGeometry(400, 400, 200, 200);
  g.rotateX(-Math.PI / 2);
  const V3 = (r, gg, b) => new THREE.Vector3(r, gg, b);
  const uniforms = {
    uTime: { value: 0 }, uAmp: { value: 1 }, uNight: { value: 0 },
    uW: { value: WV.map((w) => new THREE.Vector4(w.dx * w.k, w.dz * w.k, w.a, w.w)) },
    uSun: { value: V3(0.4, 0.85, 0.25).normalize() },
    uFogColor: { value: V3(0.66, 0.85, 0.93) }, uFogNear: { value: 55 }, uFogFar: { value: 165 },
    uDeep: { value: V3(0.02, 0.2, 0.4) }, uShallow: { value: V3(0.08, 0.6, 0.78) }, uSky: { value: V3(0.62, 0.84, 0.97) },
  };
  water = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms, vertexShader: WATER_VS, fragmentShader: WATER_FS, transparent: true, side: THREE.DoubleSide }));
  water.frustumCulled = false; water.renderOrder = 2; water.visible = false;
  scene.add(water);

  deepPlane = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshBasicMaterial({ color: 0x06335c }));   // fundo: só azul
  deepPlane.rotation.x = -Math.PI / 2; deepPlane.visible = false;
  scene.add(deepPlane);

  snowBase = new Float32Array(SNOW_N * 3);
  for (let i = 0; i < SNOW_N; i++) snowBase.set([Math.random() * 100, Math.random(), Math.random() * 180], i * 3);
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SNOW_N * 3), 3));
  snow = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xd4f1ff, size: 0.32, transparent: true, opacity: 0.8, depthWrite: false }));
  snow.frustumCulled = false; snow.visible = false; snow.renderOrder = 0;
  scene.add(snow);
}

function updateSnow(cx, cz_) {
  const p = snow.geometry.attributes.position.array, t = waveT;
  for (let i = 0; i < SNOW_N; i++) {
    const bx = snowBase[i * 3], by = snowBase[i * 3 + 1], bz = snowBase[i * 3 + 2];
    p[i * 3] = cx + ((((bx + Math.sin(t * 0.25 + i) * 1.5 - cx) % 100) + 100) % 100) - 50;
    p[i * 3 + 1] = -1.5 - by * 32 + Math.sin(t * 0.4 + i * 1.7) * 0.6;
    p[i * 3 + 2] = cz_ + ((((bz + Math.cos(t * 0.2 + i) * 1.5 - cz_) % 180) + 180) % 180) - 130;
  }
  snow.geometry.attributes.position.needsUpdate = true;
}

function updateWater() {
  const u = water.material.uniforms, c = camera.position;
  u.uTime.value = waveT; u.uAmp.value = waveAmp;
  const fc = scene.fog.color.clone().convertLinearToSRGB();
  u.uFogColor.value.set(fc.r, fc.g, fc.b); u.uFogNear.value = scene.fog.near; u.uFogFar.value = scene.fog.far;
  water.position.set(Math.round(c.x / 2) * 2, waterY, Math.round(c.z / 2) * 2);
  deepPlane.position.set(c.x, waterY - 45, c.z);
  if (snow.visible) updateSnow(c.x, c.z);
}

/* paralelepípedos (pista / ilha) com profundidade grande: só o topo sai da água */
function addSlab(kind, zA, zB, w, top) {
  const len = Math.abs(zA - zB), zc = (zA + zB) / 2, isRoad = kind === 'road';
  const baseTex = isRoad ? roadTex : grassTex;
  let t = null;
  if (baseTex) { t = baseTex.clone(); t.needsUpdate = true; t.repeat.set(isRoad ? 1 : w / 10, len / 10); }
  const topMat = new THREE.MeshLambertMaterial(t ? { map: t } : { color: isRoad ? 0x3a3a3e : 0x3f8f3a });
  const side = new THREE.MeshLambertMaterial({ color: isRoad ? 0x80838b : 0x6b5a3e });
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, 30, len), [side, side, topMat, side, side, side]);
  m.position.set(0, top - 15, zc);
  m.userData.top = topMat;
  m.userData.nightTint = isRoad ? 0x666677 : 0x3c4252;
  scene.add(m); slabs.push(m);
}
function buildSlabs() {
  slabs.forEach((m) => { scene.remove(m); m.geometry.dispose(); });
  slabs = [];
  if (LV.plane) {
    const hz = STOP_Z - 284;                                  // casa: longe, depois da floresta
    addSlab('road', 50, -170, 10.2, 0.04);                    // pista de decolagem
    if (!curWorld) addSlab('land', STOP_Z - 70, hz - 200, 600, 0);   // terra firme: a água acaba na margem
    addSlab('road', STOP_Z + 260, hz - 10, 10.2, 0.04);       // pista de pouso (sobre a água) -> estrada até a casa
  } else if (LV.boat) {
    addSlab('land', STOP_Z - 8, STOP_Z - 78, 110, 1.6);       // ilha da chegada
  }
}
function setTerrain() {
  const wl = !!(LV.boat || (LV.plane && !curWorld));        // deserto fase 4: voa sobre o chão de areia (sem água)
  ground.visible = !wl; road.visible = !wl && !LV.plane;
  water.visible = deepPlane.visible = wl;
  snow.visible = !!LV.boat;
  waterY = LV.plane ? -1.5 : 0;
  waveBase = LV.plane ? 0.4 : 1;
  water.material.uniforms.uNight.value = LV.night ? 1 : 0;
  sandU.uAmt.value = curWorld && LV.sand ? 1 : 0;
  water.material.uniforms.uSun.value.copy(sun.position).normalize();
}
function setUnderwater(on) {
  uw = on;
  if (on) {
    scene.background = new THREE.Color(0x0a5aa0);
    scene.fog.color.setHex(0x0a5aa0); scene.fog.near = 2; scene.fog.far = 58;
    stars.visible = false;
    snow.renderOrder = 3; snow.material.size = 0.45;
  } else { snow.renderOrder = 0; snow.material.size = 0.32; }
}

function setNight(on) {
  const red = on && !!LV.red;                       // chefão: noite avermelhada
  const sky = red ? 0x35080d : 0x070b1c;
  scene.fog.color.setHex(on ? sky : (LV.fog ?? (LV.boat ? 0xa9d9ec : FOG)));
  scene.fog.near = on ? 40 : 60; scene.fog.far = on ? 180 : 160;
  scene.background = on ? new THREE.Color(sky) : (skyTex || new THREE.Color(FOG));
  hemi.intensity = on ? 0.6 : 1.2; hemi.color.setHex(on ? (red ? 0xff6a55 : 0x8899ff) : 0xffffff); hemi.groundColor.setHex(on ? (red ? 0x2a0808 : 0x111122) : (LV.groundCol ?? (LV.boat ? 0x2a6a8a : 0x557744)));
  sun.intensity = on ? 0.7 : 1.8; sun.color.setHex(on ? (red ? 0xff8877 : 0x99aaff) : (LV.sunCol ?? 0xffffff));
  ground.material.map = on ? null : grassTex;
  ground.material.color.setHex(on ? (red ? 0x1c0c0c : (curWorld && LV.plane ? 0x6b5830 : 0x0b1a10)) : (grassTex ? 0xffffff : 0x3f8f3a));
  ground.material.needsUpdate = true;
  road.material.color.setHex(on ? (red ? 0x8a6f6f : 0x666677) : 0xffffff);
  slabs.forEach((m) => m.userData.top.color.setHex(on ? m.userData.nightTint : 0xffffff));
  stars.visible = on; headlight.visible = on;
  stars.material.color.setHex(red ? 0xffa090 : 0xffffff);
}

/* ================= ÁUDIO ================= */
let AC, eng = null;
function ac() {
  if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
let arate = 1;                                       // velocidade dos sons (1 = normal; cai quando o tempo para)
let sfxBus = null;
function bus() {                                     // todo som sintetizado passa aqui: filtro que abafa + reverb (só aparecem com o tempo parado)
  if (sfxBus) return sfxBus;
  const a = ac();
  const input = a.createGain(), lp = a.createBiquadFilter(), dry = a.createGain(), wet = a.createGain(), conv = a.createConvolver();
  lp.type = 'lowpass'; lp.frequency.value = 18000;
  const n = Math.floor(a.sampleRate * 2.8), ir = a.createBuffer(2, n, a.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.4); }
  conv.buffer = ir; wet.gain.value = 0;
  input.connect(lp); lp.connect(dry); dry.connect(a.destination);
  input.connect(conv); conv.connect(wet); wet.connect(a.destination);
  return (sfxBus = { input, lp, dry, wet });
}
function routeMusic(m) {                             // põe a música no mesmo bus (para pegar o reverb); se falhar, ela continua tocando normal
  if (!m || m._routed) return;
  try { ac().createMediaElementSource(m).connect(bus().input); m._routed = true; } catch (e) { console.warn('[GTAlder] música sem reverb:', e); }
}
function tone(f, dur, type = 'square', vol = 0.12, to = f, delay = 0) {
  f *= arate; to *= arate; dur /= arate; delay /= arate;   // tempo parado: sons mais graves e lentos
  const a = ac(), t = a.currentTime + delay;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(bus().input);
  o.start(t); o.stop(t + dur);
}
function noiseBuf(dur) {
  const a = ac();
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}
function noise(dur, vol, freq) {
  dur /= arate; freq *= arate;
  const a = ac();
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = noiseBuf(dur); f.type = 'lowpass'; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, a.currentTime);
  g.gain.linearRampToValueAtTime(0.001, a.currentTime + dur);
  s.connect(f).connect(g).connect(bus().input);
  s.start();
}
const sfx = {
  growl: () => { tone(90, 0.6, 'sawtooth', 0.2, 55); noise(0.5, 0.25, 400); },
  crate: () => { noise(0.25, 0.5, 1600); tone(160, 0.25, 'sawtooth', 0.15, 50); },
  lane: () => noise(0.18, 0.25, 2500),
  skid: () => { noise(0.5, 0.3, 6500); tone(1750, 0.45, 'sawtooth', 0.045, 1050); tone(2350, 0.4, 'square', 0.025, 1500, 0.04); },
  shoot: () => { tone(900, 0.09, 'square', 0.07, 180); noise(0.06, 0.2, 3000); },
  pop: () => tone(520, 0.14, 'triangle', 0.14, 110),
  beep: () => tone(1300, 0.09, 'square', 0.1),
  boom: () => { noise(1.4, 0.9, 700); tone(120, 0.8, 'sawtooth', 0.3, 30); },
  whoosh: () => { noise(0.5, 0.5, 1800); tone(300, 0.4, 'sawtooth', 0.08, 900); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.2, f, i * 0.14)),
  coin: () => { tone(1200, 0.07, 'square', 0.07, 1200); tone(1800, 0.12, 'square', 0.07, 1800, 0.07); },
  power: () => [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.18, f, i * 0.08)),
  timeStop: () => { tone(1500, 1.0, 'sawtooth', 0.12, 80); noise(0.8, 0.25, 800); tone(523, 1.6, 'sine', 0.22, 520, 0.05); tone(784, 1.6, 'sine', 0.14, 780, 0.05); },
  timeEnd: () => { tone(90, 0.7, 'sawtooth', 0.12, 1500); noise(0.5, 0.2, 2500); tone(1046, 0.3, 'triangle', 0.18, 1046, 0.35); },
};
function clockTick(alt) {                            // "tic" / "tac" do relógio (não é afetado pela câmera lenta; passa pelo reverb)
  const a = ac(), t = a.currentTime, out = bus().input;
  const o = a.createOscillator(), g = a.createGain();
  o.type = 'square'; o.frequency.value = alt ? 1500 : 1100;
  g.gain.setValueAtTime(0.14, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  o.connect(g).connect(out); o.start(t); o.stop(t + 0.06);
  const b = a.createOscillator(), bg = a.createGain();   // corpo grave do "tac"
  b.type = 'sine'; b.frequency.setValueAtTime(alt ? 210 : 150, t);
  bg.gain.setValueAtTime(0.28, t); bg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
  b.connect(bg).connect(out); b.start(t); b.stop(t + 0.13);
  const s = a.createBufferSource(), hp = a.createBiquadFilter(), ng = a.createGain();
  s.buffer = noiseBuf(0.04); hp.type = 'highpass'; hp.frequency.value = 3000;
  ng.gain.setValueAtTime(0.35, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
  s.connect(hp).connect(ng).connect(out); s.start(t);
}
function playStudent(nm) { const a = students[nm].audio; if (a) { a.currentTime = 0; a.playbackRate = 1; a.preservesPitch = a.mozPreservesPitch = a.webkitPreservesPitch = true; a.volume = 0.85; a.play().catch(() => {}); } }

// Motor do carro (baixo, mas audível) e turbina do avião
function setEngine(type) {
  stopEngine();
  if (!type) return;
  const a = ac();
  const out = a.createGain();
  out.connect(bus().input);
  const nodes = [out];
  if (type === 'car') {
    out.gain.value = 0.16;
    const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.connect(out);
    const o1 = a.createOscillator(); o1.type = 'sawtooth';
    const o2 = a.createOscillator(); o2.type = 'triangle';
    o1.connect(lp); o2.connect(lp); o1.start(); o2.start();
    nodes.push(lp, o1, o2);
    eng = { nodes, update: (s) => { const f = (80 + s * 4.5) * arate; o1.frequency.value = f; o2.frequency.value = f * 2; } };
  } else {
    out.gain.value = 0.3;
    const src = a.createBufferSource(); src.buffer = noiseBuf(2); src.loop = true;
    const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.7;
    const ng = a.createGain(); ng.gain.value = 0.9;
    src.connect(bp); bp.connect(ng); ng.connect(out); src.start();
    const w = a.createOscillator(); w.type = 'sawtooth';
    const wl = a.createBiquadFilter(); wl.type = 'lowpass'; wl.frequency.value = 2200;
    const wg = a.createGain(); wg.gain.value = 0.07;
    w.connect(wl); wl.connect(wg); wg.connect(out); w.start();
    const r = a.createBufferSource(); r.buffer = noiseBuf(2); r.loop = true;
    const rl = a.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 250;
    const rg = a.createGain(); rg.gain.value = 1.2;
    r.connect(rl); rl.connect(rg); rg.connect(out); r.start();
    nodes.push(src, bp, ng, w, wl, wg, r, rl, rg);
    eng = { nodes, update: (s) => { bp.frequency.value = 900 + s * 9; w.frequency.value = 380 + s * 5; } };
  }
}
function stopEngine() {
  if (!eng) return;
  eng.nodes.forEach((n) => { try { n.stop && n.stop(); } catch (e) {} try { n.disconnect(); } catch (e) {} });
  eng = null;
}
const engineForMode = () => setEngine(mode === 'plane' ? 'turbine' : (LV.gecko || lz) ? null : 'car');   // lagartixa não tem motor

/* ================= OBJETOS AUXILIARES ================= */
function buildGun() {
  const g = new THREE.Group();
  const dark = new THREE.MeshLambertMaterial({ color: 0x2b2b30 });
  const metal = new THREE.MeshLambertMaterial({ color: 0x6b6f78 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.3, 1.1), dark);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.0, 10), metal);
  barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.04, -1.0);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.4, 0.24), dark);
  grip.position.set(0, -0.32, 0.25);
  const sight = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.1), metal);
  sight.position.set(0, 0.2, -0.3);
  const fl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshBasicMaterial({ color: 0xffdd55 }));
  fl.position.set(0, 0.04, -1.6); fl.visible = false;
  g.userData.flash = fl;
  g.add(body, barrel, grip, sight, fl);
  g.position.set(0, 1.8, -0.2);
  g.visible = false;
  return g;
}

function makeFire(len = 2.4, r = 0.45) {            // chama apontando para +Z (para trás)
  const g = new THREE.Group();
  [[r, len, 0xff5a1a], [r * 0.55, len * 0.62, 0xffe066]].forEach(([rr, l, c]) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(rr, l, 8), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9 }));
    m.rotation.x = Math.PI / 2; m.position.z = l / 2;
    g.add(m);
  });
  return g;
}

const unitPlane = new THREE.PlaneGeometry(1, 1);
function makeStudent(nm, w) {                        // altura automática pela proporção da imagem
  const st = students[nm];
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, alphaTest: 0.05 });
  let h = w;
  if (st.tex && st.tex.image) { mat.map = st.tex; h = (w * st.tex.image.height) / st.tex.image.width; } else mat.color.setHex(st.color);
  const m = new THREE.Mesh(unitPlane, mat);
  m.scale.set(w, h, 1);
  m.userData.h = h;
  return m;
}

/* ================= ESTADO ================= */
let state = 'idle'; // idle | playing | paused | dead | won
let mode = 'car';   // car | plane
let boatModel, crocModel, crocL = 8, shake = 0;
const crocClip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 1e4);
let croc = { gap: 40, stage: 1, vis: 0, clipK: 0, x: 0 }, bs = { vx: 0, pitch: 0, roll: 0, wake: 0, slow: 0, floorT: 0, floor: 0 };
let carObj, carModel, planeModel, jetModel, gun, speed, lane, cz = 0, finishing, endTimer, deadT, deadInfo, deadShown;
let obstacles = [], scenery = [], particles = [], enemies = [], bullets = [], coinsArr = [], deadSprites = [], deadFires = [];
const MAG = 5, SHOT_CD = 2, RELOAD_T = 5;
let ammo = MAG, reloading = false;
let gunCd = 0, gunFlash = 0, adT = 30, nextEnemy = 3, hintTimer;
let nextObs, nextScene, nextMissile, warn, missile, houseObj, beepT, flash;
// deserto fase 2: lagartixa que pula + fendas que rasgam a pista e o chão inteiros (LV.gecko / LV.rifts em desert_world.js)
const GK_G = 38, GK_V0 = 9.5, GK_HOLD = 0.5, GK_HOLD_G = 0.15;          // gravidade, impulso do pulo baixo, tempo máximo que segurar ESPAÇO ainda "estica" o pulo
let rifts = [], nextRift = -170, gk = { vy: 0, grounded: true, held: false, t: 0, gt: 0 }, geckoModel, fallAnim = null;
let forks = [], nextFork = -260, fkCur = null, fkOff = 0, camFk = 0;   // deserto fase 3: bifurcações com miragem (LV.mirage em desert_world.js)
// power-up do deserto: lagartixa verde (mesmo pulo da fase 2, mas SEM segurar ESPAÇO para pular mais alto)
const LZ_TIME = 10, LZ_GREEN = 0x3fae45;
let lz = null, lzModel = null;
function greenify(obj) {
  obj.traverse((m) => {
    if (!m.isMesh) return;
    const mats = [].concat(m.material).map((mt) => { const n = mt.clone(); n.map = null; n.color.setHex(LZ_GREEN); n.needsUpdate = true; return n; });
    m.material = mats.length === 1 ? mats[0] : mats;
  });
  return obj;
}
let revived = false, invuln = 0, pu = null, puItem = null, nextPU = 30, coins = 0, coinT = 0, safe9 = 4, camSnap = true, camOff = 9.5;
const keys = {};
let intro = null, outro = null, parkedUno = null;   // fase 3: decolagem inicial / cena final (pouso -> Fiat Uno -> casa)
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const hud = { hint: document.getElementById('hint'), speed: document.getElementById('speed'), bar: document.getElementById('bar'), dist: document.getElementById('dist'), warn: document.getElementById('warn'), ammo: document.getElementById('ammo') };
function say(t, ms = 4000) {
  clearTimeout(hintTimer);
  hud.hint.textContent = t; hud.hint.classList.remove('hidden');
  hintTimer = setTimeout(() => hud.hint.classList.add('hidden'), ms);
}

function clearWorld() {
  [...obstacles, ...scenery, ...enemies, ...bullets, ...coinsArr, ...particles].forEach((o) => scene.remove(o.mesh));
  rifts.forEach(dropRift); rifts = []; syncRifts(); fallAnim = null;
  forks.forEach(dropFork); forks = []; fkCur = null; fkOff = 0; syncPits();
  [...deadSprites].forEach((m) => scene.remove(m));
  deadFires.forEach((f) => scene.remove(f));
  if (missile) scene.remove(missile.mesh);
  if (puItem) scene.remove(puItem.mesh);
  if (houseObj) scene.remove(houseObj);
  if (parkedUno) { scene.remove(parkedUno); parkedUno = null; }
  if (flash) scene.remove(flash);
  obstacles = []; scenery = []; particles = []; enemies = []; bullets = []; coinsArr = []; deadSprites = []; deadFires = [];
  missile = null; warn = null; flash = null; puItem = null; deadShown = false;
  if (crocModel) crocModel.visible = false;
  waterCrocs.forEach((c) => scene.remove(c.mesh)); waterCrocs = [];
}

function setModel() {
  carModel.visible = mode === 'car' && !LV.gecko && !lz;
  if (lzModel) lzModel.visible = mode === 'car' && !!lz;
  if (geckoModel) geckoModel.visible = mode === 'car' && !!LV.gecko;
  planeModel.visible = mode === 'plane' && !jetOn();
  if (jetModel) jetModel.visible = mode === 'plane' && jetOn();
  boatModel.visible = mode === 'boat';
}

function start(lv = 1, opts = {}) {
  curWorld = opts.world || (opts.retry ? curWorld : null);   // mundo secreto (desert_world.js) ou null = jogo normal
  if (!(lv === 5 && opts.retry)) bossReached = false;
  level = lv; LV = (curWorld ? curWorld.levels : LEVELS)[lv];
  FINISH = LV.finish; STOP_Z = -(FINISH + 16); LAND = LV.land || (LV.plane ? 140 : 95);
  CRUISE = LV.cruise; MIN_SPEED = LV.min; MAX_SPEED = LV.max;
  Object.keys(keys).forEach((k) => (keys[k] = false));
  fixMaterials();
  clearAll();
  state = 'playing'; pu = null; lz = null; coins = 0; invuln = 0; revived = false;
  speed = CRUISE; cz = 0; finishing = false; endTimer = 0; beepT = 0; deadT = 0;
  if (LV.bossIntro) cz = STOP_Z + LAND + 25;       // fase 5: já começa chegando para o pouso
  nextObs = -120; nextRift = -170; nextFork = -260; camFk = 0; gk = { vy: 0, grounded: true, held: false, t: 0, gt: 0 }; nextScene = 40; nextMissile = rnd(LV.missile[0] - 4, LV.missile[1] - 6);
  adT = rnd(12, 25); nextEnemy = 3; gunCd = 0; gunFlash = 0; ammo = MAG; reloading = false; nextPU = rnd(18, 35); safe9 = 4; coinT = 0;
  mode = LV.plane ? 'plane' : LV.boat ? 'boat' : 'car';
  lane = LV.plane ? 4 : 1;
  croc = { gap: 40, stage: 1, vis: 0, clipK: 0, x: 0 }; bs = { vx: 0, pitch: 0, roll: 0, wake: 0, slow: 0, floorT: 0, floor: 0 }; shake = 0;
  crocClip.constant = 1e4;
  buildSlabs(); setTerrain(); setUnderwater(false);
  setNight(!!LV.night);
  if (LV.plane && !curWorld) { buildWaterCrocs(); buildForest(STOP_Z - 70, STOP_Z - 400, STOP_Z - 284); }
  carObj.visible = true;
  carObj.position.set(0, LV.bossIntro ? ALT : 0, cz);
  carObj.rotation.set(0, 0, 0);
  setModel();
  secret = (lv === 1 && !curWorld && Math.random() < SECRET_CHANCE) ? makeSecret() : null;
  houseObj = templates.house.clone(true);
  houseObj.position.set(0, LV.boat ? 1.6 : 0, LV.boat ? STOP_Z - 43 : (LV.plane ? STOP_Z - 284 : -(FINISH + 36)));
  houseObj.visible = !(curWorld && LV.plane);       // deserto fase 4: sem casa (a vitória vem ao pousar)
  scene.add(houseObj);
  intro = null; outro = null;
  if (LV.plane) {                                   // começa no chão: decolagem
    if (!LV.bossIntro) { intro = { t: 0 }; speed = 18; }
    if (!curWorld) {
      const ph = new THREE.Box3().setFromObject(templates.plane).getSize(new THREE.Vector3()).z / 2;
      parkedUno = templates.car.clone(true);          // Fiat Uno esperando no fim da pista
      parkedUno.position.set(0, 0, STOP_Z - ph - 5.6);
      scene.add(parkedUno);
    }
  }
  if ((!LV.night || LV.scenery) && !LV.boat) while (nextScene > -180) spawnScenery();
  hud.warn.classList.add('hidden');
  hud.hint.classList.add('hidden');
  hud.ammo.classList.add('hidden');
  if (curWorld && LV.intro) say(LV.intro, LV.introMs || 4500);
  if (!curWorld && lv === 2) say('FASE 2: ESPAÇO para atirar nos alunos!', 6000);
  if (!curWorld && lv === 3) say('FASE 3: A/D ou setas desviam das caixas, W acelera. Não deixe o jacaré te alcançar!', 7000);
  if (!curWorld && lv === 4) say('FASE 4: decolando! De noite, você é o avião. Ocupa 3 filas, desvie!', 6000);
  if (!curWorld && lv === 5 && !(opts.retry && bossReached)) say('FASE 5: CHEFÃO! Pouse e chegue em casa...', 5000);
  camSnap = true;
  engineForMode();
  setMusic(curWorld && curWorld.music ? worldMusic(curWorld) : music);   // mundo secreto pode ter música própria (desert_world.js: music)
  hud.bar.style.background = '';
  if (lv === 5 && opts.retry && bossReached) {      // morreu no chefão: volta direto para a luta (sem repetir a cena)
    boss = newBoss();
    boss.stu = buildBossStudents();
    boss.stu.forEach((s) => scene.add(s.m));
    enterFight();
  }
  if (curWorld && LV.boss) DB.begin(false);         // fase 5 do deserto: direto na caverna
}

/* ================= SPAWN ================= */
function spawnScenery() {
  for (let i = 0, n = LV.bossFight ? 3 : 2; i < n; i++) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const x = side * (7.5 + Math.pow(Math.random(), 1.6) * 55);
    const z = nextScene - rnd(0, 3);
    if (Math.abs(z + FINISH + 36) < 25 && Math.abs(x) < 20) continue;
    if (riftNear(z, 5)) continue;                       // nada flutuando sobre a fenda
    if (forkNear(z, 8) && Math.abs(x) < 28) continue;   // nem sobre as vias da bifurcação
    if (secret && x < 0 && z < secret.zS + 30 && z > secret.zE - PT.R - 30) continue;   // deixa a esquerda livre para a saída secreta
    const kind = curWorld ? weighted(curWorld.scenery) : (Math.random() < 0.7 ? 'tree' : 'rock');
    const m = templates[kind].clone(true);
    m.position.set(x, 0, z);
    m.rotation.y += rnd(0, 6.28);
    m.scale.multiplyScalar(rnd(0.8, 1.45));
    scene.add(m);
    scenery.push({ mesh: m, z, tree: kind === 'tree' });
  }
  nextScene -= rnd(2.5, 5);
}

function addObstacle(kind, l, z, arr, fire, behavior = 'still', vz = 0) {
  const root = new THREE.Group();
  root.add(templates[kind].clone(true));
  let f = null;
  if (fire) { f = makeFire(); f.position.set(0, 0.9, HIT[kind].hd + 0.2); root.add(f); }   // propulsor atrás
  const y = fire ? ALT : 0;
  root.position.set(arr[l], y, z);
  scene.add(root);
  const o = { mesh: root, kind, behavior, vz, z, x: arr[l], y, lane: l, switched: false, tx: arr[l], arr, fire: f, safe: safe9 };
  obstacles.push(o);
  return o;
}

function spawnObstacle() {                         // estrada (fases 1 e 2)
  const r = Math.random();
  const kind = curWorld ? weighted(curWorld.obstacles) : (r < 0.38 ? 'chicken' : r < 0.76 ? 'capybara' : 'tree');
  const l = Math.floor(Math.random() * 3), z = cz - 175;
  if (riftNear(z, 14) || forkNear(z, 14)) return;
  let behavior = 'still', vz = 0;
  if (kind !== 'tree' && !(curWorld && curWorld.staticObstacles.includes(kind))) {
    const b = Math.random();
    if (b < 0.35) { behavior = 'run'; vz = -rnd(6, 14); } else if (b < 0.65) behavior = 'switch';
  }
  if (riftNear(z - 55, 70) || forkNear(z - 55, 70)) { behavior = behavior === 'switch' ? 'switch' : 'still'; vz = 0; }   // não corre para dentro da fenda
  addObstacle(kind, l, z, LANES, false, behavior, vz);
  if (Math.random() < 0.2) {                       // par (sempre sobra uma faixa livre)
    const other = pick([0, 1, 2].filter((x) => x !== l));
    addObstacle('chicken', other, z - rnd(4, 10), LANES, false);
  }
}

/* ---- fendas (deserto fase 2): o chão E a pista somem (descarte no shader) e embaixo há um abismo escuro ---- */
const riftU = { value: Array.from({ length: 6 }, () => new THREE.Vector2(-1e9, 1e9)) };   // [zPerto, zLonge] de cada fenda (z maior = mais perto da câmera)
function syncRifts() { riftU.value.forEach((v, i) => { const r = rifts[i]; if (r) v.set(r.zA, r.zB); else v.set(-1e9, 1e9); }); }
const riftNear = (z, m) => rifts.some((r) => z < r.zA + m && z > r.zB - m);
const riftAt = (z, m = 0.8) => rifts.some((r) => z < r.zA - m && z > r.zB + m);      // dentro do buraco (com folga nas bordas)
function patchRift(sh, isRoad) {                    // chão e pista: fragmentos dentro de uma fenda são descartados (borda irregular). Também: buracos das miragens (uPits) e corte da pista nas bifurcações (uCut)
  sh.uniforms.uRifts = riftU;
  sh.uniforms.uPits = pitU;
  sh.uniforms.uPA = pitA;
  sh.uniforms.uCut = cutU;
  sh.uniforms.uIsRoad = { value: isRoad ? 1 : 0 };
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWp;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vWp = (modelMatrix * vec4(position, 1.0)).xz;');
  sh.fragmentShader = 'uniform vec2 uRifts[6];\nuniform vec4 uPits[64];\nuniform float uPA[64];\nuniform vec2 uCut[2];\nuniform float uIsRoad;\nvarying vec2 vWp;\n' + sh.fragmentShader.replace('void main() {',
    'float pjt(float z, float x) { return sin(x * 0.37 + z * 0.71) * 0.45 + sin(x * 1.13 + z) * 0.2; }\n' +
    'void main() {\n  for (int i = 0; i < 6; i++) {\n' +
    '    float ja = sin(vWp.x * 0.37 + uRifts[i].x * 0.71) * 0.45 + sin(vWp.x * 1.13 + uRifts[i].x) * 0.2;\n' +
    '    float jb = sin(vWp.x * 0.29 + uRifts[i].y * 0.53 + 1.0) * 0.45 + sin(vWp.x * 0.97 + uRifts[i].y * 1.7) * 0.2;\n' +
    '    if (vWp.y < uRifts[i].x + ja && vWp.y > uRifts[i].y + jb) discard;\n  }\n' +
    '  for (int j = 0; j < 64; j++) {\n' +
    '    vec4 p = uPits[j];\n' +
    '    if (vWp.x > p.x && vWp.x < p.y && vWp.y < p.z + 1.0 && vWp.y > p.w - 1.0) {\n' +
    '      if (vWp.y < p.z + pjt(p.z, vWp.x) && vWp.y > p.w + pjt(p.w, vWp.x)) {\n' +
    '        float hh = fract(sin(dot(floor(vWp * 2.2), vec2(12.9898, 78.233))) * 43758.5453);\n' +
    '        if (uPA[j] >= 0.995 || hh < uPA[j]) discard;\n      }\n    }\n  }\n' +
    '  if (uIsRoad > 0.5) {\n    for (int q = 0; q < 2; q++) { if (vWp.y < uCut[q].x && vWp.y > uCut[q].y) discard; }\n  }');
}

let riftKit = null;
function getRiftKit() {
  if (riftKit) return riftKit;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#7b5532'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += rnd(10, 22)) {      // camadas de terra/rocha
    const v = Math.floor(rnd(70, 150));
    g.fillStyle = `rgb(${v + 45},${Math.floor(v * 0.68) + 20},${Math.floor(v * 0.4)})`;
    g.fillRect(0, y, 256, rnd(5, 14));
  }
  for (let i = 0; i < 1100; i++) {
    const v = Math.floor(rnd(30, 120));
    g.fillStyle = `rgb(${v + 30},${Math.floor(v * 0.6) + 15},${Math.floor(v * 0.35)})`;
    g.fillRect(rnd(0, 256), rnd(0, 256), rnd(1, 6), rnd(1, 4));
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(80, 1);
  riftKit = {
    wallMat: new THREE.MeshLambertMaterial({ map: t, vertexColors: true, side: THREE.DoubleSide }),
    floorMat: new THREE.MeshBasicMaterial({ color: 0x020101 }),
    chunk: new THREE.DodecahedronGeometry(0.5, 0),
    chunkMats: [0x7a5230, 0x93663b, 0x5e3d22, 0xa87848].map((c) => new THREE.MeshLambertMaterial({ color: c })),
  };
  return riftKit;
}
function makeRift(zA, zB) {                         // zA = borda mais perto (z maior), zB = borda mais longe
  const k = getRiftKit(), grp = new THREE.Group(), W = 800, D = 20;
  const wall = (z, flip) => {                       // paredão de terra que escurece até o preto lá embaixo
    const geo = new THREE.PlaneGeometry(W, D, 1, 10), p = geo.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) { const sh = Math.pow(1 - (D / 2 - p.getY(i)) / D, 2.4); col.push(sh, sh * 0.9, sh * 0.8); }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(geo, k.wallMat);
    m.position.set(0, -D / 2, z);
    if (flip) m.rotation.y = Math.PI;
    return m;
  };
  grp.add(wall(zA + 1.4, true), wall(zB - 1.4, false));      // 1,4 m para fora das bordas: cobre a borda irregular
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, zA - zB + 2.8).rotateX(-Math.PI / 2), k.floorMat);
  floor.position.set(0, -D, (zA + zB) / 2);
  grp.add(floor);
  for (let i = 0; i < 44; i++) {                    // pedras soltas na beirada, fora da pista
    const m = new THREE.Mesh(k.chunk, pick(k.chunkMats)), side = Math.random() < 0.5 ? -1 : 1;
    m.position.set(side * (6 + Math.pow(Math.random(), 1.5) * 40), 0.15, Math.random() < 0.5 ? zA + rnd(0.3, 2.2) : zB - rnd(0.3, 2.2));
    m.scale.set(rnd(0.5, 1.6), rnd(0.3, 0.9), rnd(0.5, 1.6)); m.rotation.y = rnd(0, 6.283);
    grp.add(m);
  }
  scene.add(grp);
  for (let i = scenery.length - 1; i >= 0; i--) {   // tira cactos/pedras que já estavam no lugar
    const o = scenery[i];
    if (o.z < zA + 3 && o.z > zB - 3) { scene.remove(o.mesh); scenery.splice(i, 1); }
  }
  return { mesh: grp, zA, zB };
}
function dropRift(r) {
  scene.remove(r.mesh);
  r.mesh.traverse((m) => { if (m.geometry && m.geometry !== riftKit.chunk) m.geometry.dispose(); });
}

/* ---- miragens (deserto fase 3, LV.mirage): o carro não pode frear ----
   Bifurcação de 130 m: a pista vira 2 ou 3 CURVAS (esquerda, meio, direita). Cada via começa com 1 faixa, logo depois alarga para 3 faixas, e no fim volta a 1 faixa e se junta à estrada.
   Em cada via alargada há um buraco igual ao da fase 2. Só UMA via é real (sem buraco de verdade); as outras são buracos.
   Cada via pode ter MIRAGEM: aparece o contrário da verdade (buraco desenhado no chão real, ou chão desenhado sobre buraco).
   - via sem miragem: mostra a verdade.
   - miragem em buraco (mostra chão): pedaços do chão vão sumindo e mostrando o buraco, um aparece, outro some, aleatório.
   - miragem em via real (mostra buraco): pode ficar levemente vermelha, e/ou pedaços do buraco somem mostrando o chão.
   - a via REAL sempre tem inimigos (galinha, capivara, cacto) no chão; as vias falsas nunca. Na estrada normal há poucos inimigos, para você ter que olhar. ---- */
const FKP = { LEN: 130, a: 22, b: 32, c: 98, d: 108 };   // metros desde o começo: curva de entrada (1 faixa) | alarga p/ 3 faixas | via de 3 faixas | volta p/ 1 faixa | curva de saída
const FK_VX = [-16, 0, 16];                              // centro de cada via (esquerda, meio, direita)
const FK_W = 5.1;                                        // meia largura da via alargada (3 faixas)
const pitU = { value: Array.from({ length: 64 }, () => new THREE.Vector4(1, -1, 0, 0)) };   // [xMin, xMax, zPerto, zLonge] dos buracos que APARECEM agora (xMin > xMax = vazio)
const pitA = { value: new Array(64).fill(0) };                  // quanto cada buraco aparece (0 a 1): o dissolve é gradual
const cutU = { value: Array.from({ length: 2 }, () => new THREE.Vector2(-1e9, 1e9)) };      // [zPerto, zLonge] onde a pista principal some (as vias a substituem)
const sm01 = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const forkS = (u) => (u <= FKP.a ? sm01(u / FKP.a) : u <= FKP.d ? 1 : sm01((FKP.LEN - u) / (FKP.LEN - FKP.d)));                       // 0 = na estrada, 1 = no centro da via
const forkE = (u) => (u <= FKP.a || u >= FKP.d ? 0 : u < FKP.b ? sm01((u - FKP.a) / (FKP.b - FKP.a)) : u <= FKP.c ? 1 : sm01((FKP.d - u) / (FKP.d - FKP.c)));   // 0 = 1 faixa, 1 = 3 faixas
const forkC = (k, u) => LANES[k] + (FK_VX[k] - LANES[k]) * forkS(u);                    // eixo da via k a u metros do começo
const forkNear = (z, m) => forks.some((f) => z < f.zS + m && z > f.zE - m);
const forkMissileBlock = () => forks.some((f) => f.zS > cz - 205 && f.zE < cz + 25);

let forkKit = null;
function getForkKit() {
  if (forkKit) return forkKit;
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = '#3a3a3e'; c.fillRect(0, 0, 128, 256);
  c.fillStyle = '#e8c21a'; c.fillRect(3, 0, 5, 256); c.fillRect(120, 0, 5, 256);
  const narrow = new THREE.CanvasTexture(cv);
  narrow.colorSpace = THREE.SRGBColorSpace; narrow.wrapS = narrow.wrapT = THREE.RepeatWrapping; narrow.anisotropy = 8;
  const wide = roadTex.clone(); wide.needsUpdate = true; wide.repeat.set(1, 1);       // mesma pista de 3 faixas
  const pit = getRiftKit().wallMat.map.clone(); pit.needsUpdate = true; pit.repeat.set(2, 1);
  forkKit = { narrow, wide, pit };
  return forkKit;
}
function makeRibbon(k, u0, u1, zS, tex) {               // pista curva: faixa de largura variável seguindo o eixo da via
  const pos = [], uv = [], nor = [], idx = [], n = Math.max(1, Math.ceil((u1 - u0) / 2));
  for (let i = 0; i <= n; i++) {
    const u = u0 + ((u1 - u0) * i) / n, z = zS - u, c = forkC(k, u), hw = 1.7 + 3.4 * forkE(u);
    pos.push(c - hw, 0, z, c + hw, 0, z); uv.push(0, -z / 10, 1, -z / 10); nor.push(0, 1, 0, 0, 1, 0);
    if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  const mat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mat.onBeforeCompile = (sh) => patchRift(sh, false);   // os buracos das miragens também recortam a via
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0.04;
  return m;
}
function pitChasm(x0, x1, zA, zB, wallMat, floorMat) {  // paredões + fundo escuro do buraco de uma via
  const g2 = new THREE.Group(), D = 20, w = x1 - x0, cx = (x0 + x1) / 2, zc = (zA + zB) / 2, len = zA - zB + 2.8;
  const wall = (W) => {
    const geo = new THREE.PlaneGeometry(W, D, 1, 10), p = geo.attributes.position, col = [];
    for (let i = 0; i < p.count; i++) { const sh = Math.pow(1 - (D / 2 - p.getY(i)) / D, 2.4); col.push(sh, sh * 0.9, sh * 0.8); }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return new THREE.Mesh(geo, wallMat);
  };
  const far = wall(w); far.position.set(cx, -D / 2, zB - 1.4);
  const near = wall(w); near.position.set(cx, -D / 2, zA + 1.4);
  g2.add(far, near);
  [x0, x1].forEach((x) => { const s = wall(len); s.rotation.y = Math.PI / 2; s.position.set(x, -D / 2, zc); g2.add(s); });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2), floorMat);
  floor.position.set(cx, -D, zc);
  g2.add(floor);
  return g2;
}
function makeFork(zS) {
  const M = LV.mirage, kit = getForkKit(), grp = new THREE.Group(), disp = [], zE = zS - FKP.LEN;
  const nb = Math.random() < (M.three ?? 0.5) ? 3 : 2;               // 3 curvas (esquerda, meio, direita) ou 2 (esquerda e direita; o meio é fechado por uma barreira)
  const ks = nb === 3 ? [0, 1, 2] : [0, 2];
  const real = pick(ks);
  const hl = rnd(...M.len), h0 = zS - rnd(42, 56), h1 = h0 - hl;     // o buraco (igual ao da fase 2) fica no mesmo trecho em todas as vias
  const f = { zS, zE, nb, k: -1, real, h0, h1, hl, vias: [null, null, null], grp, disp, t: 0, dead: false, flyer: null };
  ks.forEach((k) => {
    f.vias[k] = { k, xc: FK_VX[k], hole: k !== real, mirage: Math.random() < 0.5, tint: false, cellsOn: false, ph: rnd(0, 6.28), cells: Array.from({ length: 9 }, () => ({ on: false, a: 0, t: rnd(0.2, 1.6) })) };
  });
  if (!ks.some((k) => f.vias[k].mirage)) f.vias[pick(ks)].mirage = true;   // sempre existe pelo menos uma miragem
  ks.forEach((k) => {
    const V = f.vias[k];
    if (V.mirage && V.hole) V.cellsOn = true;                         // buraco com miragem: pedaços do chão piscam
    if (V.mirage && !V.hole) {                                        // via real com miragem: fica levemente vermelha e/ou os pedaços do buraco somem
      V.tint = Math.random() < 0.7; V.cellsOn = Math.random() < 0.4;
    }
    V.wallMat = new THREE.MeshLambertMaterial({ map: kit.pit, vertexColors: true, side: THREE.DoubleSide });
    V.floorMat = new THREE.MeshBasicMaterial({ color: 0x020101 });
    V.chasm = pitChasm(V.xc - FK_W, V.xc + FK_W, h0, h1, V.wallMat, V.floorMat);
    V.chasm.visible = false;
    V.chasm.traverse((m) => { if (m.geometry) disp.push(m.geometry); });
    disp.push(V.wallMat, V.floorMat);
    grp.add(V.chasm);
    [[0, FKP.a, kit.narrow], [FKP.a, FKP.d, kit.wide], [FKP.d, FKP.LEN, kit.narrow]].forEach(([u0, u1, tex]) => {
      const r = makeRibbon(k, u0, u1, zS, tex);
      disp.push(r.geometry, r.material); grp.add(r);
    });
  });
  if (nb === 2) {                                                     // barreira listrada fechando a faixa do meio
    const matR = new THREE.MeshLambertMaterial({ color: 0xe4342c }), matW = new THREE.MeshLambertMaterial({ color: 0xf2f2f2 });
    disp.push(matR, matW);
    [-0.86, 0.86].forEach((x, i) => {
      const bx = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.0, 0.8), i ? matW : matR);
      bx.position.set(x, 0.5, zS - 0.4);
      disp.push(bx.geometry); grp.add(bx);
    });
  }
  {                                                                   // a via REAL sempre tem inimigos no chão (as falsas nunca); só no trecho de 3 faixas, longe do buraco
    const arr = [FK_VX[real] - 3.4, FK_VX[real], FK_VX[real] + 3.4];
    const ua = zS - h0, ub = zS - h1, spots = [];
    if (ua - 6 - 36 >= 4) spots.push(rnd(36, ua - 6));
    const lo = ub + 6, len = 96 - lo, n = len >= 24 ? 2 : 1;
    for (let i = 0; i < n; i++) spots.push(lo + ((i + 0.5) * len) / n + rnd(-2, 2));
    spots.forEach((u) => {
      const kind = weighted(curWorld.obstacles), l = Math.floor(Math.random() * 3);
      addObstacle(kind, l, zS - u, arr, false, Math.random() < 0.3 && !curWorld.staticObstacles.includes(kind) ? 'switch' : 'still', 0);
    });
  }
  scene.add(grp);
  forks.push(f);
  for (let i = scenery.length - 1; i >= 0; i--) {                     // tira cactos/pedras que já estavam no lugar
    const o = scenery[i];
    if (o.z < zS + 5 && o.z > zE - 5 && Math.abs(o.mesh.position.x) < 28) { scene.remove(o.mesh); scenery.splice(i, 1); }
  }
  return f;
}
function dropFork(f) {
  scene.remove(f.grp);
  f.disp.forEach((o) => o.dispose && o.dispose());
}
function cellA(f, V, i) {                                // quanto a célula i da via MOSTRA de buraco agora (0 = chão, 1 = buraco)
  const truth = V.hole ? 1 : 0;
  if (f.dead || !V.mirage) return truth;                 // morreu ou sem miragem: a verdade
  return 1 - truth + (2 * truth - 1) * V.cells[i].a;     // miragem: mostra o contrário e vai trocando para a verdade aos poucos (c.a: 0 a 1)
}
function syncPits() {                                    // manda para o shader os buracos que aparecem e o corte da pista; liga/desliga os paredões
  let n = 0, nc = 0;
  const put = (x0, x1, za, zb, a) => { if (n < 64) { pitA.value[n] = a; pitU.value[n++].set(x0, x1, za, zb); } };
  forks.forEach((f) => {
    if (nc < 2) cutU.value[nc++].set(f.zS, f.zE);
    const zs = [0, 1, 2, 3].map((j) => f.h0 - (j * f.hl) / 3);
    f.vias.forEach((V) => {
      if (!V) return;
      const show = V.cells.map((_, i) => cellA(f, V, i));
      const any = show.some((a) => a > 0.001), all = show.every((a) => a > 0.999);
      V.chasm.visible = any;
      if (all) put(V.xc - FK_W, V.xc + FK_W, zs[0], zs[3], 1);
      else if (any) show.forEach((a, i) => { if (a <= 0.001) return; const c = i % 3, r = Math.floor(i / 3), x0 = V.xc - FK_W + c * 3.4; put(x0, x0 + 3.4, zs[r], zs[r + 1], a); });
    });
  });
  for (; n < 64; n++) { pitU.value[n].set(1, -1, 0, 0); pitA.value[n] = 0; }
  for (; nc < 2; nc++) cutU.value[nc].set(-1e9, 1e9);
}
function updateForks(dt) {
  for (const f of forks) {
    f.t += dt;
    for (const V of f.vias) {
      if (!V) continue;
      if (V.cellsOn && !f.dead) {                                     // pedaços da miragem somem e voltam, aleatório (no máximo 3 de uma vez)
        let on = V.cells.filter((c) => c.on).length;
        for (const c of V.cells) {
          if ((c.t -= dt) > 0) continue;
          if (c.on) { c.on = false; c.t = rnd(0.5, 1.6); on--; }
          else if (on < 3) { c.on = true; c.t = rnd(1.0, 2.0); on++; }
          else c.t = 0.3;
        }
      }
      for (const c of V.cells) {                                      // vai sumindo / voltando aos poucos (nunca de uma vez)
        const d = (c.on ? 1 : 0) - c.a;
        c.a += Math.sign(d) * Math.min(Math.abs(d), 1.1 * dt);
      }
      if (V.tint) {                                                   // levemente vermelho (pulsando)
        const k = 0.5 + 0.5 * Math.sin(f.t * 2.4 + V.ph);
        V.wallMat.color.setRGB(1, 1 - 0.5 * k, 1 - 0.5 * k);
        V.wallMat.emissive.setRGB(0.3 * k, 0.02 * k, 0.02 * k);
        V.floorMat.color.setRGB(0.01 + 0.25 * k, 0.004, 0.004);
      }
    }
  }
  syncPits();
}
function forkDrive(dt) {                                 // dentro da bifurcação o carro segue a curva da via escolhida; devolve o x do carro (ou null fora dela)
  const P = carObj.position;
  const f = forks.find((q) => cz <= q.zS && cz > q.zE);
  if (!f) {
    if (fkCur) { if (fkCur.k >= 0) lane = fkCur.k; fkCur = null; fkOff = 0; carObj.rotation.y = 0; }   // saiu: volta para a faixa da estrada
    return null;
  }
  if (f.k < 0) {                                         // entrando: a via é a faixa em que você está
    const k = P.x < -1.7 ? 0 : P.x > 1.7 ? 2 : 1;
    if (f.nb === 2 && k === 1) return null;             // faixa do meio fechada (barreira)
    f.k = k; fkOff = P.x - LANES[k]; lane = 1;
  }
  fkCur = f;
  const u = f.zS - cz, e = forkE(u);
  if (e < 0.35) lane = 1;                                // via de 1 faixa: sem trocar de faixa; na via alargada A/D trocam normalmente
  fkOff += ((lane - 1) * 3.4 * e - fkOff) * Math.min(1, 10 * dt);
  const slope = (forkC(f.k, u + 1.5) - forkC(f.k, u - 1.5)) / 3;
  carObj.rotation.y += (-Math.atan(slope) - carObj.rotation.y) * Math.min(1, 12 * dt);
  return forkC(f.k, u) + fkOff;
}
function forkFall() {                                    // a via do jogador tem buraco DE VERDADE aqui?
  const f = fkCur;
  if (!f || f.k < 0 || cz > f.zS || cz < f.zE) return false;
  return f.vias[f.k].hole && cz < f.h0 - 0.8 && cz > f.h1 + 0.8;
}
function forkBarrier(P) {                                // bateu na barreira da faixa do meio (bifurcação de 2 curvas)
  const f = forks.find((q) => cz < q.zS && cz > q.zS - 1.6);
  return !!f && f.nb === 2 && f.k < 0 && Math.abs(P.x) < 2.2 && invuln <= 0 && P.y < 1.2;
}

function fallDeath(P) {                             // caiu na fenda: a lagartixa despenca no escuro e os alunos aparecem na outra beirada
  const r = rifts.find((q) => cz < q.zA && cz > q.zB) || (fkCur && fkCur.k >= 0 ? { zA: fkCur.h0, zB: fkCur.h1 } : rifts[0]);
  forks.forEach((f) => { f.dead = true; }); syncPits();   // miragem some: mostra a verdade
  state = 'dead';
  timeReset();
  endTimer = 3.8; deadT = 0; deadShown = false;
  deadInfo = { x: P.x, y: 0, z: r.zB - 7.1, plane: false, boat: false, fall: true, safeZ: r.zB - 9 };   // z: eles correm até a borda de lá (z + 5,5)
  fallAnim = { v: 0, sp: rnd(2, 5) * (Math.random() < 0.5 ? -1 : 1) };
  stopEngine();
  hud.warn.classList.add('hidden');
  burst(P.x, 0.3, cz, [0x8a5a2b, 0xb8854a, 0x5a3a1a, 0xd9b27a], 30, 14);
  tone(760, 1.1, 'sine', 0.12, 80);
}

/* ---- lagartixa: modelo objects/lizard pintado de bege (desert_world.js). Segure ESPAÇO para pular mais alto ---- */
function updateGecko(dt, P) {
  const want = !!keys[' '], gm = lz ? lzModel : geckoModel;
  if (gk.grounded) {
    P.y = 0;
    if (want && !gk.held && !finishing) { gk.vy = GK_V0; gk.grounded = false; gk.t = 0; tone(380, 0.16, 'sine', 0.1, 760); }   // toque rápido = pulo baixo
  }
  if (!gk.grounded) {
    gk.t += dt;
    const hold = !lz && want && gk.vy > 0 && gk.t < GK_HOLD;               // segurando: a gravidade pesa menos enquanto sobe = pulo mais alto e mais longo
    gk.vy -= GK_G * (hold ? GK_HOLD_G : 1) * dt;
    P.y += gk.vy * dt;
    if (P.y <= 0 && gk.vy <= 0) { P.y = 0; gk.vy = 0; gk.grounded = true; gk.t = 0; }
  }
  gk.held = want;
  carObj.rotation.x = gk.grounded ? 0 : Math.max(-0.45, Math.min(0.45, gk.vy * 0.03));
  gk.gt += dt * (6 + speed * 0.35);
  gm.rotation.y = gk.grounded ? Math.sin(gk.gt) * 0.12 : 0;     // balança de um lado para o outro ao correr
}

function spawnRow9() {                             // céu (fase 3): sempre existe uma janela de 5 filas livres (dá folga de 1 fila)
  const R = LV.row9 || { free: 2, n: [1, 2] };        // free = meia largura da janela livre; n = quantos obstáculos por fileira (deserto fase 4: janela de 3 filas e 2 a 4 obstáculos)
  safe9 = Math.max(1, Math.min(7, safe9 + pick([-1, -1, 0, 0, 0, 1, 1])));
  const free = [];
  for (let l = 0; l < 9; l++) if (Math.abs(l - safe9) > R.free) free.push(l);
  const n = Math.min(free.length, R.n[0] + Math.floor(Math.random() * (R.n[1] - R.n[0] + 1))), z = cz - 175;
  for (let i = 0; i < n; i++) {
    const l = free.splice(Math.floor(Math.random() * free.length), 1)[0];
    const o = addObstacle(pick(['chicken', 'capybara']), l, z - rnd(0, 5), LANES9, true, Math.random() < 0.35 ? 'switch' : 'still', 0);
    o.safeW = R.free;
  }
}

function spawnPUField() {                          // obstáculos no chão, esperando o pouso do avião
  for (let z = cz - 175; z > cz - 250; z -= rnd(12, 20)) {
    const l = Math.floor(Math.random() * 3);
    addObstacle(pick(['chicken', 'capybara', staticKind(), 'chicken']), l, z, LANES, false);
    if (Math.random() < 0.5) addObstacle(pick(['chicken', staticKind(), 'capybara']), (l + 1 + Math.floor(Math.random() * 2)) % 3, z - rnd(0, 4), LANES, false);
  }
}

function spawnMissile(l, arr) {
  const mesh = templates.car.clone(true);
  mesh.traverse((c) => {
    if (c.isMesh) {
      c.material = [].concat(c.material).map((m) => { const n = m.clone(); n.emissive = new THREE.Color(0xff2200); n.emissiveIntensity = 0.7; return n; });
      if (c.material.length === 1) c.material = c.material[0];
    }
  });
  mesh.rotation.y += Math.PI;
  const root = new THREE.Group();
  root.add(mesh);
  const y = mode === 'plane' ? ALT + 0.5 : 1.4;
  root.position.set(arr[l], y, cz - 175);
  scene.add(root);
  missile = { mesh: root, z: cz - 175, x: arr[l], y, passed: false };
}

function spawnEnemy() {
  const nm = Math.random() < 0.5 ? 'henrique' : 'leonardo';
  const mesh = makeStudent(nm, 4.2);
  mesh.position.set(rnd(-14, 14), 1.3 + mesh.userData.h / 2 - 0.9, cz - 175);
  scene.add(mesh);
  enemies.push({ mesh, v: rnd(...LV.enemySpeed), color: students[nm].color });
  playStudent(nm);                                  // som uma vez ao aparecer
}

/* ================= EFEITOS ================= */
function burst(x, y, z, cols, n, g = 20) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(rnd(0.08, 0.25), 5, 5), new THREE.MeshBasicMaterial({ color: pick(cols) }));
    m.position.set(x, y, z);
    scene.add(m);
    particles.push({ mesh: m, v: new THREE.Vector3(rnd(-6, 6), rnd(1, 7), rnd(-6, 6)), life: rnd(0.4, 0.9), g });
  }
}

function bubbles(x, y, z, n) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(rnd(0.06, 0.2), 6, 6), new THREE.MeshBasicMaterial({ color: pick([0xffffff, 0xbfe9ff, 0x8fd3ff]) }));
    m.position.set(x + rnd(-2, 2), y + rnd(-1, 1), z + rnd(-2, 2));
    scene.add(m);
    particles.push({ mesh: m, v: new THREE.Vector3(rnd(-1.2, 1.2), rnd(0.5, 3), rnd(-1.2, 1.2)), life: rnd(2.5, 4), g: -2 });
  }
}
function spray(x, y, z) {
  const m = new THREE.Mesh(SPRAY_GEO, SPRAY_MAT);
  m.position.set(x, y, z); m.scale.setScalar(rnd(0.6, 1.3));
  scene.add(m);
  particles.push({ mesh: m, v: new THREE.Vector3(rnd(-2, 2), rnd(0.5, 2), rnd(1, 4)), life: 0.6, g: 8 });
}

function explode(x, y, z) {
  if (boss && boss.stage === 'fight' && boss.shield > 0 && hitShield()) return;   // super escudo toma o dano
  state = 'dead';
  timeReset();
  const boat = mode === 'boat';
  endTimer = boat ? 4.8 : 3.6; deadT = 0; deadShown = false;
  deadInfo = { x, y, z, plane: mode === 'plane', boat };
  if (boat) { burst(x, y + 0.5, z, [0xffffff, 0x9fe0ff, 0xcfefff], 45); if (crocModel) crocModel.visible = false; }
  carObj.visible = false;
  stopEngine();
  sfx.boom();
  hud.warn.classList.add('hidden');
  const cols = [0xff3300, 0xff9900, 0xffdd33, 0x444444];
  for (let i = 0; i < 50; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(rnd(0.15, 0.5), 6, 6), new THREE.MeshBasicMaterial({ color: pick(cols) }));
    m.position.set(x, y + 0.8, z);
    scene.add(m);
    particles.push({ mesh: m, v: new THREE.Vector3(rnd(-9, 9), rnd(3, 14), rnd(-9, 9)), life: rnd(0.8, 1.6) });
  }
  flash = new THREE.PointLight(0xff8800, 80, 40);
  flash.position.set(x, y + 2, z);
  scene.add(flash);
  if (LV.bossFight) {                               // chefão: sem alunos correndo; a tela escurece e aparece a mensagem
    deadShown = true; endTimer = 2.2; deadInfo.boss = true;
    aimEl.classList.add('hidden');
    document.querySelectorAll('.bwarn').forEach((e) => (e.style.display = 'none'));
  }
}

function showStudents() {                           // Leo e Henrique vêm correndo do horizonte e param atrás de você
  deadShown = true;
  const { x, y, z, plane, boat } = deadInfo;
  [['leonardo', -3], ['henrique', 3]].forEach(([nm, dx]) => {
    const m = makeStudent(nm, 4.6);
    const h = m.userData.h, base = boat ? -1.5 - h : y + (plane ? 1.4 : 0);   // no barco: eles vêm nadando, embaixo d'água
    m.position.set(x + dx, base + h / 2, z - 85 - (dx > 0 ? 6 : 0));
    m.userData.run = { tz: z + 5.5, base, h };
    scene.add(m); deadSprites.push(m);
    playStudent(nm);
    if (plane) {                                    // no avião: fogo saindo de baixo
      const w = new THREE.Group(), f = makeFire(1.8, 0.4);
      w.rotation.x = Math.PI / 2;
      w.add(f); w.userData.f = f; w.userData.owner = m;
      scene.add(w); deadFires.push(w);
    }
  });
}

function shoot() {
  ammo--;
  if (ammo <= 0) { reloading = true; gunCd = RELOAD_T; } else gunCd = SHOT_CD;
  gunFlash = 0.05;
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.7), new THREE.MeshBasicMaterial({ color: 0xffee55 }));
  m.position.set(carObj.position.x, 1.85, cz - 2.2);
  scene.add(m);
  bullets.push({ mesh: m, life: 2.2 });
  sfx.shoot();
}
function updateBullets(dt) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.life -= dt;
    let hit = false, tgt = null, bd = 70;
    for (const e of enemies) { const dz = b.mesh.position.z - e.mesh.position.z; if (dz > 0 && dz < bd) { bd = dz; tgt = e; } }
    if (tgt) { const dx = tgt.mesh.position.x - b.mesh.position.x; b.mesh.position.x += Math.sign(dx) * Math.min(Math.abs(dx), 18 * dt); }
    for (let st = 0; st < 3 && !hit; st++) {
      b.mesh.position.z -= (90 * dt) / 3;
      for (let j = enemies.length - 1; j >= 0; j--) {
        const e = enemies[j];
        if (b.mesh.position.distanceTo(e.mesh.position) < 2.6) {
          burst(e.mesh.position.x, e.mesh.position.y, e.mesh.position.z, [e.color, 0xffffff], 18);
          sfx.pop();
          scene.remove(e.mesh); enemies.splice(j, 1);
          hit = true; break;
        }
      }
    }
    if (hit || b.life <= 0) { scene.remove(b.mesh); bullets.splice(i, 1); }
  }
}

/* ================= POWER-UP DO AVIÃO ================= */
function spawnPUItem() {
  if (forkNear(cz - 175, 25)) return;                 // não nasce em bifurcação
  const g = new THREE.Group(), inner = new THREE.Group();
  const p = curWorld ? greenify(templates.lizard.clone(true)) : templates.plane.clone(true);   // deserto: lagartixa verde
  p.scale.setScalar(curWorld ? 0.7 : 0.24);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.08, 8, 28), new THREE.MeshBasicMaterial({ color: 0xffdd33 }));
  ring.rotation.x = Math.PI / 2;
  inner.add(p, ring);
  g.add(inner);
  const x = LANES[Math.floor(Math.random() * 3)];
  g.position.set(x, 0, cz - 175);
  scene.add(g);
  puItem = { mesh: g, inner, x, z: cz - 175, t: 0 };
}

function startPU() {
  pu = { phase: 'takeoff', t: 0 };
  mode = 'plane';
  setModel();
  engineForMode();
  enemies.forEach((e) => { burst(e.mesh.position.x, e.mesh.position.y, e.mesh.position.z, [e.color], 10); scene.remove(e.mesh); });
  enemies = [];
  if (missile) { scene.remove(missile.mesh); missile = null; }
  warn = null; hud.warn.classList.add('hidden');
  sfx.power();
  say('AVIÃO! Ninguém te segura!', 4000);
}

function startLZ() {
  lz = { t: 0 };
  gk = { vy: 0, grounded: true, held: false, t: 0, gt: 0 };
  setModel();
  engineForMode();
  sfx.power();
  say('LAGARTIXA VERDE! ESPAÇO pula (cacto é alto demais)', 4000);
}

function endLZ() {
  lz = null;
  carObj.position.y = 0; carObj.rotation.x = 0;
  setModel();
  engineForMode();
  nextPU = rnd(40, 70);
  invuln = 1.5;
}

function endPU() {
  pu = null;
  mode = 'car';
  lane = 1;
  carObj.position.y = 0;
  setModel();
  engineForMode();
  nextPU = rnd(40, 70);
  nextObs = cz - 175 - rnd(60, 90);
  invuln = 2;
}

function smash(x, z) {                              // avião no chão destrói tudo que encosta
  for (let i = obstacles.length - 1; i >= 0; i--) {
    const o = obstacles[i];
    if (Math.abs(o.x - x) < 5.5 && Math.abs(o.z - z) < 4.5) { burst(o.x, 1, o.z, [0xff7700, 0xffdd33, 0x666666], 34); noise(0.3, 0.4, 1400); tone(140, 0.3, 'sawtooth', 0.15, 40); scene.remove(o.mesh); obstacles.splice(i, 1); }
  }
  if (missile && Math.abs(missile.x - x) < 5.5 && Math.abs(missile.z - z) < 5) { burst(missile.x, 1.4, missile.z, [0xff7700, 0xffdd33], 20); scene.remove(missile.mesh); missile = null; }
}

function updatePU(dt) {
  pu.t += dt;
  const P = carObj.position;
  if (pu.phase === 'takeoff') {
    const k = Math.min(1, pu.t / 3.5);
    P.y = ALT * k * k;
    if (pu.t >= 3.5) { pu.phase = 'air'; pu.t = 0; lane = 4; coinT = 0.5; }
  } else if (pu.phase === 'air') {
    P.y = ALT;
    if (pu.t >= 12) { pu.phase = 'landing'; pu.t = 0; spawnPUField(); say('POUSANDO! Atropele tudo!', 3000); }
  } else if (pu.phase === 'landing') {
    const k = Math.min(1, pu.t / 3.5);
    P.y = ALT * (1 - k * k);
    if (pu.t >= 3.5) { pu.phase = 'blink'; pu.t = 0; P.y = 0; }
  } else {                                           // blink: pisca até virar carro de novo
    planeModel.visible = Math.floor(pu.t * 8) % 2 === 0;
    if (pu.t >= 2.2) { endPU(); return; }
  }
  if (P.y < 4) smash(P.x, cz);
  if (pu.phase !== 'blink') {                        // a fase fica mais longa enquanto você voa
    FINISH += speed * dt * 1.3;
    STOP_Z = -(FINISH + 16);
    houseObj.position.z = -(FINISH + 36);
  }
}

/* ================= ANÚNCIOS ================= */
function pauseForAd() {
  state = 'paused';
  stopEngine();
  if (curMusic) curMusic.pause();
  hud.warn.classList.add('hidden');
  Object.keys(keys).forEach((k) => (keys[k] = false));
  if (Game.onAd) Game.onAd(); else resume();
}
function resume() {
  if (state !== 'paused') return;
  state = 'playing';
  adT = rnd(20, 35);
  engineForMode();
  if (curMusic) curMusic.play().catch(() => {});
}

const REVIVE_INVULN = 10;                           // segundos de invencibilidade ao reviver
function revive() {
  if (state !== 'idle') return;
  revived = true;
  particles.forEach((p) => scene.remove(p.mesh)); particles = [];
  deadSprites.forEach((m) => scene.remove(m)); deadSprites = [];
  deadFires.forEach((f) => scene.remove(f)); deadFires = [];
  if (flash) { scene.remove(flash); flash = null; }
  deadShown = false;
  enemies.forEach((e) => scene.remove(e.mesh)); enemies = [];
  if (missile) { scene.remove(missile.mesh); missile = null; }
  warn = null; hud.warn.classList.add('hidden');
  if (deadInfo && deadInfo.fall) {                  // caiu na fenda: volta do outro lado, no chão
    cz = deadInfo.safeZ; fallAnim = null;
    carObj.position.set(carObj.position.x, 0, cz); carObj.rotation.set(0, 0, 0);
    gk = { vy: 0, grounded: true, held: false, t: 0, gt: 0 };
  }
  carObj.visible = true;
  setModel();
  speed = CRUISE; invuln = REVIVE_INVULN; adT = rnd(20, 35);
  state = 'playing';
  if (LV.boat) {
    setUnderwater(false); setNight(!!LV.night);
    croc = { gap: 40, stage: 1, vis: 0, clipK: 0, x: carObj.position.x }; bs.vx = 0; bs.slow = 0; bs.floorT = 0;
    if (crocModel) crocModel.visible = false;
  }
  camSnap = true;
  engineForMode();
  if (curMusic) curMusic.play().catch(() => {});
  say('Você reviveu! Invencível por 10s', 3500);
}

function win() {
  state = 'won';
  stopEngine();
  sfx.win();
  setTimeout(() => Game.onEnd && Game.onEnd('win', LV.final ? 4 : level), 900);   // final: tela de vitória
}

/* ================= FINAL DA FASE 3 ================= */
function startOutro() {                             // avião parou na frente do Fiat Uno
  stopEngine();
  outro = { phase: 'wait', t: 0, unoZ: parkedUno.position.z, endZ: houseObj.position.z + 15 };
}
function updateOutro(dt) {
  const P = carObj.position;
  outro.t += dt;
  if (LV.plane) updateWaterCrocs(dt);
  if (outro.phase === 'wait') {
    if (outro.t >= 1.3) {
      if (parkedUno) { scene.remove(parkedUno); parkedUno = null; }
      mode = 'car'; setModel();
      carObj.rotation.set(0, 0, 0);
      cz = outro.unoZ; P.set(0, 0, cz); speed = 0;
      setEngine('car');
      outro.phase = 'drive'; outro.t = 0;
      say('Agora é só chegar em casa...', 4000);
    }
  } else if (outro.phase === 'drive') {
    const dist = cz - outro.endZ;
    speed = Math.min(speed + 8 * dt, 18, Math.max(1.5, Math.sqrt(12 * Math.max(dist, 0))));
    cz -= speed * dt; P.z = cz;
    if (eng) eng.update(speed);
    if (dist <= 0.3) { speed = 0; stopEngine(); outro.phase = 'end'; outro.t = 0; }
  } else if (outro.phase === 'end' && outro.t >= 1.2) {
    outro.phase = 'done';
    startBossCut();                                 // no lugar de acabar o jogo: o avião inimigo bate na casa
  }
  hud.speed.textContent = Math.round(speed * 3.6 * 1.5) + ' km/h';
}

/* ================= INPUT ================= */
function changeLane(d) {
  if (state !== 'playing' || portal || LV.boat || finishing || intro || (pu && pu.phase !== 'air') || (boss && (boss.stage !== 'fight' || boss.air))) return;
  const air9 = mode === 'plane';
  const jet = air9 && jetOn();
  const n = Math.max(air9 ? (jet ? 0 : 1) : laneMinCar(), Math.min(air9 ? (jet ? 8 : 7) : 2, lane + d));   // avião: centro entre 1 e 7 (ocupa 3 filas)
  if (n !== lane) {
    if (boss && boss.stage === 'fight') { boss.drift = { t: 0, dir: Math.sign(n - lane) }; skidSound(); }   // curva no chefão: carro de lado + fumaça + som de drift
    lane = n; sfx.lane();
  }
}
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(k)) e.preventDefault();
  if (e.repeat) { keys[k] = true; return; }
  keys[k] = true;
  if (k === ' ' && boss) bossTrigger();
  if (k === 'a' || k === 'arrowleft') changeLane(-1);
  if (k === 'd' || k === 'arrowright') changeLane(1);
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

/* ================= FASE 3: BARCO + JACARÉ ================= */
function spawnCrates() {
  const n = 1 + (Math.random() < 0.4 ? 1 : 0) + (Math.random() < 0.2 ? 1 : 0), z0 = cz - 175;
  for (let i = 0; i < n; i++) {
    const x = rnd(-13.5, 13.5), z = z0 - rnd(0, 10);
    const m = templates.crate.clone(true);
    m.rotation.y = rnd(0, 6.28);
    m.position.set(x, waterY, z);
    scene.add(m);
    obstacles.push({ mesh: m, x, z, ph: rnd(0, 6.28), kind: 'crate' });
  }
}

/* ---- jacarés nadando embaixo do avião (fase 4); o modelo já nasce de cabeça para -Z, então basta girar no Y ---- */
let waterCrocs = [];
function placeWaterCroc(c, init) {
  c.x = (Math.random() < 0.5 ? -1 : 1) * rnd(6, 55);
  c.z = init ? cz + 30 - rnd(0, 260) : cz - rnd(150, 260);
  c.th = rnd(0, Math.PI * 2);                         // direção do nado (a cabeça aponta para ela)
  const v = rnd(3, 8);
  c.vx = -Math.sin(c.th) * v; c.vz = -Math.cos(c.th) * v;
  c.ph = rnd(0, 6.28);
}
function buildWaterCrocs() {
  waterCrocs = [];
  for (let i = 0; i < 16; i++) {
    const mesh = templates.crocodile.clone(true);
    mesh.scale.multiplyScalar(1.7);
    scene.add(mesh);
    const c = { mesh };
    placeWaterCroc(c, true);
    waterCrocs.push(c);
  }
}
function updateWaterCrocs(dt) {
  for (const c of waterCrocs) {
    c.x += c.vx * dt; c.z += c.vz * dt;
    c.mesh.position.set(c.x, waterY + waveH(c.x, c.z) - 0.35, c.z);
    c.mesh.rotation.set(0, c.th + Math.sin(waveT * 2 + c.ph) * 0.18, Math.sin(waveT * 1.4 + c.ph) * 0.06);
    if (c.z > cz + 50 || c.z < cz - 320 || Math.abs(c.x) > 90) placeWaterCroc(c, false);
  }
}

/* ---- floresta na terra firme da fase 4 ---- */
function buildForest(zA, zB, houseZ) {
  for (let z = zA; z > zB; z -= rnd(3, 6)) {
    for (let i = 0; i < 2; i++) {
      const x = (Math.random() < 0.5 ? -1 : 1) * (8 + Math.pow(Math.random(), 1.4) * 90);
      if (Math.abs(z - houseZ) < 24 && Math.abs(x) < 22) continue;
      const m = templates[Math.random() < 0.75 ? 'tree' : 'rock'].clone(true);
      m.position.set(x, 0, z);
      m.rotation.y += rnd(0, 6.28);
      m.scale.multiplyScalar(rnd(0.8, 1.5));
      scene.add(m); scenery.push({ mesh: m, z });
    }
  }
}

function updateCroc(dt) {
  const c = croc, L = crocL;
  c.vis += ((c.stage >= 2 ? 1 : 0) - c.vis) * Math.min(1, 3 * dt);
  c.clipK += ((c.stage === 3 ? 1 : 0) - c.clipK) * Math.min(1, 4 * dt);
  if (c.vis < 0.03) { crocModel.visible = false; return; }
  crocModel.visible = true;
  const g = c.gap;
  // estágio 2: só a cabeça (corpo cortado pelo plano de clip); estágio 3: quase inteiro, colado no barco
  const dzHead = g > 15 ? 4.5 + ((Math.min(g, 28) - 15) / 13) * 5 : 3.4 + ((Math.max(g, 3) - 3) / 12) * 1.1;
  c.x += (carObj.position.x - c.x) * Math.min(1, 3 * dt);
  const zc = cz + dzHead + L / 2;
  crocModel.position.set(c.x + Math.sin(waveT * 1.7) * 0.35, waterY + waveH(c.x, zc) - 0.45 - (1 - c.vis) * 2.2, zc);
  crocModel.rotation.set(Math.sin(waveT * 2.1) * 0.04, Math.sin(waveT * 1.2) * 0.08, Math.sin(waveT * 1.6) * 0.05);
  crocClip.constant = cz + dzHead + THREE.MathUtils.lerp(L * 0.3, L + 3, c.clipK);
}

function updateBoat(dt) {
  const P = carObj.position;
  const rem = cz - STOP_Z;
  const kl = keys['a'] || keys['arrowleft'], kr = keys['d'] || keys['arrowright'];
  const accel = keys['w'] || keys['arrowup'], brake = keys['s'] || keys['arrowdown'];

  // ---- velocidade ----
  if (!finishing) {
    if (bs.slow > 0) { bs.slow -= dt; speed += (7 - speed) * Math.min(1, 6 * dt); }   // bateu na caixa: arrasta por ~2,5s
    else if (accel) speed += 14 * dt;
    else if (brake) speed -= 24 * dt;
    else speed += Math.sign(CRUISE - speed) * Math.min(Math.abs(CRUISE - speed), 6 * dt);
    speed = Math.max(bs.floorT > 0 ? 5 : MIN_SPEED, Math.min(MAX_SPEED, speed));
    if (rem < LAND) finishing = true;
  } else {
    speed = Math.max(1.2, Math.min(speed, Math.sqrt(2 * 10 * Math.max(rem, 0))));
    if (rem < 0.5) { speed = 0; win(); return; }
  }
  cz -= speed * dt;

  // ---- direção livre (A/D) ----
  bs.vx += (((kr ? 1 : 0) - (kl ? 1 : 0)) * 11 - bs.vx) * Math.min(1, 5 * dt);
  P.x = Math.max(-14.5, Math.min(14.5, P.x + bs.vx * dt));
  P.z = cz;

  // ---- o barco acompanha as ondas ----
  const hC = waveH(P.x, cz);
  const pitchT = Math.atan2(waveH(P.x, cz - 2.6) - waveH(P.x, cz + 2.6), 5.2) * 1.6;
  const rollT = Math.atan2(waveH(P.x + 1.5, cz) - waveH(P.x - 1.5, cz), 3) * 1.6;
  const kk = Math.min(1, 6 * dt);
  bs.pitch += (pitchT - bs.pitch) * kk; bs.roll += (rollT - bs.roll) * kk;
  carObj.rotation.set(bs.pitch, -bs.vx * 0.03, bs.roll - bs.vx * 0.012);
  P.y += (waterY + hC - 0.25 - P.y) * Math.min(1, 10 * dt);

  if (eng) eng.update(speed);
  if (invuln > 0) { invuln -= dt; boatModel.visible = invuln <= 0 || Math.floor(invuln * 10) % 2 === 0; }

  // esteira de espuma
  if ((bs.wake -= dt) <= 0) { bs.wake = 0.045; spray(P.x + rnd(-1, 1), waterY + hC + 0.1, cz + 3); spray(P.x + rnd(-1, 1), waterY + hC + 0.1, cz + 3.5); }

  // ---- caixas ----
  if (!finishing && rem > LAND + 45) {
    if (cz - 175 < nextObs - 80) nextObs = cz - 175;
    while (cz - 175 < nextObs) { spawnCrates(); nextObs -= rnd(...LV.obsGap); }
    if (nextObs > cz - 175) nextObs = cz - 175 - rnd(...LV.obsGap);
  }
  for (let i = obstacles.length - 1; i >= 0; i--) {
    const o = obstacles[i];
    o.mesh.position.y = waterY + waveH(o.x, o.z) + 0.1;
    o.mesh.rotation.z = Math.sin(waveT * 1.3 + o.ph) * 0.1; o.mesh.rotation.x = Math.cos(waveT * 1.1 + o.ph) * 0.08;
    if (o.z > cz + 20) { scene.remove(o.mesh); obstacles.splice(i, 1); continue; }
    if (invuln <= 0 && Math.abs(o.z - cz) < 3.0 && Math.abs(o.x - P.x) < 2.6) {
      burst(o.x, o.mesh.position.y + 1, o.z, [0x9c6b30, 0xd9a35b, 0x5a3a18, 0xffffff], 30);
      sfx.crate();
      bs.slow = 2.5; bs.floorT = 7; bs.floor = croc.gap > 20 ? 8 : 0;   // 1 caixa: o jacaré chega colado (gap 8), mas não mata; 2 seguidas matam
      speed = Math.min(speed, 9);
      shake = 0.7;
      scene.remove(o.mesh); obstacles.splice(i, 1);
    }
  }

  // ---- jacaré: 1 = longe (invisível) | 2 = só a cabeça | 3 = quase inteiro | colou = explode ----
  const crocV = 28 + 2.5 * Math.sin(waveT * 0.37);
  if (finishing) croc.gap = Math.min(44, croc.gap + 12 * dt);       // na reta final ele desiste
  else croc.gap = Math.min(44, croc.gap + (speed - crocV) * dt);
  if (bs.floorT > 0) { bs.floorT -= dt; croc.gap = Math.max(croc.gap, bs.floor); }
  if (invuln > 0) croc.gap = Math.max(croc.gap, 5);
  const st = croc.gap > 28 ? 1 : croc.gap > 15 ? 2 : 3;
  if (st > croc.stage) sfx.growl();
  croc.stage = st;
  if (croc.gap <= 3 && !finishing) return explode(P.x, P.y, cz);
  updateCroc(dt);

  // ---- anúncio aleatório ----
  adT -= dt;
  if (adT <= 0 && !finishing && rem > 400 && st < 3) { pauseForAd(); return; }

  updateParticles(dt);

  // ---- HUD ----
  hud.ammo.classList.remove('hidden');
  hud.ammo.textContent = st === 1 ? 'Jacaré: longe' : st === 2 ? 'Jacaré: se aproximando!' : 'Jacaré: PERTO!';
  hud.ammo.classList.toggle('empty', st === 3);
  hud.speed.textContent = Math.round(speed * 3.6 * 1.5) + ' km/h';
  hud.bar.style.width = Math.max(0, Math.min(1, -cz / (FINISH + 16))) * 100 + '%';
  hud.dist.textContent = Math.max(0, (FINISH + 16 + cz) / 1000).toFixed(1) + ' km';
}

/* ================= UPDATE ================= */
function update(dt) {
  if (DB.active) { DB.update(dt); return; }   // chefão do deserto (desert_boss.js)
  if (boss) { updateBoss(dt); return; }
  if (outro) { updateOutro(dt); return; }
  if (portal) { updatePortal(dt); return; }
  if (LV.boat) { updateBoat(dt); return; }
  const P = carObj.position;
  const rem = cz - STOP_Z;
  const plane = mode === 'plane';
  const arr = plane ? LANES9 : LANES;
  const accel = keys['w'] || keys['arrowup'];
  const brake = keys['s'] || keys['arrowdown'];

  // ---- velocidade ----
  if (intro) {
    intro.t += dt;
    speed = 18 + (CRUISE - 18) * Math.min(1, intro.t / 4.5);
  } else if (pu) {
    const tgt = { takeoff: 70, air: 85, landing: 45, blink: CRUISE }[pu.phase];
    speed += (tgt - speed) * Math.min(1, 2 * dt);
  } else if (!finishing) {
    if (accel) speed += 14 * dt;
    else if (brake && !LV.mirage) speed -= 24 * dt;                  // fase 3 do deserto: não dá para frear
    else speed += Math.sign(CRUISE - speed) * Math.min(Math.abs(CRUISE - speed), 6 * dt);
    speed = Math.max(LV.mirage ? CRUISE : MIN_SPEED, Math.min(MAX_SPEED, speed));
    if (rem < LAND) {
      finishing = true;
      enemies.forEach((e) => { burst(e.mesh.position.x, e.mesh.position.y, e.mesh.position.z, [e.color], 10); scene.remove(e.mesh); });
      enemies = [];
    }
  } else {
    speed = Math.max(1.2, Math.min(speed, Math.sqrt(2 * 10 * Math.max(rem, 0))));
    if (rem < 0.5) { speed = 0; if (LV.plane && !curWorld) startOutro(); else if (LV.toBoss) startDesertBoss(true); else win(); }
  }
  cz -= speed * dt;

  // ---- posição do jogador ----
  const centered = (pu && pu.phase !== 'air') || (finishing && plane);
  if (!plane && lane < laneMinCar()) lane = laneMinCar();
  let tx = centered ? 0 : (plane ? arr[lane] : laneX(lane));
  const fkx = LV.mirage ? forkDrive(dt) : null;        // dentro de uma bifurcação a pista é curva
  if (fkx !== null) { P.x = fkx; tx = fkx; } else P.x += (tx - P.x) * Math.min(1, 10 * dt);
  P.z = cz;
  if ((LV.gecko || lz) && mode === 'car' && !pu) updateGecko(dt, P);
  if (lz) {
    lz.t += dt;
    if (lz.t >= LZ_TIME) endLZ();
    else if (lz.t > LZ_TIME - 2) lzModel.visible = Math.floor(lz.t * 8) % 2 === 0;   // pisca antes de voltar a ser carro
  }
  carObj.rotation.z = (P.x - tx) * (plane ? 0.06 : 0.05);
  if (pu) updatePU(dt);
  else if (intro) {                                  // decolagem
    const k = Math.min(1, intro.t / 5);
    P.y = ALT * k * k;
    if (intro.t >= 5) { intro = null; nextObs = cz - 175 - rnd(30, 50); }
  }
  else if (LV.plane) P.y = finishing ? ALT * Math.max(0, Math.min(1, rem / LAND)) : ALT;
  if (!state || state !== 'playing') return;
  if (eng) eng.update(speed);
  if (invuln > 0) { invuln -= dt; (plane ? (jetOn() ? jetModel : planeModel) : LV.gecko ? geckoModel : lz ? lzModel : carModel).visible = invuln <= 0 || Math.floor(invuln * 10) % 2 === 0; }
  gun.visible = !!LV.enemy && mode === 'car';
  const air = plane && P.y > 6;
  streaks.visible = air;
  if (air) streaks.children.forEach((m) => {
    if (m.position.z > cz + 25) m.position.set(rnd(-35, 35), P.y + rnd(-16, 16), cz - rnd(120, 200));
    m.scale.z = 1 + speed * 0.04;
  });

  if (secret && updateSecret(P)) return;
  // ---- spawns ----
  if (!pu && !intro && !finishing && rem > LAND + 45) {
    if (cz - 175 < nextObs - 80) nextObs = cz - 175;      // ressincroniza (ex.: depois do voo) para não empilhar obstáculos
    while (cz - 175 < nextObs) { if (LV.plane) spawnRow9(); else if (!inSecretSpan(cz - 175)) spawnObstacle(); nextObs -= rnd(...LV.obsGap); }
    if (nextObs > cz - 175) nextObs = cz - 175 - rnd(...LV.obsGap);
  }
  if (LV.rifts && !pu && !intro && !finishing) {         // fendas que rasgam o mapa inteiro
    if (cz - 175 < nextRift - 80) nextRift = cz - 175;
    let guard = 0;
    while (cz - 175 < nextRift && guard++ < 6 && rifts.length < 6) {
      const zA = nextRift, zB = zA - (Math.random() < (LV.bigRift || 0) ? rnd(...LV.bigLen) : rnd(...LV.riftLen));
      if (zB < STOP_Z + 220) { nextRift = -1e9; break; }                 // nada perto da chegada
      if (obstacles.some((o) => o.z < zA + 14 && o.z > zB - 14)) { nextRift -= 14; continue; }
      rifts.push(makeRift(zA, zB)); syncRifts();
      nextRift = zB - rnd(...LV.rifts);
    }
  }
  if (LV.mirage && !pu && !intro && !finishing) {        // bifurcações com miragem
    if (cz - 175 < nextFork - 80) nextFork = cz - 175;
    let guard = 0;
    while (cz - 175 < nextFork && guard++ < 3 && forks.length < 2) {
      const zS = nextFork, zE = zS - FKP.LEN;
      if (zE < STOP_Z + 220) { nextFork = -1e9; break; }                 // nada perto da chegada
      if (obstacles.some((o) => o.z < zS + 14 && o.z > zE - 14) || (puItem && puItem.z < zS + 14 && puItem.z > zE - 14)) { nextFork -= 14; continue; }
      makeFork(zS); syncPits();
      nextFork = zE - rnd(...LV.mirage.gap);
    }
  }
  if (!LV.night || LV.scenery) {
    if (nextScene > cz + 40) nextScene = cz + 40;
    while (nextScene > cz - 180) spawnScenery();
    for (let i = scenery.length - 1; i >= 0; i--) if (scenery[i].z > cz + 30) { scene.remove(scenery[i].mesh); scenery.splice(i, 1); }
  }

  // ---- obstáculos ----
  for (let i = obstacles.length - 1; i >= 0; i--) {
    const o = obstacles[i];
    o.z += o.vz * dt;
    if (o.behavior === 'switch' && !o.switched && cz - o.z < 75) {
      o.switched = true;
      const opts = [o.lane - 1, o.lane + 1].filter((l) => l >= 0 && l < o.arr.length && (o.arr !== LANES9 || Math.abs(l - o.safe) > (o.safeW ?? 2)));
      if (opts.length) { o.lane = pick(opts); o.tx = o.arr[o.lane]; }
    }
    if (o.x !== o.tx) o.x += Math.sign(o.tx - o.x) * Math.min(Math.abs(o.tx - o.x), 4.5 * dt);
    o.mesh.position.set(o.x, o.y, o.z);
    if (o.fire) o.fire.scale.z = 0.7 + Math.random() * 0.8;
    if (o.z > cz + 15) { scene.remove(o.mesh); obstacles.splice(i, 1); continue; }
    if (!pu && invuln <= 0 && (!finishing || rem > 40)) {
      const h = HIT[o.kind];
      if (Math.abs(o.z - cz) < (plane ? 1.8 : 1.5) + h.hd && Math.abs(o.x - P.x) < (plane ? planeHW() : h.hw + 0.7) && ((LV.gecko || lz) ? P.y < (h.hh || 2) * 0.8 : Math.abs(o.y - P.y) < 5)) return explode(P.x, P.y, cz);
    }
  }

  // ---- fendas: passar pulando ou cair ----
  for (let i = rifts.length - 1; i >= 0; i--) if (rifts[i].zB > cz + 20) { dropRift(rifts[i]); rifts.splice(i, 1); syncRifts(); }
  if (LV.gecko && gk.grounded && riftAt(cz, 0.8)) return fallDeath(P);
  for (let i = forks.length - 1; i >= 0; i--) if (forks[i].zE > cz + 20) { dropFork(forks[i]); forks.splice(i, 1); }
  if (LV.mirage) {
    updateForks(dt);
    if (forkBarrier(P)) return explode(P.x, P.y, cz);
    if ((!lz || gk.grounded) && forkFall()) return fallDeath(P);       // via sem chão de verdade: cai no limbo (a lagartixa verde pode pular)
  }

  // ---- míssil ----
  if (!pu && !intro && !warn && !missile && !finishing && rem > 300 && !secretBusy() && !forkMissileBlock() && (nextMissile -= dt) <= 0) { warn = { t: 0, lane, arr }; beepT = 0; hud.warn.classList.remove('hidden'); }
  if (warn) {
    warn.t += dt; beepT -= dt;
    if (beepT <= 0) { sfx.beep(); beepT = 0.22 - warn.t * 0.06; }
    const v = new THREE.Vector3(warn.arr[warn.lane], P.y + 2.5, cz - 22).project(camera);
    hud.warn.style.left = ((v.x + 1) / 2) * innerWidth + 'px';
    hud.warn.style.top = ((1 - v.y) / 2) * innerHeight + 'px';
    if (warn.t >= (LV.warnT || 2)) { spawnMissile(warn.lane, warn.arr); warn = null; hud.warn.classList.add('hidden'); nextMissile = rnd(...LV.missile); }
  }
  if (missile) {
    missile.z += 95 * dt;
    missile.mesh.position.z = missile.z;
    missile.mesh.rotation.z += 6 * dt;
    if (!missile.passed && Math.abs(missile.z - cz) < 14) { missile.passed = true; sfx.whoosh(); }
    if (!pu && invuln <= 0 && Math.abs(missile.z - cz) < 2.5 && Math.abs(missile.x - P.x) < (plane ? planeHW() + 0.4 : 1.7) && Math.abs(missile.y - P.y) < 4) return explode(P.x, P.y, cz);
    if (missile && missile.z > cz + 25) { scene.remove(missile.mesh); missile = null; }
  }

  // ---- power-up (item no chão) ----
  if (!pu && mode === 'car' && !LV.plane && !LV.gecko && !lz && !finishing && rem > 700 && !puItem && !warn && !missile && !secretBusy() && (nextPU -= dt) <= 0) spawnPUItem();
  if (puItem) {
    puItem.t += dt;
    puItem.inner.rotation.y += 2.5 * dt;
    puItem.inner.position.y = 1.9 + Math.sin(puItem.t * 3) * 0.3;
    if (Math.abs(puItem.mesh.position.z - cz) < 2.6 && Math.abs(puItem.x - P.x) < 2.4) { scene.remove(puItem.mesh); puItem = null; if (curWorld) startLZ(); else startPU(); }
    else if (puItem.mesh.position.z > cz + 15) { scene.remove(puItem.mesh); puItem = null; nextPU = rnd(25, 45); }
  }

  // ---- moedas (céu do power-up) ----
  if (pu && pu.phase === 'air' && (coinT -= dt) <= 0) {
    coinT = rnd(0.6, 1.2);
    const l = Math.floor(Math.random() * 9);
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.16, 16), new THREE.MeshBasicMaterial({ color: 0xffcc22 }));
      m.geometry.rotateX(Math.PI / 2);
      m.position.set(LANES9[l], ALT + 1, cz - 175 - i * 3.5);
      scene.add(m); coinsArr.push({ mesh: m });
    }
  }
  for (let i = coinsArr.length - 1; i >= 0; i--) {
    const c = coinsArr[i].mesh;
    c.rotation.y += 4 * dt;
    if (Math.abs(c.position.z - cz) < 2.5 && Math.abs(c.position.x - P.x) < 4.6 && Math.abs(c.position.y - P.y) < 5) { coins++; sfx.coin(); scene.remove(c); coinsArr.splice(i, 1); }
    else if (c.position.z > cz + 15) { scene.remove(c); coinsArr.splice(i, 1); }
  }

  // ---- anúncio aleatório (só em momentos seguros) ----
  adT -= dt;
  if (adT <= 0 && !pu && !intro && !warn && !missile && !finishing && rem > 400 && !secretBusy()) { pauseForAd(); return; }

  // ---- arma + alunos (fase 2) ----
  if (LV.enemy && mode === 'car' && !pu) {
    gunCd -= dt;
    if (reloading && gunCd <= 0) { reloading = false; ammo = MAG; }
    if (keys[' '] && gunCd <= 0 && !finishing) shoot();
    hud.ammo.classList.remove('hidden');
    hud.ammo.textContent = reloading
      ? `Recarregando... ${Math.max(0, gunCd).toFixed(1)}s`
      : `Munição: ${ammo}/${MAG}` + (gunCd > 0 ? `  ·  ${gunCd.toFixed(1)}s` : '');
    hud.ammo.classList.toggle('empty', reloading);
    if (gunFlash > 0) gunFlash -= dt;
    gun.userData.flash.visible = gunFlash > 0;
    if (!finishing && rem > 200 && (nextEnemy -= dt) <= 0) { if (enemies.length < 4) spawnEnemy(); nextEnemy = rnd(...LV.enemy); }
    updateBullets(dt);
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i], p = e.mesh.position;
      const dx = P.x - p.x, dy = 1.0 - p.y, dz = cz - p.z;
      const d = Math.hypot(dx, dy, dz) || 1;
      if (d < 2.3 && invuln <= 0) return explode(P.x, P.y, cz);
      p.x += (dx / d) * e.v * dt; p.y += (dy / d) * e.v * dt; p.z += (dz / d) * e.v * dt;
      if (p.z > cz + 12) { scene.remove(e.mesh); enemies.splice(i, 1); }
    }
  }
  if (LV.plane && !curWorld) updateWaterCrocs(dt);
  updateParticles(dt);

  // ---- HUD ----
  hud.speed.textContent = Math.round(speed * 3.6 * 1.5) + ' km/h' + (coins ? `  ·  ${coins} moedas` : '');
  hud.bar.style.width = Math.max(0, Math.min(1, -cz / (FINISH + 16))) * 100 + '%';
  hud.dist.textContent = Math.max(0, (FINISH + 16 + cz) / 1000).toFixed(1) + ' km';
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.v.y -= (p.g ?? 20) * dt;
    p.mesh.position.addScaledVector(p.v, dt);
    p.mesh.scale.multiplyScalar(Math.max(0, 1 - dt * 1.2));
    if (p.life <= 0) { scene.remove(p.mesh); particles.splice(i, 1); }
  }
  if (flash) flash.intensity *= 0.9;
}

/* ================= CHEFÃO (FASE 5) ================= */
// Fluxo: fase 4 chega em casa -> avião inimigo bate na casa -> Leo e Henrique saem, ficam brancos, crescem e viram horizonte
// -> luta (arma roxa + rampa + mira em infinito, 5 acertos) -> eles ficam vermelhos, encolhem e explodem -> casa real dourada -> fim.
// A fase 5 escolhida no menu começa igual ao fim da fase 4 (avião pousando) e segue o mesmo caminho.
const BOSS_HITS = 5, AIM_R = 65;
/* ===== AJUSTE AQUI: raridade da arma e da rampa (tempos em segundos) ===== */
const GUN_FIRST = [10, 20];        // quando aparece a PRIMEIRA arma (contando depois dos 2,5s iniciais)
const GUN_AFTER_USE = [22, 30];    // espera para a próxima arma depois de acertar, errar ou cair sem atirar
const GUN_MISSED = [10, 30];       // espera se você deixar a arma passar sem pegar
const RAMP_CHANCE = 0.5;           // chance (0 a 1) da rampa aparecer a cada sorteio depois de pegar a arma
const RAMP_REROLL = [5, 8];        // de quanto em quanto tempo sorteia a rampa de novo se não deu sorte
/* para deixar a arma MAIS rara: aumente os números de GUN_*; para ela vir mais: diminua */
const fadeEl = document.getElementById('fade'), tintEl = document.getElementById('redtint');
const aimEl = document.getElementById('aim'), aimA = aimEl.querySelector('.a'), aimB = aimEl.querySelector('.b');
let boss = null, bossReached = false, bossMusic = null, curMusic = null;
const canHurt = () => invuln <= 0 && !(boss && boss.air);

/* ===== AJUSTE AQUI: super escudo (tempos em segundos) ===== */
const SHIELD_HITS = 2;               // quantas batidas o escudo aguenta antes de explodir
const SHIELD_FIRST = [6, 12];        // quando aparece o PRIMEIRO escudo
const SHIELD_AFTER = [20, 30];       // espera para o próximo depois que o escudo explode
const SHIELD_MISSED = [8, 16];       // espera se você deixar o escudo passar sem pegar
const SHIELD_BLAST_R = 110;          // raio da explosão: tudo dentro dele morre

/* ===== RADAR (GPS): jacarés = linhas verdes, galinhas/capivaras que vão cair = pontos azuis ===== */
const RADAR = { w: 170, h: 230, ahead: 170, behind: 14, side: 14 };   // tamanho em px; alcance em metros (frente/trás/lados)
const radarEl = document.createElement('canvas');
const rdpr = Math.min(2, window.devicePixelRatio || 1);
radarEl.width = RADAR.w * rdpr; radarEl.height = RADAR.h * rdpr;
Object.assign(radarEl.style, {
  position: 'fixed', left: '14px', bottom: '14px',                     // canto: troque left/bottom por right/top se quiser em outro lugar
  width: RADAR.w + 'px', height: RADAR.h + 'px', zIndex: '6', pointerEvents: 'none', display: 'none',
  borderRadius: '16px', border: '2px solid rgba(60,255,120,.55)', boxShadow: '0 0 16px rgba(0,0,0,.6)',
});
document.body.appendChild(radarEl);
const rctx = radarEl.getContext('2d');
let radarOn = false;
function setRadar(on) { if (on === radarOn) return; radarOn = on; radarEl.style.display = on ? 'block' : 'none'; }
function drawRadar() {
  const b = boss, P = carObj.position, g = rctx, W = RADAR.w, H = RADAR.h;
  setRadar(true);
  g.setTransform(rdpr, 0, 0, rdpr, 0, 0);
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(4,16,10,0.8)'; g.fillRect(0, 0, W, H);
  const sx = W / (RADAR.side * 2), carY = H - 26, sy = (carY - 12) / RADAR.ahead;
  const X = (x) => W / 2 + x * sx, Y = (z) => carY - (cz - z) * sy;
  // pista (3 faixas) e faixas tracejadas que rolam com o carro
  g.fillStyle = 'rgba(70,110,85,0.28)'; g.fillRect(X(-5.1), 0, X(5.1) - X(-5.1), H);
  g.strokeStyle = 'rgba(160,230,190,0.55)'; g.lineWidth = 1.5; g.setLineDash([7, 9]); g.lineDashOffset = (cz * sy) % 16;
  for (const lx of [-1.7, 1.7]) { g.beginPath(); g.moveTo(X(lx), 0); g.lineTo(X(lx), H); g.stroke(); }
  g.setLineDash([]);
  g.strokeStyle = 'rgba(160,230,190,0.9)'; g.lineWidth = 2;
  for (const lx of [-5.1, 5.1]) { g.beginPath(); g.moveTo(X(lx), 0); g.lineTo(X(lx), H); g.stroke(); }
  // varredura de GPS
  const sw = carY - ((waveT * 0.7) % 1) * (carY - 12);
  g.fillStyle = 'rgba(60,255,120,0.12)'; g.fillRect(0, sw - 2, W, 4);
  // jacarés: linha verde (do tamanho do jacaré). Se ainda está fora do radar pelo lado, aparece um pedaço na borda.
  const R = crocReach();
  g.lineCap = 'round'; g.lineWidth = 5; g.strokeStyle = '#2dff6a'; g.shadowColor = '#2dff6a'; g.shadowBlur = 8;
  for (const c of b.crocs) {
    if (c.z < cz - RADAR.ahead || c.z > cz + RADAR.behind) continue;
    let lo = Math.max(-RADAR.side, c.x - R), hi = Math.min(RADAR.side, c.x + R);
    if (c.x - R >= RADAR.side) { lo = RADAR.side - 2.5; hi = RADAR.side; }
    else if (c.x + R <= -RADAR.side) { lo = -RADAR.side; hi = -RADAR.side + 2.5; }
    g.beginPath(); g.moveTo(X(lo), Y(c.z)); g.lineTo(X(hi), Y(c.z)); g.stroke();
  }
  // galinhas/capivaras que vão cair: ponto azul no lugar da queda, com anel que fecha até o impacto
  g.shadowColor = '#3aa0ff'; g.fillStyle = '#3aa0ff'; g.strokeStyle = '#8fd0ff'; g.lineWidth = 2;
  for (const bd of b.birds) {
    const f = bd.fall;
    if (!f || Math.abs(f.tx) > RADAR.side || f.tz < cz - RADAR.ahead || f.tz > cz + RADAR.behind) continue;
    const u = Math.min(1, f.t / f.T), x = X(f.tx), y = Y(f.tz);
    g.beginPath(); g.arc(x, y, 4.5, 0, 6.283); g.fill();
    g.beginPath(); g.arc(x, y, 5 + (1 - u) * 11, 0, 6.283); g.stroke();
  }
  g.shadowBlur = 0;
  // seu carro
  g.fillStyle = b.shield > 0 ? '#d9a0ff' : '#ffffff';
  g.beginPath(); g.moveTo(X(P.x), carY - 9); g.lineTo(X(P.x) - 6, carY + 7); g.lineTo(X(P.x) + 6, carY + 7); g.closePath(); g.fill();
  g.fillStyle = 'rgba(120,255,170,0.9)'; g.font = 'bold 10px sans-serif'; g.fillText('RADAR', 8, 14);
}

/* ===== SUPER ESCUDO ===== */
function makeShieldItem() {                          // esfera azul com gaiola: aparece no corredor guardado por placas, igual à arma
  const g = new THREE.Group(), inner = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 12), new THREE.MeshBasicMaterial({ color: 0x2f9bff, transparent: true, opacity: 0.45, depthWrite: false, fog: false }));
  const cage = new THREE.Mesh(new THREE.IcosahedronGeometry(1.75, 1), new THREE.MeshBasicMaterial({ color: 0xbfe8ff, wireframe: true, fog: false }));
  const aura = glowSprite('60,170,255', 9, 0.9), core = glowSprite('190,235,255', 4, 1);
  inner.add(ball, cage, aura, core);
  g.add(inner);
  return { mesh: g, inner, aura, cage };
}
function makeShieldAura() {                          // "filtro roxo de poderoso" em volta do carro
  const g = new THREE.Group();
  const shell = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ color: 0xa040ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  shell.scale.set(2.1, 1.7, 3.3); shell.position.y = 1.0;
  const rim = new THREE.Mesh(shell.geometry, new THREE.MeshBasicMaterial({ color: 0xc880ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide, fog: false }));
  rim.scale.copy(shell.scale).multiplyScalar(1.05); rim.position.copy(shell.position);
  const glow = glowSprite('180,70,255', 8, 0.6); glow.position.y = 1.2;
  g.add(shell, rim, glow);
  g.userData = { shell, rim, glow };
  return g;
}
function spawnShieldItem() {
  const b = boss, z = cz - 175, l = Math.floor(Math.random() * 3), others = new Set([0, 1, 2].filter((q) => q !== l));
  if (!canPlace(z, others)) return false;
  const it = makeShieldItem(), x = LANES[l];
  it.mesh.position.set(x, 0, z);
  scene.add(it.mesh);
  b.shItem = Object.assign(it, { x, z, t: 0 });
  others.forEach((ln) => {
    const g = makeSign(), zz = z + rnd(0, 3);
    g.position.set(LANES[ln], 0, zz);
    scene.add(g);
    b.signs.push({ mesh: g, x: LANES[ln], z: zz });
  });
  addBand(z, others);
  return true;
}
function updShieldItem(dt, P) {
  const b = boss, it = b.shItem;
  if (!it) return;
  it.t += dt;
  it.inner.rotation.y += 2 * dt; it.cage.rotation.x += 1.3 * dt;
  it.inner.position.y = 1.9 + Math.sin(it.t * 3) * 0.3;
  it.aura.scale.setScalar(9 + Math.sin(it.t * 6) * 1.3);
  if (Math.random() < dt * 14) burst(it.x + rnd(-1, 1), 1.2, it.z + rnd(-1, 1), [0x37b6ff, 0xb8ecff], 1, -4);
  if (Math.abs(it.z - cz) < 2.8 && Math.abs(it.x - P.x) < 2.5) {
    scene.remove(it.mesh); b.shItem = null;
    b.shield = SHIELD_HITS;
    sfx.power(); pulseWhite(0.35, 300);
    say('SUPER ESCUDO! Aguenta 2 batidas. Na segunda ele explode e mata tudo em volta!', 4200);
  } else if (it.z > cz + 15) { scene.remove(it.mesh); b.shItem = null; b.tShield = rnd(...SHIELD_MISSED); }
}
function hitShield() {                               // chamado por explode(): o escudo toma o dano no lugar do carro
  const b = boss, P = carObj.position;
  b.shield--;
  invuln = Math.max(invuln, 1.6);
  b.zones = b.zones.filter((zn) => Math.hypot(P.x - zn.x, cz - zn.z) >= zn.r + 2);   // fogo/destroço em cima de você some
  if (b.shield > 0) {
    sfx.crate(); shake = Math.max(shake, 0.9); pulseWhite(0.25, 250);
    burst(P.x, 1.5, cz, [0xaa44ff, 0xdd99ff, 0xffffff], 30, 6);
    say('O ESCUDO RACHOU! Mais uma batida e ele explode.', 2600);
  } else shieldBurst();
  return true;
}
function shieldBurst() {                             // o escudo explode inteiro: todo inimigo em volta morre e o escudo some
  const b = boss, P = carObj.position;
  const near = (x, z) => Math.hypot(x - P.x, z - cz) < SHIELD_BLAST_R;
  const pop = (x, y, z) => burst(x, y, z, [0xaa44ff, 0xdd99ff, 0xffffff, 0xff9900, 0x2dff6a], 16, 8);
  for (let i = b.crocs.length - 1; i >= 0; i--) { const c = b.crocs[i]; if (near(c.x, c.z)) { pop(c.x, 1, c.z); scene.remove(c.mesh); b.crocs.splice(i, 1); } }
  for (let i = b.strikes.length - 1; i >= 0; i--) { const s = b.strikes[i]; if (near(s.x, s.z)) { pop(s.mesh.position.x, s.mesh.position.y, s.mesh.position.z); scene.remove(s.mesh, s.ret); s.w.remove(); b.strikes.splice(i, 1); } }
  for (let i = b.signs.length - 1; i >= 0; i--) { const s = b.signs[i]; if (near(s.x, s.z)) { pop(s.x, 1.2, s.z); scene.remove(s.mesh); b.signs.splice(i, 1); } }
  for (const bd of b.birds) { const q = bd.mesh.position; if (near(q.x, q.z)) { pop(q.x, q.y, q.z); resetBird(bd, false); } }
  if (b.pe && near(0, b.pe.root.position.z)) { const q = b.pe.root.position; pop(q.x, q.y, q.z); scene.remove(b.pe.root, b.pe.sh); b.pe.w.remove(); b.pe = null; }
  blast(P.x, 0.5, cz, 1.8);
  burst(P.x, 1.5, cz, [0xaa44ff, 0xdd99ff, 0xffffff], 80, 4);
  const ring = glowSprite('190,90,255', 10, 0.95);   // onda roxa que cresce a partir do carro
  ring.position.set(P.x, 1.5, cz);
  scene.add(ring);
  b.fx.push({ t: 0, z: cz, objs: [ring], step: (f) => { ring.scale.setScalar(10 + f.t * 220); ring.material.opacity = Math.max(0, 0.95 - f.t * 1.4); return f.t < 0.7; } });
  pulseWhite(0.7, 500);
  b.shield = 0;
  if (b.shAura) b.shAura.visible = false;
  b.tShield = rnd(...SHIELD_AFTER);
  say('O ESCUDO EXPLODIU! Tudo em volta foi destruído.', 3200);
}

/* ===== RELÓGIO: PARA O TEMPO ===== */
/* ===== AJUSTE AQUI: relógio que para o tempo (tempos em segundos) ===== */
const TIME_FIRST = [14, 24];       // quando aparece o PRIMEIRO relógio
const TIME_AFTER = [28, 40];       // espera para o próximo depois que o tempo volta ao normal
const TIME_MISSED = [10, 20];      // espera se você deixar o relógio passar sem pegar
const TIME_DUR = 8;                // quantos segundos (reais) o tempo fica parado
const TIME_WORLD = 0.18;           // velocidade dos inimigos que já vinham (1 = normal, 0 = congelados)
const TIME_CAR = 0.6;              // velocidade do seu carro (1 = normal; igual a TIME_WORLD = tudo na mesma câmera lenta)
const TIME_SOUND = 0.55;           // velocidade da música e dos sons (menor = mais grave e mais lento)
let tsW = 1, tsC = 1;              // escalas de tempo atuais: mundo / seu carro
let tmUsed = false, tmDirty = false, carMats = null;
const TIME_BLUE = new THREE.Color(0x2f7bff), TIME_GLOW = new THREE.Color(0x0a3a9a);
const timeEl = document.createElement('div');        // filtro azul na tela
Object.assign(timeEl.style, {
  position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '4', opacity: '0',
  background: 'radial-gradient(ellipse at center, rgba(40,120,255,0.08) 0%, rgba(20,70,220,0.36) 100%)',
  backdropFilter: 'saturate(0.6)', webkitBackdropFilter: 'saturate(0.6)',
});
document.body.appendChild(timeEl);

function makeClockItem() {                           // relógio azul: nasce no corredor guardado por placas, igual à arma e ao escudo
  const g = new THREE.Group(), inner = new THREE.Group();
  const face = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.3, 28), new THREE.MeshBasicMaterial({ color: 0xeaf6ff, fog: false }));
  face.rotation.x = Math.PI / 2;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.2, 10, 32), new THREE.MeshBasicMaterial({ color: 0x1f7bff, fog: false }));
  const dark = new THREE.MeshBasicMaterial({ color: 0x14306e, fog: false });
  const mark = (a) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.1), dark); m.position.set(Math.sin(a) * 1.15, Math.cos(a) * 1.15, 0.2); m.rotation.z = -a; return m; };
  const hand = (len, w) => { const p = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.1), dark); m.position.y = len / 2 - 0.1; p.position.z = 0.24; p.add(m); return p; };
  const hand1 = hand(1.15, 0.1), hand2 = hand(0.8, 0.16);
  const aura = glowSprite('60,150,255', 9, 0.9), core = glowSprite('190,225,255', 4, 0.8);
  inner.add(face, rim, mark(0), mark(Math.PI / 2), mark(Math.PI), mark(-Math.PI / 2), hand1, hand2, aura, core);
  g.add(inner);
  return { mesh: g, inner, aura, hand1, hand2 };
}
function spawnClockItem() {
  const b = boss, z = cz - 175, l = Math.floor(Math.random() * 3), others = new Set([0, 1, 2].filter((q) => q !== l));
  if (!canPlace(z, others)) return false;
  const it = makeClockItem(), x = LANES[l];
  it.mesh.position.set(x, 0, z);
  scene.add(it.mesh);
  b.tmItem = Object.assign(it, { x, z, t: 0 });
  others.forEach((ln) => {
    const g = makeSign(), zz = z + rnd(0, 3);
    g.position.set(LANES[ln], 0, zz);
    scene.add(g);
    b.signs.push({ mesh: g, x: LANES[ln], z: zz });
  });
  addBand(z, others);
  return true;
}
function updTimeItem(dt, P) {
  const b = boss, it = b.tmItem;
  if (!it) return;
  it.t += dt;
  it.inner.rotation.y = Math.sin(it.t * 1.6) * 0.7;  // balança sem virar de costas (os ponteiros ficam só na frente)
  it.inner.position.y = 1.9 + Math.sin(it.t * 3) * 0.3;
  it.hand1.rotation.z -= 6 * dt; it.hand2.rotation.z -= 0.5 * dt;
  it.aura.scale.setScalar(9 + Math.sin(it.t * 6) * 1.3);
  if (Math.random() < dt * 14) burst(it.x + rnd(-1, 1), 1.2, it.z + rnd(-1, 1), [0x37b6ff, 0xeaf6ff], 1, -4);
  if (Math.abs(it.z - cz) < 2.8 && Math.abs(it.x - P.x) < 2.5) {
    scene.remove(it.mesh); b.tmItem = null;
    startTimeStop();
  } else if (it.z > cz + 15) { scene.remove(it.mesh); b.tmItem = null; b.tTime = rnd(...TIME_MISSED); }
}
function startTimeStop() {
  const b = boss, tm = b.tm;
  tm.on = true; tm.left = TIME_DUR; tm.tickT = 0; tm.alt = false;
  tmUsed = tmDirty = true;
  routeMusic(bossMusic);
  sfx.timeStop();
  setFade('#8fc4ff', 0.55, 0); setTimeout(() => setFade('#8fc4ff', 0, 450), 70);
  say(`O TEMPO PAROU! ${TIME_DUR}s: nada novo cai e tudo fica lento.`, 3600);
}
function endTimeStop() {
  const b = boss;
  b.tm.on = false;
  b.tTime = rnd(...TIME_AFTER);
  sfx.timeEnd();
  say('O tempo voltou ao normal!', 2200);
}
function updTime(dt) {                               // dt REAL (o relógio conta em segundos de verdade)
  const b = boss, tm = b.tm;
  if (tm.on) {
    tm.left -= dt;
    if (tm.left <= 0) endTimeStop();
    else if ((tm.tickT -= dt) <= 0) { tm.tickT = tm.left < 2 ? 0.25 : 0.5; clockTick(tm.alt = !tm.alt); }   // tic-tac, mais rápido no fim
  }
  if (!tmDirty) return;
  tm.f += ((tm.on ? 1 : 0) - tm.f) * (1 - Math.exp(-(tm.on ? 6 : 3.5) * dt));   // f: 0 = normal, 1 = tempo parado (entra e sai suave)
  if (!tm.on && tm.f < 0.01) { tm.f = 0; tmDirty = false; }
  setTimeLook(tm.f);
}
function tintCar(k) {                                // carro azul (clona os materiais do carro para não pintar os carros que caem do céu)
  if (!carModel || (!carMats && k === 0)) return;
  if (!carMats) {
    carMats = [];
    carModel.traverse((m) => {
      if (!m.isMesh) return;
      const arr = [].concat(m.material).map((mt) => { const c = mt.clone(); carMats.push({ mt: c, base: c.color ? c.color.clone() : null, em: c.emissive ? c.emissive.clone() : null }); return c; });
      m.material = Array.isArray(m.material) ? arr : arr[0];
    });
  }
  for (const o of carMats) {
    if (o.base) o.mt.color.copy(o.base).lerp(TIME_BLUE, 0.8 * k);
    if (o.em) o.mt.emissive.copy(o.em).lerp(TIME_GLOW, 0.7 * k);
  }
}
function setTimeLook(f) {                            // aplica tudo de uma vez: velocidades, som, reverb, filtro azul e carro azul
  tsW = 1 + (TIME_WORLD - 1) * f;
  tsC = 1 + (TIME_CAR - 1) * f;
  arate = 1 + (TIME_SOUND - 1) * f;
  if (bossMusic) {
    bossMusic.playbackRate = arate;
    bossMusic.preservesPitch = bossMusic.mozPreservesPitch = bossMusic.webkitPreservesPitch = f < 0.01;   // com o tempo parado o tom cai junto
  }
  if (sfxBus) {
    sfxBus.wet.gain.value = 0.9 * f;                 // reverb
    sfxBus.dry.gain.value = 1 - 0.35 * f;
    sfxBus.lp.frequency.value = 18000 * Math.pow(0.1, f);   // abafa os agudos
  }
  timeEl.style.opacity = f;
  tintCar(f);
  const a = boss && boss.tmAura;
  if (a) { a.visible = f > 0.02; a.material.opacity = 0.85 * f; a.scale.setScalar(6 + Math.sin(waveT * 5) * 0.6); }
}
function timeReset() {                               // morreu / acabou a luta: tudo volta ao normal na hora
  if (!tmUsed) return;
  if (boss) { boss.tm.on = false; boss.tm.f = 0; }
  tmDirty = false;
  setTimeLook(0);
}

const worldMusics = {};
function worldMusic(w) {                              // cria a música do mundo na primeira vez (arquivo opcional: se não existir, fica sem música)
  if (!worldMusics[w.id]) { const a = new Audio(w.music); a.loop = true; a.volume = w.musicVolume ?? 0.55; worldMusics[w.id] = a; }
  return worldMusics[w.id];
}
function setMusic(t) {
  if (curMusic && curMusic !== t) curMusic.pause();
  curMusic = t;
  if (t) { t.currentTime = 0; t.play().catch(() => {}); }
}

/* ===== música de espera: toca waiting.mp3 enquanto QUALQUER anúncio estiver na tela e depois volta ao som normal ===== */
const waitingMusic = new Audio('waiting.mp3');
waitingMusic.loop = true;
waitingMusic.volume = 0.6;
(() => {
  const adEl = document.getElementById('ad');
  if (!adEl) return;
  let showing = !adEl.classList.contains('hidden');
  new MutationObserver(() => {
    const now = !adEl.classList.contains('hidden');
    if (now === showing) return;
    showing = now;
    if (now) {                                       // anúncio apareceu: pausa a música da fase e toca a de espera
      if (curMusic) curMusic.pause();
      waitingMusic.currentTime = 0;
      waitingMusic.play().catch(() => {});
    } else {                                         // anúncio acabou/foi pulado: a música da fase volta pelo resume()/revive()/start()
      waitingMusic.pause();
    }
  }).observe(adEl, { attributes: true, attributeFilter: ['class'] });
})();
const setTint = (on) => tintEl.classList.toggle('on', on);
function setFade(color, op, ms = 0) {              // tela branca/preta por cima do jogo
  fadeEl.style.transition = ms ? `opacity ${ms}ms linear` : 'none';
  fadeEl.style.background = color;
  fadeEl.style.opacity = op;
}
const pulseWhite = (op, ms) => { setFade('#fff', op, 0); setTimeout(() => setFade('#fff', 0, ms), 70); };

/* ---------- utilidades visuais ---------- */
const glowCache = {};
function glowTex(c) {
  if (glowCache[c]) return glowCache[c];
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, `rgba(${c},1)`); gr.addColorStop(0.35, `rgba(${c},0.45)`); gr.addColorStop(1, `rgba(${c},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return (glowCache[c] = new THREE.CanvasTexture(cv));
}
function glowSprite(c, size, op = 1) {              // brilho aditivo (aura da arma, casa dourada, explosão distante)
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(c), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: op }));
  s.scale.set(size, size, 1);
  return s;
}


function playDeep(nm) {                              // voz grave do Leo/Henrique (velocidade baixa sem manter o tom)
  const a = students[nm].audio;
  if (!a) { sfx.growl(); return; }
  a.currentTime = 0; a.volume = 1; a.playbackRate = 0.55;
  a.preservesPitch = a.mozPreservesPitch = a.webkitPreservesPitch = false;
  a.play().catch(() => {});
}

let shadowTexCache = null;
function planeShadowTex() {                          // silhueta do avião vista de cima (nariz para baixo = +Z)
  if (shadowTexCache) return shadowTexCache;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.filter = 'blur(2px)';
  g.fillStyle = '#000';
  g.beginPath(); g.ellipse(128, 128, 12, 108, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(128, 120); g.lineTo(252, 70); g.lineTo(252, 92); g.lineTo(128, 164); g.lineTo(4, 92); g.lineTo(4, 70); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(128, 44); g.lineTo(190, 16); g.lineTo(190, 30); g.lineTo(128, 66); g.lineTo(66, 30); g.lineTo(66, 16); g.closePath(); g.fill();
  return (shadowTexCache = new THREE.CanvasTexture(cv));
}

function makeReticle() {                             // mira vermelha na pista: onde o carro/barco vai cair
  const mat = new THREE.MeshBasicMaterial({ color: 0xff2a1f, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
  const g = new THREE.Group();
  const l1 = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 0.28), mat), l2 = l1.clone();
  l2.rotation.z = Math.PI / 2;
  g.add(
    new THREE.Mesh(new THREE.RingGeometry(2.7, 3.2, 40), mat),
    new THREE.Mesh(new THREE.RingGeometry(1.0, 1.25, 28), mat),
    new THREE.Mesh(new THREE.CircleGeometry(3.2, 32), new THREE.MeshBasicMaterial({ color: 0xff2a1f, transparent: true, opacity: 0.18, depthWrite: false })),
    l1, l2,
  );
  g.rotation.x = -Math.PI / 2;
  const root = new THREE.Group();
  root.add(g);
  return root;
}

function makeRamp() {                                // cunha amarela: o carro sobe para -Z
  const L = 9, H = 2.2, W = 3.0;
  const sh = new THREE.Shape();
  sh.moveTo(0, 0); sh.lineTo(L, 0); sh.lineTo(L, H); sh.lineTo(0, 0);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: W, bevelEnabled: false });
  geo.translate(-L / 2, 0, -W / 2);
  geo.rotateY(Math.PI / 2);
  const m = new THREE.Mesh(geo, [
    new THREE.MeshLambertMaterial({ color: 0x2a2a2e }),
    new THREE.MeshLambertMaterial({ color: 0xffcc00, emissive: 0x553300 }),
  ]);
  const g = new THREE.Group();
  g.add(m);
  return g;
}

const adTex = [];
function getAdTex() {                                // as propagandas viram placas na pista
  const i = 1 + Math.floor(Math.random() * AD_IMAGES);
  if (!adTex[i]) { const t = texLoader.load(`ads/${i}.webp`); t.colorSpace = THREE.SRGBColorSpace; adTex[i] = t; }
  return adTex[i];
}
const AD_IMAGES = 7;
function makeSign() {
  const dark = new THREE.MeshLambertMaterial({ color: 0x33343a });
  const g = new THREE.Group();
  const board = new THREE.Mesh(new THREE.BoxGeometry(3.1, 2.3, 0.18), [dark, dark, dark, dark, new THREE.MeshBasicMaterial({ map: getAdTex() }), dark]);
  board.position.set(0, 2.55, 0);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(3.3, 2.5, 0.12), new THREE.MeshLambertMaterial({ color: 0xffd21f, emissive: 0x443300 }));
  frame.position.set(0, 2.55, -0.08);
  g.add(board, frame);
  [-1.2, 1.2].forEach((x) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.5, 8), dark);
    p.position.set(x, 0.75, 0);
    g.add(p);
  });
  return g;
}

function makeGunItem() {                             // arma cinza com aura roxa
  const g = new THREE.Group(), inner = new THREE.Group();
  const gm = buildGun();
  gm.visible = true; gm.position.set(0, 0, 0); gm.scale.setScalar(1.9);
  gm.traverse((c) => { if (c.isMesh && !c.material.isMeshBasicMaterial) c.material = new THREE.MeshLambertMaterial({ color: 0xa4a7b2, emissive: 0x2a0a55 }); });
  const aura = glowSprite('170,60,255', 9, 0.9), core = glowSprite('215,160,255', 4, 1);
  inner.add(gm, aura, core);
  g.add(inner);
  return { mesh: g, inner, aura };
}

function placeWarn(w, x, y, z) {                     // o "!" na tela segue um ponto do mundo
  const v = new THREE.Vector3(x, y, z).project(camera);
  if (v.z > 1) { w.style.display = 'none'; return; }
  w.style.display = '';
  w.style.left = ((v.x + 1) / 2) * innerWidth + 'px';
  w.style.top = ((1 - v.y) / 2) * innerHeight + 'px';
}
function newWarn(ch = '!', col = '') {
  const w = document.createElement('div');
  w.className = 'bwarn'; w.textContent = ch;
  if (col) { w.style.color = col; w.style.textShadow = `4px 4px 0 #000, -3px -3px 0 #fff3, 0 0 24px ${col}`; }
  document.body.appendChild(w);
  return w;
}

/* ---------- Leo e Henrique: sprites que ficam brancos/vermelhos ---------- */
function makeBossStudent(nm, w) {
  const m = makeStudent(nm, w);
  const u = { uWhite: { value: 0 }, uRed: { value: 0 } };
  m.material.fog = false;
  m.material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = 'uniform float uWhite;\nuniform float uRed;\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
      '#include <opaque_fragment>\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 0.1, 0.06), uRed * 0.85);\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0), uWhite);');
  };
  m.userData.u = u; m.userData.w = m.scale.x; m.userData.h = m.scale.y;
  return m;
}
function buildBossStudents() {
  return [['leonardo', -1], ['henrique', 1]].map(([nm, side]) => ({ nm, side, m: makeBossStudent(nm, 5.2), k: 1, trem: 0, talk: 0, red: 0 }));
}


function clearAll() { clearWorld(); clearBoss(); clearPortal(); DB.clear(); }

/* ---------- cena: avião inimigo bate na casa ---------- */
function startBossCut() {
  outro = null; level = 5;                           // a partir daqui é a fase 5 (tentar de novo volta para o chefão)
  stopEngine();
  setMusic(bossMusic);
  const hz = houseObj.position.z;
  const root = new THREE.Group(), fl = makeFire(3.4, 0.75);
  root.add(templates.plane.clone(true));
  fl.position.set(0, 0.9, new THREE.Box3().setFromObject(templates.plane).getSize(new THREE.Vector3()).z / 2);
  root.add(fl);
  root.rotation.y = Math.PI;                         // vem da outra direção: nariz para +Z
  root.position.set(0, 73, hz - 308);
  scene.add(root);
  boss = newBoss();
  Object.assign(boss, { hz, plane: root, fire: fl });
  setEngine('turbine'); if (eng) eng.update(120);
  sfx.whoosh();
  say('O que é aquilo?!', 3000);
}

function updateCut(dt) {
  const b = boss;
  b.t += dt;
  speed = 0;
  hud.speed.textContent = '0 km/h';
  updateWaterCrocs(dt);
  updateParticles(dt);
  if (b.ph === 'dive') {
    const u = Math.min(1, b.t / 3.6);
    b.plane.position.set(0, 3.5 + 70 * Math.pow(1 - u, 2.2), b.hz - 8 - 300 * (1 - u));
    b.plane.rotation.x = 0.3 * (1 - u);
    b.fire.scale.z = 0.7 + Math.random() * 0.8;
    if (eng) eng.update(60 + u * 140);
    shake = Math.max(shake, u * 0.5);
    if (u >= 1) {                                    // BOOM: a casa explode
      stopEngine();
      houseObj.visible = false;
      blast(0, 4, b.hz, 2.6);
      pulseWhite(0.85, 500);
      shake = 2.2;
      b.ph = 'burn'; b.t = 0;
    }
  } else if (b.ph === 'burn') {                      // avião parado nos destroços, pegando fogo
    b.plane.position.set(0, 2.4, b.hz - 7);
    b.plane.rotation.x = 0.35;
    b.fire.scale.z = 0.7 + Math.random() * 0.8;
    if (Math.random() < 0.8) burst(rnd(-4, 4), rnd(1, 5), b.hz + rnd(-9, 3), [0xff5a1a, 0xffdd33, 0x333333], 2, -3);
    shake = Math.max(shake, 0.35);
    if (b.t >= 1.7) {                                // o avião explode também e saem os dois alunos
      blast(0, 3, b.hz - 7, 3.4);
      pulseWhite(0.9, 700);
      scene.remove(b.plane);
      b.ph = 'emerge'; b.t = 0;
      b.stu = buildBossStudents();
      b.stu.forEach((s) => { scene.add(s.m); playStudent(s.nm); });
    }
  } else if (b.ph === 'emerge') {
    const e = Math.min(1, b.t / 1.4);
    for (const s of b.stu) {
      const { w, h } = s.m.userData;
      s.m.scale.set(w, h, 1);
      s.m.position.set(s.side * 5.5, -h * (1 - e) + h / 2, b.hz + 4);
    }
    shake = Math.max(shake, 0.3 * (1 - e));
    if (b.t >= 2.6) { b.ph = 'white'; b.t = 0; }
  } else if (b.ph === 'white') {                     // vão ficando brancos, tremem, crescem e deixam tudo branco
    const k = Math.min(1, b.t / 7.5), grow = 1 + Math.pow(k, 3) * 46;
    for (const s of b.stu) {
      const { w, h } = s.m.userData, tr = (0.12 + k * 1.1) * Math.sqrt(grow);
      s.m.userData.u.uWhite.value = Math.min(1, k * 1.35);
      s.m.scale.set(w * grow, h * grow, 1);
      s.m.position.set(s.side * 5.5 * (1 + k * 2) + rnd(-1, 1) * tr, (h * grow) / 2 + rnd(-1, 1) * tr * 0.4, b.hz + 4);
    }
    shake = 0.25 + k * 1.3;
    setFade('#fff', Math.min(1, Math.pow(k, 1.5) * 1.08), 0);
    if (Math.random() < dt * 0.9) sfx.growl();
    if (k >= 1) enterFight();                        // tela toda branca: troca o mundo e as imagens vão para o horizonte
  }
}

/* ---------- a luta ---------- */

function updateBoss(dt) {
  const st = boss.stage;
  if (st === 'cut') updateCut(dt);
  else if (st === 'fight') updateFight(dt);
  else if (st === 'defeat') updateDefeat(dt);
  else updateFinale(dt);
}

/* ---- fumaça de pneu e som de drift (curvas e freadas no chefão) ---- */
function skidSound() {
  const b = boss;
  if (!b || b.skidT > 0) return;
  b.skidT = 0.4;
  sfx.skid();
}
function tireSmoke(dt, rate) {
  const b = boss, P = carObj.position;
  b.smokeAcc += dt * rate;
  while (b.smokeAcc >= 1) {
    b.smokeAcc -= 1;
    const side = Math.random() < 0.5 ? -1 : 1;
    puff(P.x + side * 0.95 + rnd(-0.2, 0.2), 0.3, cz + 1.7, Math.random() < 0.25 ? 0x8a8a8a : 0xe6e6e6, rnd(0.8, 1.5), rnd(0.7, 1.2), rnd(0.8, 2), 0.7, -0.3);
  }
}
function driveCar(dt) {
  const P = carObj.position, b = boss;
  const fight = !!b && b.stage === 'fight';
  if (fight && b.skidT > 0) b.skidT -= dt;
  if (!(b && b.air)) {
    const accel = keys['w'] || keys['arrowup'], brake = keys['s'] || keys['arrowdown'];
    const held = fight && b.stopUntil > b.t;                                  // fogo na pista: dá para ficar parado até apagar
    const hard = fight && ((b.pe && b.pe.kind === 'fast') || held);           // avião amarelo: freio forte, até parar
    const slowEv = fight && b.pe && b.pe.kind === 'slow';                     // avião azul: frear não adianta, tem que acelerar
    const prev = speed;
    if (accel) speed += 14 * dt;
    else if (brake) speed = hard ? speed - 70 * dt : slowEv ? Math.max(speed - 24 * dt, Math.min(speed, 42)) : speed - 24 * dt;
    else if (held && speed < 12) speed = Math.max(0, speed - 10 * dt);        // parado: fica parado
    else speed += Math.sign(CRUISE - speed) * Math.min(Math.abs(CRUISE - speed), 6 * dt);
    speed = Math.max(hard ? 0 : Math.min(MIN_SPEED, prev), Math.min(MAX_SPEED, speed));
    if (fight && brake && !accel && prev - speed > 0.05 && prev > 4) {        // freando de verdade: fumaça e rastro sonoro
      tireSmoke(dt, hard ? 75 : 24);
      skidSound();
    }
  }
  cz -= speed * dt;
  const tx = LANES[lane];
  P.x += (tx - P.x) * Math.min(1, 10 * dt);
  P.z = cz;
  carObj.rotation.z = (P.x - tx) * 0.05;
  const dr = b && b.drift;
  if (dr && dr.dir) {                                                         // drift: carro fica torto na curva e solta fumaça
    dr.t += dt;
    const k = dr.t / 0.75;
    if (k >= 1) { dr.dir = 0; carObj.rotation.y = 0; }
    else {
      carObj.rotation.y = -dr.dir * 0.62 * Math.sin(Math.PI * Math.pow(k, 0.6));
      carObj.rotation.z += dr.dir * 0.05 * Math.sin(Math.PI * k);
      if (speed > 6) tireSmoke(dt, 85 * (1 - k * 0.5));
      shake = Math.max(shake, 0.12);
    }
  } else carObj.rotation.y = 0;
  if (eng) eng.update(speed);
  if (invuln > 0) { invuln -= dt; carModel.visible = invuln <= 0 || Math.floor(invuln * 10) % 2 === 0; }
}
function bossScenery() {                             // as árvores continuam aparecendo no chão
  if (nextScene > cz + 40) nextScene = cz + 40;
  while (nextScene > cz - 180) spawnScenery();
  for (let i = scenery.length - 1; i >= 0; i--) if (scenery[i].z > cz + 30) { scene.remove(scenery[i].mesh); scenery.splice(i, 1); }
}

/* céu: capivaras e galinhas voando; de pouco em pouco uma cai na pista e faz uma explosão grande */

/* carro/barco caindo do céu (de qualquer ângulo) numa área da pista marcada com mira + "!" */

/* sombra do avião: ele cai em todas as faixas; só dá para escapar freando (S) para ele cair na sua frente */

/* placas de propaganda no meio da pista */
function updSigns(dt, P) {
  const b = boss;
  for (let i = b.signs.length - 1; i >= 0; i--) {
    const s = b.signs[i];
    if (s.z > cz + 15) { scene.remove(s.mesh); b.signs.splice(i, 1); continue; }
    if (canHurt() && Math.abs(s.z - cz) < 2.3 && Math.abs(s.x - P.x) < 2.35) { explode(P.x, P.y, cz); return true; }
  }
  return false;
}

/* jacaré atravessando e bloqueando a pista (dá para passar pelo lado livre ou esperar ele sair) */

/* arma roxa e rampa */
function spawnRamp() {
  const g = makeRamp(), x = LANES[Math.floor(Math.random() * 3)], z = cz - 175;
  g.position.set(x, 0, z);
  scene.add(g);
  boss.ramp = { mesh: g, x, z };
}
function updRamp(dt, P) {
  const b = boss, r = b.ramp;
  if (!r) return;
  if (!b.air && Math.abs(r.z - cz) < 3.4 && Math.abs(r.x - P.x) < 2.3) {   // subiu na rampa: voa
    scene.remove(r.mesh); b.ramp = null;
    b.air = { t: 0, y: 1.2, vy: 46, shot: false, done: false, over: false };
    sfx.whoosh(); say('MIRE! ESPAÇO quando as duas miras se tocarem!', 5000);
    return;
  }
  if (r.z > cz + 14) { scene.remove(r.mesh); b.ramp = null; b.tRamp = rnd(3, 6); }
}

/* no ar: duas miras grandes em formato de infinito; ESPAÇO com as duas encostadas = acerto */
function finishHit() {                               // volta para o chão, invencível por 3 segundos
  const b = boss, P = carObj.position;
  carObj.rotation.x = 0; P.y = 0; b.air = null; camSnap = true;
  invuln = 3;
  setTimeout(() => setFade('#fff', 0, 900), 60);
  if (b.hits >= BOSS_HITS) { startDefeat(); return; }
  say(`ACERTOU! ${b.hits}/${BOSS_HITS}. Invencível por 3s`, 2800);
}

function bossHud() {
  const b = boss;
  hud.speed.textContent = Math.round(speed * 3.6 * 1.5) + ' km/h';
  hud.bar.style.width = (b.hits / BOSS_HITS) * 100 + '%';
  hud.dist.textContent = `Acertos ${b.hits}/${BOSS_HITS}`;
  hud.ammo.classList.remove('hidden');
  hud.ammo.textContent = (b.air ? 'ESPAÇO: atirar!' : b.hasGun ? 'ARMA PRONTA: ache a rampa!' : 'Pegue a arma roxa') + (b.shield > 0 ? `  |  ESCUDO ${b.shield}/${SHIELD_HITS}` : '') + (b.tm.on ? `  |  TEMPO PARADO ${Math.ceil(b.tm.left)}s` : '');
  hud.ammo.classList.toggle('empty', !b.hasGun && !b.air);
}


function placeHorizon() {                            // as imagens ficam coladas no horizonte (acompanham a câmera)
  const c = camera.position;
  for (const s of boss.stu) {
    const { w, h } = s.m.userData, H = 150, W = (w / h) * H, sk = s.k ?? 1;
    const k = sk * (s.talk > 0 ? 1 + 0.05 * Math.sin(waveT * 34) : 1);
    s.m.scale.set(W * k, H * k, 1);
    s.m.position.set(c.x * 0.5 + s.side * 125 + rnd(-1, 1) * s.trem * 5, -40 * sk + (H * k) / 2 + rnd(-1, 1) * s.trem * 3 + Math.sin(waveT * 0.8 + s.side) * 1.5, c.z - 300);
  }
}

/* ---------- derrota do chefão ---------- */
function startDefeat() {
  const b = boss;
  b.stage = 'defeat'; b.t = 0; b.ph = 'shake';
  timeReset();
  b.hasGun = false; b.carAura.visible = false; gun.visible = false;
  b.shield = 0; if (b.shAura) b.shAura.visible = false;
  b.drift = null; b.stopUntil = 0; carObj.rotation.y = 0;
  clearHazards();
  aimEl.classList.add('hidden');
  hud.ammo.classList.add('hidden');
  lane = 1;
}
function updateDefeat(dt) {
  const b = boss;
  b.t += dt;
  driveCar(dt);
  bossScenery();
  updFx(dt);
  updateParticles(dt);
  hud.speed.textContent = Math.round(speed * 3.6 * 1.5) + ' km/h';
  if (b.ph === 'shake') {                            // tudo treme e eles ficam vermelhos
    const k = Math.min(1, b.t / 2.2);
    for (const s of b.stu) { s.trem = 1.2 + k * 2; s.red = k; s.m.userData.u.uRed.value = k; }
    shake = 0.5 + k * 0.9;
    if (b.t >= 2.2) { b.ph = 'shrink'; b.t = 0; }
  } else if (b.ph === 'shrink') {                    // diminuem
    const k = Math.min(1, b.t / 2.3);
    for (const s of b.stu) { s.k = 1 - 0.88 * k; s.trem = 3; s.red = 1; s.m.userData.u.uRed.value = 1; }
    shake = 1.4;
    if (b.t >= 2.3) {                                // e explodem
      b.ph = 'boom'; b.t = 0;
      b.expl = b.stu.map((s) => { const g = glowSprite('255,170,70', 80), g2 = glowSprite('255,255,255', 40); scene.add(g, g2); return { s, g, g2 }; });
      b.stu.forEach((s) => { s.m.visible = false; });
      sfx.boom(); setTimeout(() => sfx.boom(), 180);
      pulseWhite(1, 1400);
      shake = 2.6;
    }
  } else if (b.ph === 'boom') {
    const k = b.t / 1.5;
    for (const x of b.expl) {
      x.g.position.copy(x.s.m.position); x.g2.position.copy(x.s.m.position);
      x.g.scale.setScalar(60 + 380 * k); x.g.material.opacity = Math.max(0, 1 - k);
      x.g2.scale.setScalar(30 + 260 * k); x.g2.material.opacity = Math.max(0, 1 - k * 1.4);
    }
    shake = Math.max(0, 2.2 - b.t * 1.2);
    if (b.t >= 1.7) {
      b.expl.forEach((x) => scene.remove(x.g, x.g2)); b.expl = null;
      b.stu.forEach((s) => scene.remove(s.m)); b.stu = [];
      startFinale();
    }
  }
}

/* ---------- casa real dourada ---------- */
function startFinale() {
  const b = boss, hz = cz - 260;
  b.stage = 'finale'; b.t = 0; b.ph = 'drive'; b.horiz = false;
  BOSS_LV.red = false; setNight(true); setTint(false);   // o céu volta ao normal
  hud.bar.style.background = '';
  const mat = new THREE.MeshStandardMaterial({ color: 0xffc933, metalness: 0.65, roughness: 0.3, emissive: 0xffa400, emissiveIntensity: 0.9 });
  const h = templates.house.clone(true);
  h.traverse((m) => { if (m.isMesh) m.material = mat; });
  h.scale.multiplyScalar(1.4);
  h.position.set(0, 0, hz);
  const halo = glowSprite('255,205,70', 130, 0.85), core = glowSprite('255,245,190', 60, 1);
  halo.position.set(0, 12, hz); core.position.set(0, 10, hz + 6);
  scene.add(h, halo, core);
  b.gold = { mesh: h, mat, halo, core, hz };
  sfx.power();
  say('A sua casa de verdade!', 4000);
}
function updateFinale(dt) {
  const b = boss, P = carObj.position, g = b.gold;
  b.t += dt;
  updFx(dt);
  updateParticles(dt);
  bossScenery();
  g.mat.emissiveIntensity = 0.85 + 0.35 * Math.sin(b.t * 3.2);       // brilha
  g.halo.scale.setScalar(130 + 14 * Math.sin(b.t * 2.4));
  g.core.material.opacity = 0.75 + 0.25 * Math.sin(b.t * 5);
  if (Math.random() < dt * 40) burst(rnd(-16, 16), rnd(1, 20), g.hz + rnd(-12, 12), [0xffd24a, 0xfff0a0, 0xffffff], 1, -2.5);
  lane = 1;
  if (b.ph === 'drive') {
    const dist = cz - (g.hz + 19);
    speed = Math.min(speed + 6 * dt, 26, Math.max(2.5, Math.sqrt(9 * Math.max(dist, 0))));
    cz -= speed * dt; P.z = cz;
    P.x += (0 - P.x) * Math.min(1, 6 * dt);
    carObj.rotation.z = 0;
    if (eng) eng.update(speed);
    if (dist <= 0.4) { b.ph = 'enter'; b.t = 0; }
  } else if (b.ph === 'enter') {                     // entra na casa
    speed = 9; cz -= speed * dt; P.z = cz;
    setFade('#fff', Math.min(1, b.t / 1.6), 0);
    if (b.t >= 1.9) { b.ph = 'done'; speed = 0; win(); }
  }
  hud.speed.textContent = Math.round(speed * 3.6 * 1.5) + ' km/h';
}


/* ---------- v2: mais difícil, sempre possível, muito mais épico ---------- */
const shuffle3 = () => [0, 1, 2].sort(() => Math.random() - 0.5);
const SPH = new THREE.SphereGeometry(1, 6, 6), pmat = {};
function puff(x, y, z, col, size, life, vy = 2, spread = 0.6, g = -0.4) {   // fumaça/faísca barata (geometria e material compartilhados)
  const mat = pmat[col] || (pmat[col] = new THREE.MeshBasicMaterial({ color: col }));
  const m = new THREE.Mesh(SPH, mat);
  m.position.set(x, y, z); m.scale.setScalar(size);
  scene.add(m);
  particles.push({ mesh: m, v: new THREE.Vector3(rnd(-spread, spread), vy, rnd(-spread, spread)), life, g });
}
const FLAME_GEO = new THREE.ConeGeometry(1, 1, 7, 1, true);
FLAME_GEO.translate(0, 0.5, 0);
const flameMat = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
const FLAME_O = flameMat(0xff5a14, 0.85), FLAME_Y = flameMat(0xffd23a, 0.9);

function charObj(o, k = 0.12) {                      // deixa o objeto carbonizado (clona os materiais: os templates não mudam)
  o.traverse((m) => {
    if (!m.isMesh) return;
    const f = (mt) => { const c = mt.clone(); c.color.multiplyScalar(k); if (c.emissive) c.emissive.setHex(0x2a0c00); return c; };
    m.material = Array.isArray(m.material) ? m.material.map(f) : f(m.material);
  });
}
function later(sec, fn) { boss.later.push({ t: sec, fn }); }

/* ---- justiça: toda "banda" da pista tem pelo menos uma faixa livre e dá para chegar nela ---- */
function addBand(z, lanes) { boss.bands.push({ z, lanes }); }
function canPlace(z, lanes) {
  const free = (s) => [0, 1, 2].filter((l) => !s.has(l));
  const F = free(lanes);
  if (!F.length) return false;
  for (const bd of boss.bands) {
    const dz = Math.abs(bd.z - z);
    if (dz < 14 && !free(new Set([...lanes, ...bd.lanes])).length) return false;   // mesmo trecho: não pode fechar tudo
    if (dz < 45 && !F.some((a) => free(bd.lanes).some((c) => Math.abs(a - c) <= 1))) return false;   // trechos seguidos: precisa dar para trocar de faixa
  }
  return true;
}
function pickLanes(z, n) {
  for (let t = 0; t < 8; t++) {
    const set = new Set(shuffle3().slice(0, n));
    if (canPlace(z, set)) return set;
  }
  return null;
}

/* ---- fogo, cratera, onda de choque ---- */
function fireSpot(x, z, o = {}) {
  const { n = 5, spread = 2, h = 3, life = 9, y = 0.05 } = o;
  const g = new THREE.Group(), fl = [];
  g.position.set(x, y, z);
  for (let i = 0; i < n; i++) {
    const a = rnd(0, 6.283), r = Math.sqrt(Math.random()) * spread;
    const c = new THREE.Mesh(FLAME_GEO, FLAME_O), c2 = new THREE.Mesh(FLAME_GEO, FLAME_Y);
    c.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    c2.position.copy(c.position);
    g.add(c, c2);
    fl.push({ c, c2, s: rnd(0.7, 1.2), ph: rnd(0, 6.283), hh: rnd(0.7, 1.2) * h });
  }
  const glow = glowSprite('255,120,30', spread * 5 + 6, 0.8);
  glow.position.y = h * 0.5;
  g.add(glow);
  scene.add(g);
  boss.fx.push({
    z, t: 0, life, emit: 0, objs: [g],
    step(f, dt) {
      const k = f.t < f.life ? 1 : Math.max(0, 1 - (f.t - f.life) / 4);   // apaga devagar
      for (const q of fl) {
        const fk = 0.75 + 0.3 * Math.sin(f.t * 13 + q.ph) + 0.15 * Math.sin(f.t * 29 + q.ph * 2), rad = 0.9 * q.s * (0.5 + 0.5 * k);
        q.c.scale.set(rad, q.hh * fk * k + 0.001, rad);
        q.c2.scale.set(rad * 0.55, q.hh * fk * k * 0.7 + 0.001, rad * 0.55);
      }
      glow.material.opacity = 0.8 * k * (0.85 + 0.15 * Math.sin(f.t * 17));
      if ((f.emit -= dt) <= 0 && k > 0.15) {
        f.emit = 0.1;
        puff(x + rnd(-spread, spread) * 0.6, y + h * 0.9, z + rnd(-spread, spread) * 0.6, 0x3a2e2c, rnd(0.8, 1.6) * Math.max(0.6, spread * 0.4), rnd(1.6, 2.6), 3.5, 0.5);
        if (Math.random() < 0.5) puff(x + rnd(-spread, spread), y + h * 0.5, z + rnd(-spread, spread), 0xffa030, 0.18, 0.8, 5, 1.2, 8);
      }
      return f.t < f.life + 4.2;
    },
  });
}
function craterFx(x, z, k) {                         // rua destruída: marca queimada, buraco, borda, lava e rachaduras
  const g = new THREE.Group();
  g.position.set(x, 0.05, z);
  const mk = (geo, col, op, y, add) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending }));
    m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = 2;
    g.add(m);
    return m;
  };
  mk(new THREE.CircleGeometry(7.5 * k, 32), 0x0a0505, 0.55, 0);
  mk(new THREE.RingGeometry(3.3 * k, 4.4 * k, 28), 0x3a2318, 0.9, 0.01);
  mk(new THREE.CircleGeometry(3.4 * k, 28), 0x050202, 0.95, 0.02);
  const lava = mk(new THREE.RingGeometry(1.2 * k, 3.0 * k, 28), 0xff4a10, 0.7, 0.03, true);
  for (let i = 0; i < 9; i++) {
    const len = rnd(4, 9) * k, piv = new THREE.Group();
    piv.rotation.y = rnd(0, 6.283);
    const c = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.22), new THREE.MeshBasicMaterial({ color: 0x050202, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    c.rotation.x = -Math.PI / 2; c.position.set(3.2 * k + len / 2, 0.015, 0);
    piv.add(c); g.add(piv);
  }
  scene.add(g);
  return { z, t: 0, objs: [g], step(f) { lava.material.opacity = Math.max(0.15, 0.55 + 0.25 * Math.sin(f.t * 6) - f.t * 0.03); return true; } };
}
function shockwave(x, z, k) {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.1, 48), new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, 0.25, z);
  scene.add(m);
  boss.fx.push({ z, t: 0, objs: [m], step(f) { const u = f.t / 0.6; m.scale.setScalar(1 + u * 16 * k); m.material.opacity = Math.max(0, 0.9 * (1 - u)); return u < 1; } });
}
function impactAt(x, z, k, o = {}) {                 // tudo que cai: explode, abre cratera, pega fogo e (às vezes) deixa destroço
  const b = boss;
  blast(x, 0.6, z, k);
  shockwave(x, z, k);
  b.fx.push(craterFx(x, z, k));
  fireSpot(x, z, { n: Math.round(3 + 3 * k), spread: 1.6 * k, h: 2.6 * k, life: o.life ?? 9 });
  if (o.wreck) b.fx.push({ z, t: 0, objs: [o.wreck], step: () => true });
  if (o.lethalR) b.zones.push({ x, z, r: o.lethalR });
}
function igniteTree(sc, wait = 0) {                  // árvore pega fogo, fica carbonizada e passa o fogo para as vizinhas
  if (!sc || sc.burning || !boss) return;
  sc.burning = true;
  later(wait, () => {
    if (!boss || !sc.mesh.parent) return;
    const m = sc.mesh, hgt = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()).y;
    charObj(m, 0.22);
    fireSpot(m.position.x, sc.z, { n: 6, spread: hgt * 0.16, h: hgt * 0.55, y: hgt * 0.3, life: 10 });
    burst(m.position.x, hgt * 0.5, sc.z, [0xff8800, 0xffdd33, 0xffffff], 14, 12);
    later(rnd(2.2, 3.8), () => {
      if (!boss) return;
      const near = scenery.filter((o) => o.tree && !o.burning && Math.hypot(o.mesh.position.x - m.position.x, o.z - sc.z) < 11).sort(() => Math.random() - 0.5);
      near.slice(0, 2).forEach((o) => igniteTree(o, 0));
    });
  });
}
function updFx(dt) {
  const b = boss;
  if (b.later.length) {
    const run = [];
    b.later = b.later.filter((l) => { l.t -= dt; if (l.t <= 0) { run.push(l.fn); return false; } return true; });
    run.forEach((fn) => fn());
  }
  for (let i = b.fx.length - 1; i >= 0; i--) {
    const f = b.fx[i];
    f.t += dt;
    if (f.step(f, dt) === false || f.z > cz + 40) { f.objs.forEach((o) => scene.remove(o)); b.fx.splice(i, 1); }
  }
  b.bands = b.bands.filter((x) => x.z < cz + 30);
  b.zones = b.zones.filter((x) => x.z < cz + 30 && !(x.exp && b.t > x.exp));
}
function updZones(P) {                               // destroços/carcaças na pista matam; a banda correspondente já garante uma faixa livre
  if (!canHurt()) return false;
  for (const zn of boss.zones) if (!(zn.exp && boss.t > zn.exp) && Math.hypot(P.x - zn.x, cz - zn.z) < zn.r) { explode(P.x, P.y, cz); return true; }
  return false;
}

function blast(x, y, z, k = 1) {
  const cols = [0xff3300, 0xff9900, 0xffdd33, 0x444444, 0xffffff, 0x222222];
  for (let i = 0, n = Math.round(55 * k); i < n; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(rnd(0.2, 0.6) * k, 6, 6), new THREE.MeshBasicMaterial({ color: pick(cols) }));
    m.position.set(x, y + 0.8, z);
    scene.add(m);
    particles.push({ mesh: m, v: new THREE.Vector3(rnd(-10, 10) * k, rnd(3, 16) * k, rnd(-10, 10) * k), life: rnd(0.8, 1.7) });
  }
  if (flash) scene.remove(flash);
  flash = new THREE.PointLight(0xff8800, 140 * k, 60 * k);
  flash.position.set(x, y + 3, z);
  scene.add(flash);
  sfx.boom();
  const near = Math.max(0.25, 1 - Math.hypot(carObj.position.x - x, cz - z) / 140);   // quanto mais perto, mais treme
  shake = Math.max(shake, 0.9 * k * near);
}

function newBoss() {
  return {
    stage: 'cut', ph: 'dive', t: 0, hits: 0, hasGun: false, horiz: false, sw: 0, grace: 0,
    stu: [], birds: [], strikes: [], signs: [], crocs: [], pe: null, item: null, ramp: null, air: null,
    fx: [], zones: [], bands: [], later: [],
    tGun: 0, tRamp: 0, tStrike: 0, tSign: 0, tCroc: 0, tPlane: 0, tDrop: 0, speakT: 6,
    hz: 0, plane: null, fire: null, gold: null, carAura: null, expl: null,
    stopUntil: 0, drift: null, skidT: 0, smokeAcc: 0,
    shield: 0, shItem: null, shAura: null, tShield: 0,
    tm: { on: false, left: 0, f: 0, tickT: 0, alt: false }, tmItem: null, tmAura: null, tTime: 0,
  };
}
function clearHazards() {
  const b = boss;
  b.strikes.forEach((s) => { scene.remove(s.mesh, s.ret); s.w.remove(); }); b.strikes = [];
  b.signs.forEach((s) => scene.remove(s.mesh)); b.signs = [];
  b.crocs.forEach((c) => scene.remove(c.mesh)); b.crocs = [];
  b.birds.forEach((x) => scene.remove(x.mesh)); b.birds = [];
  if (b.pe) { scene.remove(b.pe.root, b.pe.sh); b.pe.w.remove(); b.pe = null; }
  if (b.item) { scene.remove(b.item.mesh); b.item = null; }
  if (b.shItem) { scene.remove(b.shItem.mesh); b.shItem = null; }
  if (b.tmItem) { scene.remove(b.tmItem.mesh); b.tmItem = null; }
  if (b.ramp) { scene.remove(b.ramp.mesh); b.ramp = null; }
  b.zones = []; b.bands = [];
}
function clearBoss() {
  timeReset();
  if (boss) {
    clearHazards();
    boss.fx.forEach((f) => f.objs.forEach((o) => scene.remove(o)));
    boss.stu.forEach((s) => scene.remove(s.m));
    if (boss.plane) scene.remove(boss.plane);
    if (boss.gold) scene.remove(boss.gold.mesh, boss.gold.halo, boss.gold.core);
    if (boss.expl) boss.expl.forEach((x) => scene.remove(x.g, x.g2));
    if (boss.carAura && carObj) carObj.remove(boss.carAura);
    if (boss.shAura && carObj) carObj.remove(boss.shAura);
    if (boss.tmAura && carObj) carObj.remove(boss.tmAura);
  }
  boss = null;
  setRadar(false);
  document.querySelectorAll('.bwarn').forEach((e) => e.remove());
  aimEl.classList.add('hidden');
  setFade('#fff', 0, 0); setTint(false);
  BOSS_LV.red = true;
  hud.bar.style.background = '';
  if (carObj) carObj.rotation.set(0, 0, 0);
  if (gun) gun.visible = false;
}

function enterFight() {
  const b = boss;
  b.stage = 'fight'; b.t = 0; b.horiz = true; bossReached = true;
  LV = BOSS_LV; BOSS_LV.red = true;
  CRUISE = LV.cruise; MIN_SPEED = LV.min; MAX_SPEED = LV.max; FINISH = 1e9; STOP_Z = -1e9;
  clearWorld();
  buildSlabs(); setTerrain(); setUnderwater(false); setNight(true); setTint(true);
  streaks.visible = false;
  carObj.visible = true; carObj.position.set(0, 0, 0); carObj.rotation.set(0, 0, 0);
  mode = 'car'; setModel(); carModel.visible = true; gun.visible = false;
  cz = 0; speed = 34; lane = 1; finishing = false; intro = null; outro = null; pu = null; invuln = 0; coins = 0; camSnap = true;
  nextScene = 40; while (nextScene > -180) spawnScenery();
  b.carAura = glowSprite('170,60,255', 6, 0.75);
  b.carAura.position.set(0, 1.7, 0); b.carAura.visible = false;
  carObj.add(b.carAura);
  b.shAura = makeShieldAura(); b.shAura.visible = false;
  carObj.add(b.shAura);
  b.tmAura = glowSprite('60,150,255', 7, 0); b.tmAura.position.set(0, 1.4, 0); b.tmAura.visible = false;
  carObj.add(b.tmAura);
  buildBirds();
  Object.assign(b, { grace: 2.5, tGun: rnd(...GUN_FIRST), tShield: rnd(...SHIELD_FIRST), tTime: rnd(...TIME_FIRST), tStrike: 4, tSign: 6, tCroc: 14, tPlane: 22, tDrop: 5, speakT: 6 });
  hud.bar.style.background = '#ff3b2e';
  hud.warn.classList.add('hidden');
  setEngine('car');
  if (curMusic !== bossMusic) setMusic(bossMusic);
  say('CHEFÃO FINAL! A arma é rara: quando aparecer, pegue!', 6000);
  setTimeout(() => setFade('#fff', 0, 2600), 80);
}

/* ---- céu: bichos voando; alguns caem em árvores, na pista ou no chão e explodem/queimam ---- */
function resetBird(bd, init) {
  bd.x = rnd(-75, 75); bd.y = rnd(26, 55); bd.z = init ? cz - rnd(20, 220) : cz - rnd(170, 230);
  bd.vx = rnd(-6, 6); bd.fall = null;
  bd.mesh.rotation.set(0, 0, 0);
  bd.glow.visible = bd.burn;
}
function buildBirds() {
  for (let i = 0; i < 14; i++) {
    const kind = i % 2 ? 'chicken' : 'capybara';
    const m = templates[kind].clone(true);
    m.scale.multiplyScalar(kind === 'chicken' ? 3 : 2.4);
    const bd = { mesh: m, fall: null, ph: rnd(0, 6.28), burn: Math.random() < 0.3, glow: glowSprite('255,140,40', 2.4, 0.9) };   // alguns voam pegando fogo
    m.add(bd.glow);
    resetBird(bd, true);
    scene.add(m);
    boss.birds.push(bd);
  }
}
function startDrop(bd) {
  const T = rnd(1.5, 2.0), r = Math.random();
  let tx, tz, road = false, tree = null;
  if (r < 0.34) {                                    // na pista, sem aviso (mas sempre sobra uma faixa livre)
    const z = cz - speed * T * rnd(0.7, 1.3) - rnd(0, 25), l = shuffle3().find((q) => canPlace(z, new Set([q])));
    if (l !== undefined) { tx = LANES[l]; tz = z; road = true; addBand(z, new Set([l])); }
  }
  if (tx === undefined && r < 0.85) {                // em cima de uma árvore
    const cand = scenery.filter((s) => s.tree && !s.burning && s.z < cz - 45 && s.z > cz - 190 && Math.abs(s.mesh.position.x) < 40);
    if (cand.length) { tree = pick(cand); tx = tree.mesh.position.x; tz = tree.z; }
  }
  if (tx === undefined) { tx = (Math.random() < 0.5 ? -1 : 1) * rnd(9, 30); tz = cz - rnd(60, 160); }
  bd.fall = { t: 0, T, sx: bd.x, sy: bd.mesh.position.y, sz: bd.z, tx, tz, road, tree };
  bd.glow.visible = true;
}
function updBirds(dt, P) {
  for (const bd of boss.birds) {
    const m = bd.mesh;
    if (bd.fall) {
      const f = bd.fall;
      f.t += dt;
      const u = Math.min(1, f.t / f.T), e = Math.pow(u, 1.8);
      m.position.set(f.sx + (f.tx - f.sx) * e, f.sy + (0.6 - f.sy) * e, f.sz + (f.tz - f.sz) * e);
      m.rotation.set(u * 9, m.rotation.y, u * 6);
      puff(m.position.x, m.position.y, m.position.z, 0xff7a20, 0.7, 0.5, 0, 0.4, 6);
      puff(m.position.x, m.position.y, m.position.z, 0x2a2a2a, 1.1, 1.4, 1);
      if (u >= 1) {
        const k = f.road ? 1.5 : 1.15;
        const dead = f.road && canHurt() && Math.hypot(P.x - f.tx, cz - f.tz) < 3.3;
        const carcass = m.clone(true);               // carcaça carbonizada fica no chão
        charObj(carcass);
        carcass.position.set(f.tx, 0.35, f.tz);
        carcass.rotation.set(rnd(-0.4, 0.4), rnd(0, 6.28), rnd(-0.4, 0.4));
        scene.add(carcass);
        impactAt(f.tx, f.tz, k, { lethalR: f.road ? 1.9 : 0, life: f.road ? 7 : 10, wreck: carcass });
        if (f.tree) igniteTree(f.tree);
        resetBird(bd, false);
        if (dead) { explode(P.x, P.y, cz); return true; }
      }
    } else {
      bd.x += bd.vx * dt;
      m.position.set(bd.x, bd.y + Math.sin(waveT * 2 + bd.ph) * 1.3, bd.z);
      m.rotation.set(0, bd.vx > 0 ? -1.2 : 1.2, Math.sin(waveT * 7 + bd.ph) * 0.3);
      if (bd.burn && Math.random() < dt * 16) puff(bd.x, m.position.y, bd.z, Math.random() < 0.5 ? 0x2a2a2a : 0xff8a20, 0.9, 1.2, 1);
      if (bd.z > cz + 14 || Math.abs(bd.x) > 95) resetBird(bd, false);
    }
  }
  return false;
}

/* ---- carro/barco caindo do céu: mira + "!", cratera, fogo e destroço na pista ---- */
function spawnStrike(l, z, T) {
  const x = LANES[l], kind = Math.random() < 0.5 ? 'car' : 'boat';
  const mesh = templates[kind].clone(true);
  const ang = rnd(0, 6.283), hor = rnd(25, 75);
  const sp = new THREE.Vector3(x + Math.cos(ang) * hor, rnd(85, 110), z + Math.sin(ang) * hor);
  mesh.position.copy(sp);
  const ret = makeReticle();
  ret.position.set(x, 0.08, z);
  scene.add(mesh, ret);
  addBand(z, new Set([l]));
  boss.strikes.push({ mesh, ret, w: newWarn(), sp, x, z, t: 0, T, kind });
  sfx.beep();
}
function spawnStrikeWave() {                         // às vezes são 2 ou 3 de uma vez, mas nunca fecham a pista
  const b = boss, maxN = 2 + (b.hits >= 3 ? 1 : 0), d = 1 + b.hits * 0.16;
  const n = Math.min(1 + (Math.random() < 0.35 * d ? 1 : 0) + (Math.random() < 0.18 * d ? 1 : 0), maxN - b.strikes.length);
  const T = Math.max(1.7, 2.3 - b.hits * 0.1);
  for (let i = 0; i < n; i++) {
    const z = cz - speed * T * rnd(0.9, 1.1) - i * rnd(10, 26);
    const order = Math.random() < 0.55 ? [lane, ...shuffle3().filter((q) => q !== lane)] : shuffle3();
    const l = order.find((q) => canPlace(z, new Set([q])));
    if (l !== undefined) spawnStrike(l, z, T);
  }
}
function updStrikes(dt, P) {
  const b = boss;
  for (let i = b.strikes.length - 1; i >= 0; i--) {
    const s = b.strikes[i];
    s.t += dt;
    const u = Math.min(1, s.t / s.T), e = u * u, m = s.mesh;
    m.position.set(s.sp.x + (s.x - s.sp.x) * e, s.sp.y * (1 - e) + 0.4, s.sp.z + (s.z - s.sp.z) * e);
    m.rotation.x += 4 * dt; m.rotation.z += 3 * dt;
    puff(m.position.x, m.position.y, m.position.z, 0xff7a20, 1.0, 0.5, 0, 0.5, 6);   // rastro de fogo
    puff(m.position.x, m.position.y, m.position.z, 0x2a2a2a, 1.4, 1.4, 1);
    s.ret.scale.setScalar(1 + 0.12 * Math.sin(s.t * 18));
    placeWarn(s.w, s.x, 2.5, s.z);
    if (u >= 1) {
      const dead = canHurt() && Math.hypot(P.x - s.x, cz - s.z) < 3.1;
      m.position.set(s.x, 0.5, s.z);                 // o próprio carro/barco vira destroço carbonizado
      m.rotation.set(rnd(-0.3, 0.3), rnd(0, 6.28), rnd(-0.3, 0.3));
      charObj(m);
      scene.remove(s.ret); s.w.remove(); b.strikes.splice(i, 1);
      impactAt(s.x, s.z, 1.6, { lethalR: s.kind === 'boat' ? 2.8 : 2.2, life: 9, wreck: m });
      if (dead) { explode(P.x, P.y, cz); return true; }
    }
  }
  return false;
}

/* ---- avião caindo: um "?" mostra o que fazer ----
   AMARELO = avião rápido demais: FREIE (S) para ele explodir na sua frente (freio forte, dá até para parar).
   AZUL    = avião lento demais:  ACELERE (W) para passar por baixo dele antes de ele cair. */
const PLANE_KINDS = {
  fast: { T: 3.2, ex: 2.2, col: '#ffd21f', msg: 'AMARELO: avião RÁPIDO demais! FREIE (S) para ele explodir na sua frente!' },
  slow: { T: 5.4, ex: 1.2, col: '#37b6ff', msg: 'AZUL: avião LENTO demais! ACELERE (W) para passar por baixo dele!' },
};
function spawnPlaneEv() {
  const b = boss, kind = Math.random() < 0.5 ? 'fast' : 'slow', K = PLANE_KINDS[kind];
  const zc = kind === 'fast' ? cz - CRUISE * K.T : cz - 224, z0 = kind === 'fast' ? zc - 230 : cz - 300;   // lento: ~14 m/s vindo na sua direção
  if (b.pe || b.strikes.length || b.bands.some((x) => Math.abs(x.z - zc) < 55)) return false;
  const root = new THREE.Group(), f = makeFire(3.4, 0.75);
  root.add(templates.plane.clone(true));
  f.position.set(0, 0.9, new THREE.Box3().setFromObject(templates.plane).getSize(new THREE.Vector3()).z / 2);
  root.add(f);
  root.rotation.y = Math.PI;
  root.position.set(0, 75, z0);
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: planeShadowTex(), transparent: true, opacity: 0, depthWrite: false }));
  sh.rotation.x = -Math.PI / 2;
  sh.position.set(0, 0.07, z0);
  scene.add(root, sh);
  b.pe = { kind, T: K.T, ex: K.ex, t: 0, zc, z0, root, fire: f, sh, w: newWarn('?', K.col) };
  sfx.whoosh(); sfx.beep();
  say(K.msg, 4800);
  return true;
}
function updPlaneEv(dt, P) {
  const b = boss, pe = b.pe;
  if (!pe) return false;
  const fast = pe.kind === 'fast';
  pe.t += dt;
  const u = Math.min(1, pe.t / pe.T), z = pe.z0 + (pe.zc - pe.z0) * u, y = 3.2 + 72 * Math.pow(1 - u, pe.ex);
  pe.root.position.set(0, y, z);
  pe.root.rotation.x = 0.28 * (1 - u);
  pe.fire.scale.z = (fast ? 1.2 : 0.7) + Math.random() * 0.8;
  puff(0, y + 1, z - 3, 0x2a2a2a, 1.6, 1.6, 1);
  const sc = 11 + 13 * (1 - y / 75);
  pe.sh.position.set(0, 0.07, z);
  pe.sh.scale.set(sc, sc, 1);
  pe.sh.material.opacity = Math.min(0.78, Math.max(0, pe.t - 0.4) * 0.5);
  placeWarn(pe.w, 0, y + 7, z);                      // o "?" acompanha o avião
  shake = Math.max(shake, u * u * 0.4);
  if (canHurt() && y < 9 && Math.abs(z - cz) < 6.5) { explode(P.x, P.y, cz); return true; }   // atropelou
  if (u >= 1) {
    const life = fast ? 9 : 7;
    impactAt(0, pe.zc, 3, { life });                 // a pista inteira vira cratera e fogo
    impactAt(-5.5, pe.zc - 5, 1.6, { life: life - 1 });
    impactAt(5.5, pe.zc + 4, 1.6, { life: life - 1 });
    b.zones.push({ x: 0, z: pe.zc, r: 10, exp: b.t + life + 1 });    // o fogo mata até apagar
    pulseWhite(0.5, 400);
    const dead = canHurt() && Math.abs(cz - pe.zc) < 10.5;
    scene.remove(pe.root, pe.sh); pe.w.remove(); b.pe = null;
    if (dead) { explode(P.x, P.y, cz); return true; }
    if (fast) {                                      // freou a tempo: pode ficar parado até o fogo apagar
      b.stopUntil = b.t + life + 1;
      say('Fogo na pista! Espere apagar e segure W para voltar.', 3800);
      later(life + 1, () => say('Pista livre! Acelere (W)!', 2200));
    }
  }
  return false;
}

/* ---- placas ---- */
function spawnSigns() {
  const z = cz - 175, set = pickLanes(z, Math.random() < 0.4 ? 2 : 1);
  if (!set) return;
  let i = 0;
  set.forEach((ln) => {
    const g = makeSign(), zz = z - i++ * rnd(0, 5);
    g.position.set(LANES[ln], 0, zz);
    scene.add(g);
    boss.signs.push({ mesh: g, x: LANES[ln], z: zz });
  });
  addBand(z, set);
}

/* ---- jacaré: entra de fora da pista, para e bloqueia 1 ou 2 faixas, sempre sobra uma livre ---- */
function crocReach() { return (crocL * 1.3) / 2 + 0.8; }
function spawnCroc() {
  const z = cz - speed * 4.4, R = crocReach();
  const pats = [{ lanes: [1, 2], cx: R - 2.4 }, { lanes: [0, 1], cx: -(R - 2.4) }, { lanes: [2], cx: R + 1 }, { lanes: [0], cx: -(R + 1) }];
  const p = pats.sort(() => Math.random() - 0.5).find((q) => canPlace(z, new Set(q.lanes)));
  if (!p) return;
  const m = templates.crocodile.clone(true), from = Math.sign(p.cx);
  m.scale.multiplyScalar(1.3);
  m.rotation.y = from > 0 ? Math.PI / 2 : -Math.PI / 2;   // vem da lateral em direção ao centro
  m.position.set(p.cx + from * 16, 0.05, z);
  scene.add(m);
  addBand(z, new Set(p.lanes));
  boss.crocs.push({ mesh: m, x: p.cx + from * 16, z, cx: p.cx, ph: rnd(0, 6.28) });
  sfx.growl();
}
function updCrocs(dt, P) {
  const b = boss, R = crocReach();
  for (let i = b.crocs.length - 1; i >= 0; i--) {
    const c = b.crocs[i], dx = c.cx - c.x, mv = Math.min(Math.abs(dx), 8 * dt);
    c.x += Math.sign(dx) * mv;
    c.mesh.position.set(c.x, 0.05 + (mv > 0 ? Math.abs(Math.sin(waveT * 9 + c.ph)) * 0.1 : 0), c.z);
    c.mesh.rotation.z = Math.sin(waveT * 6 + c.ph) * 0.03;
    if (c.z > cz + 20) { scene.remove(c.mesh); b.crocs.splice(i, 1); continue; }
    if (canHurt() && Math.abs(c.z - cz) < 2.6 && Math.abs(c.x - P.x) < R) { explode(P.x, P.y, cz); return true; }
  }
  return false;
}

/* ---- arma rara: nasce num corredor guardado por placas nas outras duas faixas ---- */
function spawnGunItem() {
  const b = boss, z = cz - 175, l = Math.floor(Math.random() * 3), others = new Set([0, 1, 2].filter((q) => q !== l));
  if (!canPlace(z, others)) return false;
  const it = makeGunItem(), x = LANES[l];
  it.mesh.position.set(x, 0, z);
  scene.add(it.mesh);
  b.item = Object.assign(it, { x, z, t: 0 });
  others.forEach((ln) => {
    const g = makeSign(), zz = z + rnd(0, 3);
    g.position.set(LANES[ln], 0, zz);
    scene.add(g);
    b.signs.push({ mesh: g, x: LANES[ln], z: zz });
  });
  addBand(z, others);
  return true;
}
function updItem(dt, P) {
  const b = boss, it = b.item;
  if (!it) return;
  it.t += dt;
  it.inner.rotation.y += 2.2 * dt;
  it.inner.position.y = 1.9 + Math.sin(it.t * 3) * 0.3;
  it.aura.scale.setScalar(9 + Math.sin(it.t * 6) * 1.3);
  if (Math.random() < dt * 14) burst(it.x + rnd(-1, 1), 1.2, it.z + rnd(-1, 1), [0xaa44ff, 0xdd99ff], 1, -4);
  if (Math.abs(it.z - cz) < 2.8 && Math.abs(it.x - P.x) < 2.5) {
    scene.remove(it.mesh); b.item = null;
    b.hasGun = true; b.tRamp = rnd(2, 4);
    sfx.power(); say('ARMA ROXA! Agora procure a rampa!', 3500);
  } else if (it.z > cz + 15) { scene.remove(it.mesh); b.item = null; b.tGun = rnd(...GUN_MISSED); }
}
function updAir(dt, P) {
  const b = boss, a = b.air;
  if (!a || a.done) return;
  a.t += dt; a.vy -= 22 * dt; a.y += a.vy * dt;
  P.y = Math.max(0, a.y);
  carObj.rotation.x = Math.max(-0.45, Math.min(0.45, a.vy * 0.008));
  if (a.t > 0.8 && !a.shot) {
    aimEl.classList.remove('hidden');
    const tt = a.t - 0.8, cx = innerWidth / 2, cy = innerHeight * 0.42, S = Math.min(innerWidth * 0.3, 430);
    const lem = (th) => { const s = Math.sin(th), c = Math.cos(th), d = 1 + s * s; return [(c / d) * S, ((s * c) / d) * S * 1.7]; };
    const A = lem(1.5 * tt), B = lem(-1.1 * tt + 3.6);
    aimA.style.left = cx + A[0] + 'px'; aimA.style.top = cy + A[1] + 'px';
    aimB.style.left = cx + B[0] + 'px'; aimB.style.top = cy + B[1] + 'px';
    a.over = Math.hypot(A[0] - B[0], A[1] - B[1]) <= AIM_R * 2 + 4;
    aimEl.classList.toggle('lock', a.over);
  }
  if (a.t > 0.5 && a.y <= 0) {
    carObj.rotation.x = 0; P.y = 0; b.air = null;
    aimEl.classList.add('hidden');
    if (!a.shot) { b.hasGun = false; b.tGun = rnd(...GUN_AFTER_USE); say('Você caiu sem atirar! Pegue outra arma.', 3200); }
    invuln = Math.max(invuln, 1.2);
  }
}
function bossTrigger() {
  const b = boss, a = b && b.air;
  if (!a || a.done || a.shot || a.t < 0.8 || b.stage !== 'fight') return;
  a.shot = true;
  if (a.over) { a.done = true; bossHit(); return; }
  tone(180, 0.3, 'sawtooth', 0.15, 60);
  aimEl.classList.add('hidden');
  b.hasGun = false; b.tGun = rnd(...GUN_AFTER_USE);
  say('ERROU! A arma acabou. Pegue outra!', 3200);
}
function bossHit() {
  const b = boss;
  b.hits++; b.hasGun = false; b.tGun = rnd(...GUN_AFTER_USE);
  sfx.shoot(); sfx.boom(); tone(140, 0.7, 'sawtooth', 0.25, 40);
  aimEl.classList.add('hidden');
  setFade('#fff', 1, 0);
  b.sw = 0.4;
  b.stu.forEach((s) => { s.trem = 1.8; s.red = 1; });
  shake = 2;
}

function updateFight(dt) {
  const b = boss, P = carObj.position, d = 1 + b.hits * 0.16;   // quanto mais acertos, mais rápido e mais perigoso
  b.t += dt;
  updTime(dt);
  const wdt = dt * tsW;                              // dt do "mundo": inimigos, fogo e fumaça (bem devagar com o tempo parado)
  driveCar(dt * tsC);
  if (!b.air) P.y = 0;
  bossScenery();
  b.grace -= dt;
  if (b.sw > 0) { b.sw -= dt; if (b.sw <= 0) { finishHit(); if (b.stage !== 'fight') return; } }

  if (b.grace <= 0 && !b.air && b.sw <= 0 && !b.tm.on) {   // com o tempo parado nada novo nasce
    const calm = speed > 15 && b.t > b.stopUntil;     // parado/devagar por causa do fogo: nada novo cai na sua cabeça
    if (!b.pe && calm) {
      if ((b.tStrike -= dt) <= 0) { b.tStrike = rnd(2.0, 3.6) / d; spawnStrikeWave(); }
      if ((b.tSign -= dt) <= 0) { b.tSign = rnd(3.0, 5.2) / Math.sqrt(d); spawnSigns(); }
      if ((b.tCroc -= dt) <= 0) { b.tCroc = rnd(10, 17) / Math.sqrt(d); spawnCroc(); }
      if ((b.tDrop -= dt) <= 0) {
        b.tDrop = rnd(1.6, 3.0) / d;
        const cand = b.birds.filter((x) => !x.fall && x.z < cz - 40);
        if (cand.length) startDrop(pick(cand));
      }
    }
    if ((b.tPlane -= dt) <= 0) b.tPlane = (calm && speed >= 44 && spawnPlaneEv()) ? rnd(16, 26) / Math.sqrt(d) : 2;
    if (!b.hasGun && !b.item && !b.shItem && (b.tGun -= dt) <= 0) { if (!spawnGunItem()) b.tGun = 3; }
    if (!b.shield && !b.shItem && !b.item && (b.tShield -= dt) <= 0) { if (!spawnShieldItem()) b.tShield = 3; }
    if (!b.tmItem && !b.item && !b.shItem && (b.tTime -= dt) <= 0) { if (!spawnClockItem()) b.tTime = 3; }
    if (b.hasGun && !b.ramp && (b.tRamp -= dt) <= 0) { if (Math.random() < RAMP_CHANCE) spawnRamp(); else b.tRamp = rnd(...RAMP_REROLL); }
  }

  gun.visible = b.hasGun;
  b.carAura.visible = b.hasGun;
  if (b.hasGun) b.carAura.scale.setScalar(6 + Math.sin(b.t * 7) * 0.8);
  if (b.shAura) {                                    // filtro roxo no carro; na última vida do escudo ele fica rosado e pisca rápido
    b.shAura.visible = b.shield > 0;
    if (b.shield > 0) {
      const u = b.shAura.userData, last = b.shield === 1, p = 0.5 + 0.5 * Math.sin(b.t * (last ? 16 : 5));
      u.shell.material.color.setHex(last ? 0xff3aa0 : 0xa040ff);
      u.shell.material.opacity = (last ? 0.28 : 0.34) + 0.14 * p;
      u.glow.material.opacity = 0.5 + 0.3 * p; u.glow.scale.setScalar(7 + p);
    }
  }

  if (updBirds(wdt, P) || updStrikes(wdt, P) || updSigns(dt, P) || updCrocs(wdt, P) || updPlaneEv(wdt, P) || updZones(P)) return;
  updFx(wdt);
  updItem(dt, P); updShieldItem(dt, P); updTimeItem(dt, P); updRamp(dt, P); updAir(dt, P);

  for (const s of b.stu) {
    s.trem = Math.max(0, s.trem - dt * 1.2); s.red = Math.max(0, s.red - dt * 1.1); s.talk = Math.max(0, s.talk - dt);
    s.m.userData.u.uRed.value = s.red;
  }
  if ((b.speakT -= dt) <= 0) { b.speakT = rnd(5, 10); const s = pick(b.stu); s.talk = 1.6; playDeep(s.nm); }

  updateParticles(wdt);
  bossHud();
  drawRadar();
}
/* ================= MUNDO SECRETO: SAÍDA À ESQUERDA + CATRACA ================= */
// Fase 1: num ponto aleatório a pista ganha 4 faixas extras à esquerda; no fim delas uma curva de 90° (em arco) leva a uma catraca.
// Senha certa -> desert_world.js. Senha errada (ou ESC) -> o carro dá ré e volta para a estrada.
const SECRET_CHANCE = 1;               // 1 = aparece sempre na fase 1; 0.3 = em 30% das partidas
const SECRET_AT = [500, 2200];         // distância (m) sorteada para a saída. Para testar rápido: [150, 150]
const SECRET_CODE = '6742';
const LEVEL_SELECT_CODE = '0397';       // no lugar da senha: abre o menu de fases do mundo secreto
const PT = { L: 120, lanes: 4, laneW: 3.4, R: 20, run: 65, taper: 25 };
let curWorld = null, secret = null, portal = null;

const weighted = (list) => { let r = Math.random() * list.reduce((a, [, w]) => a + w, 0); for (const [k, w] of list) if ((r -= w) < 0) return k; return list[0][0]; };
const staticKind = () => (curWorld ? curWorld.staticObstacles[0] : 'tree');
const laneX = (l) => (l >= 0 ? LANES[l] : LANES[0] + l * PT.laneW);                 // faixas extras: lane -1 ... -4
const inSecretSpan = (z) => !!secret && z < secret.zS + 40 && z > secret.zE - 45;     // nada de obstáculos novos aqui
const secretBusy = () => !!secret && cz < secret.zS + 260 && cz > secret.zE - 20;     // sem míssil/anúncio/power-up por perto
const laneMinCar = () => (secret && secret.spawned && !secret.used && cz < secret.zS + 8 && cz > secret.zE - 3 ? -PT.lanes : 0);

function makeSecret() {
  const zS = -rnd(SECRET_AT[0], SECRET_AT[1]);
  return { zS, zE: zS - PT.L, spawned: false, used: false, group: null, branch: null, gate: null };
}
function disposeTree(o) {
  o.traverse((m) => {
    if (m.geometry && !m.isSprite) m.geometry.dispose();
    if (m.material) [].concat(m.material).forEach((q) => { if (q.map) q.map.dispose(); q.dispose(); });
  });
}
function clearPortal() {
  if (secret && secret.group) { scene.remove(secret.group); disposeTree(secret.group); }
  secret = null; portal = null;
}

function flatGeo(tris, uvf) {                          // triângulos no chão (y=0), sempre virados para cima
  const pos = [], uv = [], nor = [];
  for (let [a, b, c] of tris) {
    if ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) < 0) [b, c] = [c, b];
    for (const p of [a, b, c]) { pos.push(p[0], 0, p[1]); uv.push(...uvf(p[0], p[1])); nor.push(0, 1, 0); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
function stripTexture() {                              // 4 faixas: borda amarela à esquerda e tracejados brancos
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#3a3a3e'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#e8c21a'; g.fillRect(4, 0, 6, 256);
  g.fillStyle = '#f2f2f2';
  [64, 128, 192].forEach((x) => g.fillRect(x - 3, 20, 6, 110));
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
function labelSprite(text, w, h) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 128;
  const g = cv.getContext('2d');
  g.fillStyle = '#111'; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#ffd21f'; g.lineWidth = 8; g.strokeRect(6, 6, 500, 116);
  g.fillStyle = '#ffd21f'; g.font = '64px Impact, "Arial Narrow Bold", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 68);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, fog: false }));
  sp.scale.set(w, h, 1);
  return sp;
}
function buildGate() {                                 // catraca de 3 braços; o carro chega andando para -X
  const group = new THREE.Group();
  const dark = new THREE.MeshLambertMaterial({ color: 0x2b2d33 }), yel = new THREE.MeshLambertMaterial({ color: 0xffd21f });
  const metal = new THREE.MeshLambertMaterial({ color: 0xc4c9d2 }), lamps = new THREE.MeshBasicMaterial({ color: 0xff2a1f });
  [-1, 1].forEach((sd) => {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.7, 0.8), dark); pil.position.set(0, 0.85, sd * 2.3);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 0.9), yel); cap.position.set(0, 1.77, sd * 2.3);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), lamps); lamp.position.set(0, 2.1, sd * 2.3);
    group.add(pil, cap, lamp);
  });
  const rotor = new THREE.Group();
  rotor.position.set(0, 1.55, 0);
  rotor.add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.1, 14).rotateZ(Math.PI / 2), metal));
  for (let i = 0; i < 3; i++) {
    const pv = new THREE.Group();
    pv.rotation.x = (i * Math.PI * 2) / 3;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 1.6, 8), metal); arm.position.y = 0.8;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), yel); tip.position.y = 1.6;
    pv.add(arm, tip); rotor.add(pv);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 4.6, 8).rotateX(Math.PI / 2), dark);
  axle.position.set(0, 1.55, 0);
  const sign = labelSprite('ÁREA RESTRITA', 7, 1.75); sign.position.set(0, 4.3, 0);
  group.add(rotor, axle, sign);
  return { group, rotor, lamps };
}

function buildSecret() {
  const s = secret, zS = s.zS, zE = s.zE, W = PT.lanes * PT.laneW, x0 = -5.1 - W, x1 = -4.7;
  s.spawned = true;
  const grp = (s.group = new THREE.Group());
  const off = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };

  // 1) as 4 faixas extras à esquerda (com "funil" na entrada)
  const strip = new THREE.Mesh(flatGeo([
    [[x1, zS + PT.taper], [x1, zS], [x0, zS]],
    [[x0, zS], [x1, zS], [x1, zE]],
    [[x0, zS], [x1, zE], [x0, zE]],
  ], (x, z) => [Math.min(1, (x - x0) / W), -z / 10]), new THREE.MeshLambertMaterial({ map: stripTexture(), side: THREE.DoubleSide, ...off }));
  strip.position.y = 0.04;
  grp.add(strip);

  // 2) barreira listrada fechando as 2 faixas de dentro (só as 2 de fora levam à curva)
  const matR = new THREE.MeshLambertMaterial({ color: 0xe4342c }), matW = new THREE.MeshLambertMaterial({ color: 0xf2f2f2 });
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.0, 0.8), i % 2 ? matW : matR);
    b.position.set(-12 + 0.86 + i * 1.725, 0.5, zE + 0.4);
    grp.add(b);
  }

  // 3) o ramal: curva de 90° (arco) + reta até a catraca
  const br = (s.branch = new THREE.Group());
  const C = { x: -17 - PT.R, z: zE };
  const asph = new THREE.MeshLambertMaterial({ color: 0x3a3a3e, ...off });
  const white = new THREE.MeshBasicMaterial({ color: 0xf2f2f2, ...off, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const arc = new THREE.Mesh(new THREE.RingGeometry(PT.R - 3.4, PT.R + 3.4, 48, 1, 0, Math.PI / 2).rotateX(-Math.PI / 2), asph);
  arc.position.set(C.x, 0.04, C.z);
  br.add(arc);
  for (let i = 0; i < 8; i++) {
    const a0 = (i / 8) * (Math.PI / 2) + 0.03, da = (Math.PI / 2 / 8) * 0.55;
    const d = new THREE.Mesh(new THREE.RingGeometry(PT.R - 0.11, PT.R + 0.11, 4, 1, a0, da).rotateX(-Math.PI / 2), white);
    d.position.set(C.x, 0.05, C.z);
    br.add(d);
  }
  const gateX = C.x - PT.run, zr = C.z - PT.R, len = PT.run + 6;
  const st = new THREE.Mesh(new THREE.PlaneGeometry(len, 6.8).rotateX(-Math.PI / 2), asph);
  st.position.set(C.x - len / 2, 0.04, zr);
  br.add(st);
  for (let x = C.x - 4; x > gateX - 2; x -= 8) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 0.22).rotateX(-Math.PI / 2), white);
    d.position.set(x, 0.05, zr);
    br.add(d);
  }
  s.gate = buildGate();
  s.gate.group.position.set(gateX, 0, zr);
  br.add(s.gate.group);
  grp.add(br);
  scene.add(grp);

  for (let i = scenery.length - 1; i >= 0; i--) {      // limpa árvores/pedras que já estavam no caminho
    const o = scenery[i];
    if (o.mesh.position.x < 0 && o.z < zS + 30 && o.z > zE - PT.R - 30) { scene.remove(o.mesh); scenery.splice(i, 1); }
  }
}

function updateSecret(P) {                             // roda a cada frame da fase 1; true = o update normal deve parar
  const s = secret;
  if (!s.spawned && cz - 175 < s.zS + 40) buildSecret();
  if (!s.spawned) return false;
  if (cz < s.zE - 45) { scene.remove(s.group); disposeTree(s.group); secret = null; return false; }   // passou direto
  const ok = !pu && mode === 'car';
  if (ok && invuln <= 0 && Math.abs(cz - s.zE) < 1.6 && P.x > -12.2 && P.x < -5.6) { explode(P.x, P.y, cz); return true; }   // bateu na barreira
  if (ok && !s.used && cz <= s.zE && P.x < -12.4) { startPortal(); return true; }
  return false;
}

function startPortal() {
  const s = secret, P = carObj.position;
  Object.keys(keys).forEach((k) => (keys[k] = false));
  hud.warn.classList.add('hidden');
  cz = s.zE; P.z = cz;
  const C = { x: -17 - PT.R, z: s.zE };
  portal = { phase: 'turn', th: 0, t: 0, v: Math.max(speed, 15), C, dx0: P.x + 17, stopX: C.x - PT.run + 6.5, beep: 0, asked: false };
  sfx.skid();
}
function askCode(pt) {
  const cb = (code) => {
    if (portal !== pt) return;
    if (code === SECRET_CODE) {
      pt.phase = 'open'; pt.t = 0;
      secret.gate.lamps.color.setHex(0x35ff6a);
      sfx.power(); say('ACESSO LIBERADO!', 2500);
    } else if (code === LEVEL_SELECT_CODE && Game.onWorldMenu) {
      pt.phase = 'menu'; pt.t = 0;                     // espera a escolha da fase (o carro fica parado na catraca)
      secret.gate.lamps.color.setHex(0xffd21f);
      Game.onWorldMenu(DesertWorld, (lv) => {
        if (portal !== pt) return;
        if (lv) {
          pt.pick = lv; pt.phase = 'open'; pt.t = 0;
          secret.gate.lamps.color.setHex(0x35ff6a);
          sfx.power(); say('ACESSO LIBERADO!', 2500);
        } else { pt.phase = 'deny'; pt.t = 0; pt.denyT = 0.2; }   // "Voltar": o carro dá ré
      });
    } else {
      pt.phase = 'deny'; pt.t = 0; pt.denyT = 0.2;
      if (code !== null) {
        pt.denyT = 0.9;
        tone(170, 0.18, 'square', 0.14, 140); tone(120, 0.35, 'square', 0.14, 90, 0.2);
        setFade('#ff2a1f', 0.4, 0); setTimeout(() => setFade('#ff2a1f', 0, 500), 80);
        say('SENHA INCORRETA!', 2500);
      }
    }
  };
  if (Game.onKeypad) Game.onKeypad(cb); else cb(window.prompt('Senha:'));
}
function enterWorld(world, lv = 1) {
  start(lv, { world });
  setFade('#fff6dd', 1, 0);
  setTimeout(() => setFade('#fff6dd', 0, 1400), 80);
}
function endPortalReturn() {                           // voltou de ré para a estrada: jogo normal; a saída secreta fecha
  const s = secret, P = carObj.position;
  portal = null; s.used = true;
  if (s.branch) { s.group.remove(s.branch); disposeTree(s.branch); s.branch = null; s.gate = null; }
  lane = 0; speed = 3; cz = P.z;
  carObj.rotation.set(0, 0, 0); P.set(laneX(0), 0, cz);
  say('Voltando para a estrada...', 2500);
}

function updatePortal(dt) {
  const pt = portal, s = secret, P = carObj.position, C = pt.C, HP = Math.PI / 2, zr = C.z - PT.R;
  const smooth = (u) => u * u * (3 - 2 * u);
  const onArc = (th, r) => { P.set(C.x + r * Math.cos(th), 0, C.z - r * Math.sin(th)); carObj.rotation.y = th; cz = P.z; };
  const beep = () => { if ((pt.beep -= dt) <= 0) { sfx.beep(); pt.beep = 0.45; } };
  pt.t += dt;
  updateParticles(dt);
  const g = s.gate;
  if (g && (pt.phase === 'ask' || pt.phase === 'deny')) g.lamps.color.setHex(Math.floor(pt.t * (pt.phase === 'deny' ? 8 : 2)) % 2 ? 0xff2a1f : 0x661510);

  if (pt.phase === 'turn') {                           // curva de 90° em arco
    pt.v += (15 - pt.v) * Math.min(1, 2.5 * dt);
    const r = PT.R + pt.dx0 * (1 - pt.th / HP);
    pt.th = Math.min(HP, pt.th + (pt.v * dt) / r);
    onArc(pt.th, PT.R + pt.dx0 * (1 - pt.th / HP));
    if (pt.th >= HP) pt.phase = 'run';
  } else if (pt.phase === 'run') {                     // reta até a catraca, freando
    const dist = P.x - pt.stopX;
    pt.v = Math.min(pt.v + 8 * dt, 17, Math.max(1.2, Math.sqrt(10 * Math.max(dist, 0))));
    carObj.rotation.y = HP; P.x -= pt.v * dt; P.z = zr; cz = zr;
    if (dist <= 0.25) { pt.v = 0; pt.phase = 'ask'; pt.t = 0; }
  } else if (pt.phase === 'ask') {
    if (!pt.asked) { pt.asked = true; askCode(pt); }
  } else if (pt.phase === 'deny') {
    if (pt.t >= pt.denyT) { pt.phase = 'rev1'; pt.t = 0; pt.beep = 0; g.lamps.color.setHex(0xff2a1f); }
  } else if (pt.phase === 'rev1') {                    // dá ré pela reta
    pt.v = Math.max(pt.v - 10 * dt, -13);
    P.x -= pt.v * dt; beep();
    if (P.x >= C.x) { P.x = C.x; pt.phase = 'rev2'; }
  } else if (pt.phase === 'rev2') {                    // dá ré pelo arco
    pt.th = Math.max(0, pt.th + (pt.v * dt) / PT.R);
    onArc(pt.th, PT.R); beep();
    if (pt.th <= 0) { pt.phase = 'rejoin'; pt.t = 0; }
  } else if (pt.phase === 'rejoin') {                  // volta de ré para a faixa da esquerda da estrada
    const u = Math.min(1, pt.t / 1.6), e = smooth(u);
    pt.v += (-5 - pt.v) * Math.min(1, 4 * dt);
    P.set(-17 + (laneX(0) + 17) * e, 0, s.zE + 12 * e); cz = P.z;
    carObj.rotation.y = 0.35 * Math.sin(Math.PI * u); beep();
    if (u >= 1) { endPortalReturn(); return; }
  } else if (pt.phase === 'open') {                    // senha certa: braços giram e recolhem
    const k = Math.max(0.03, 1 - smooth(Math.min(1, pt.t / 1.1)));
    g.rotor.rotation.x += (3 + 16 * Math.min(1, pt.t / 0.5)) * dt;
    g.rotor.scale.set(1, k, k);
    if (pt.t >= 1.3) { pt.phase = 'pass'; pt.t = 0; }
  } else if (pt.phase === 'pass') {                    // atravessa e some na luz
    g.rotor.rotation.x += 12 * dt;
    pt.v = Math.min(pt.v + 9 * dt, 14);
    P.x -= pt.v * dt;
    if (!pt.fading && pt.t > 0.7) { pt.fading = true; setFade('#fff6dd', 1, 900); }
    if (pt.t >= 1.8) { enterWorld(DesertWorld, pt.pick || 1); return; }
  }
  speed = Math.abs(pt.v);
  if (eng) eng.update(speed);
  hud.speed.textContent = Math.round(speed * 3.6 * 1.5) + ' km/h';
}


/* ================= CHEFÃO DO DESERTO (desert_boss.js) ================= */
function startDesertBoss(fromLanding) {             // fase 4 do deserto pousou: a rua quebra e começa a fase 5
  level = 5; LV = curWorld.levels[5];
  FINISH = LV.finish; STOP_Z = -(FINISH + 16); CRUISE = LV.cruise; MIN_SPEED = LV.min; MAX_SPEED = LV.max;
  clearWorld(); finishing = false; intro = null; invuln = 0; pu = null; lz = null; revived = false;
  setNight(true); setTerrain();
  DB.begin(fromLanding);
}
const DB = createDesertBoss({
  THREE, scene, camera, hemi, sun, keys, rnd, pick, sfx, tone, noise, hud, students, makeStudent, makeFire, burst, say, setFade,
  explode, setMusic, updateParticles,
  get templates() { return templates; }, get ground() { return ground; }, get road() { return road; },
  get carObj() { return carObj; }, get jetModel() { return jetModel; }, get stars() { return stars; }, get streaks() { return streaks; },
  get cz() { return cz; }, set cz(v) { cz = v; },
  get speed() { return speed; }, set speed(v) { speed = v; },
  get lane() { return lane; }, set lane(v) { lane = v; },
  camSnap: () => { camSnap = true; },
  shake: (v) => { shake = Math.max(shake, v); },
  engine: (on) => (on ? engineForMode() : stopEngine()),
  prep: () => { mode = 'plane'; lane = 4; setModel(); engineForMode(); camSnap = true; },
  win: (text) => { state = 'won'; stopEngine(); setTimeout(() => Game.onEnd && Game.onEnd('win', 4, false, text), 900); },
});

/* ================= LOOP ================= */
const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  waveT += dt * tsW;
  waveAmp = waveBase * (0.75 + 0.55 * Math.pow(Math.max(0, Math.sin(waveT * 0.27)), 2));   // de tempos em tempos vem uma marola maior
  if (radarOn && state !== 'playing') setRadar(false);
  if (state === 'playing') update(dt);
  else if (state === 'dead') {
    updateParticles(dt);
    deadT += dt;
    if (deadInfo.fall && fallAnim && carObj.visible) {          // despenca na fenda girando
      fallAnim.v += 40 * dt;
      carObj.position.y -= fallAnim.v * dt;
      carObj.rotation.x += fallAnim.sp * dt; carObj.rotation.z += fallAnim.sp * 0.6 * dt;
      if (carObj.position.y < -24) carObj.visible = false;
    }
    if (deadInfo.boss) setFade('#000', Math.max(0, Math.min(1, (deadT - 0.9) / 0.9)), 0);   // tudo preto
    if (deadInfo.boat && !uw && deadT > 0.7) {      // o barco afunda: tudo azul com partículas
      setUnderwater(true); camSnap = true;
      bubbles(deadInfo.x, -4, deadInfo.z, 70);
    }
    if (!deadShown && deadT > (deadInfo.boat ? 1.4 : deadInfo.fall ? 1.2 : 0.2)) showStudents();
    deadSprites.forEach((m) => {
      const r = m.userData.run;
      if (m.position.z < r.tz) { m.position.z = Math.min(r.tz, m.position.z + 32 * dt); m.position.y = r.base + r.h / 2 + Math.abs(Math.sin(deadT * 11)) * 0.3; }
      else m.position.y = r.base + r.h / 2;
    });
    deadFires.forEach((w) => {
      const m = w.userData.owner;
      w.position.set(m.position.x, m.position.y - m.userData.run.h / 2, m.position.z);
      w.userData.f.scale.z = 0.7 + Math.random() * 0.8;
    });
    if ((endTimer -= dt) <= 0) { state = 'idle'; Game.onEnd && Game.onEnd('lose', level, LV.bossFight ? false : !revived); }
  }
  if (ground) ground.position.z = road.position.z = Math.round(cz / 10) * 10;
  if (carObj) {
    const P = carObj.position, plane = mode === 'plane', boat = mode === 'boat';
    const k = 1 - Math.exp(-7 * dt);
    camFk += ((fkCur ? 1 : 0) - camFk) * k;            // na curva da bifurcação a câmera acompanha mais o carro
    let ty = ((LV.gecko || lz || LV.mirage) ? Math.max(0, P.y) * 0.5 : P.y) + (plane ? 5.5 : boat ? 9 : 4.3), tOff = plane ? 13 : boat ? 19 : 9.5;
    if (uw) { ty = -5.5; tOff = 12; }
    if (boss && boss.air) { ty = P.y + 5.5; tOff = 15; }
    const hd = portal ? carObj.rotation.y : 0, sn = Math.sin(hd), cs = Math.cos(hd);   // cena da curva: câmera atrás do carro, na direção dele
    if (portal) {
      const bx = P.x + sn * 9.5, bz = P.z + cs * 9.5;
      if (camSnap) { camera.position.set(bx, ty, bz); camSnap = false; }
      else { camera.position.x += (bx - camera.position.x) * k; camera.position.y += (ty - camera.position.y) * k; camera.position.z += (bz - camera.position.z) * k; }
      camOff = 9.5;
    } else if (camSnap) { camera.position.set(P.x * (0.6 + 0.35 * camFk), ty, cz + tOff); camOff = tOff; camSnap = false; }
    else {
      camOff += (tOff - camOff) * k;
      camera.position.x += (P.x * (0.6 + 0.35 * camFk) - camera.position.x) * k;
      camera.position.y += (ty - camera.position.y) * k;
      camera.position.z = cz + camOff;
    }
    if (shake > 0) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; shake = Math.max(0, shake - dt * 2.5); }
    if (portal) camera.lookAt(P.x - sn * 16, P.y + 1.2, P.z - cs * 16);
    else camera.lookAt(P.x * (0.3 + 0.55 * camFk), uw ? -5.5 : P.y + (plane ? 1.5 : boat ? 0.5 : 1.2), cz - (boat ? 8 : 16));
    if (stars) stars.position.copy(camera.position);
  }
  if (boss && boss.horiz) placeHorizon();
  if (water && water.visible) updateWater();
  renderer.render(scene, camera);
}
loop();

function stop() {                               // Ctrl+E: sai da partida (ui.js mostra o menu principal)
  state = 'idle';
  stopEngine();
  setMusic(null);
  clearAll();
  setFade('#000', 0, 0);
  hud.warn.classList.add('hidden'); hud.hint.classList.add('hidden'); hud.ammo.classList.add('hidden');
}

export const Game = { stop, onEnd: null, onAd: null, onKeypad: null, onWorldMenu: null, inSecret: () => !!curWorld, loadAssets, start, resume, revive };
