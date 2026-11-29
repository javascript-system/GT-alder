// desert_boss.js — FASE 5 (CHEFÃO) do mundo do deserto.
// Caverna de lava (tudo feito em código), Leo (caça) e Henrique (lagartixa vermelha gigante).
// O game.js só chama: begin(deLanding), update(dt) e clear(). Para ajustar a dificuldade, mexa nas constantes abaixo.
const CH = 50, NCH = 8;                     // pedaços da caverna: comprimento (m) e quantidade
const W = 34, CEIL = 64, CY = 26;           // meia largura, altura do teto e altura de voo (a lava fica em y = 0)
const LANE = Array.from({ length: 9 }, (_, i) => (i - 4) * 3);   // as 9 filas
const PHW = 1.5;                            // meia largura de colisão do jato
const CRUISE = 86, MIN_SPD = 38, MAX_SPD = 118;
const ROUND_TIME = [30, 32, 34, 36];        // segundos de luta antes de aparecer a próxima lagartixa dourada
const MISSILES_PER_PICKUP = 1;              // mísseis ganhos a cada míssil pego (são 4 acertos no total: 2 em cada)
const HITS_TO_KILL = 2;
const TIME_DUR = 8;                         // relógio dourado: segundos (reais) com o tempo parado
const TIME_WORLD = 0.18;                    // velocidade dos ataques durante o tempo parado (1 = normal)
const TIME_CAR = 0.6;                       // velocidade do seu jato/lagartixa durante o tempo parado
const END_TEXT = 'Aldemir se sacrificou por todos os professores, valeu a pena?';

export function createDesertBoss(C) {
  const THREE = C.THREE, keys = C.keys, rnd = C.rnd, pick = C.pick;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  let S = null, K = null, bossAudio = null;
  const warnEls = [], barEls = [];

  /* ================= recursos compartilhados (criados 1 vez) ================= */
  function canvasTex(size, draw, rx = 1, ry = 1) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    draw(cv.getContext('2d'), size);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  function gridGeo(nu, nv, fn) {                       // malha nu x nv; fn(u, v, i) -> [x, y, z, uvU, uvV]
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = fn(i / nu, j / nv, i); pos.push(p[0], p[1], p[2]); uv.push(p[3], p[4]); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, c = a + nu + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  function getKit() {
    if (K) return K;
    const rockTex = canvasTex(256, (g, s) => {
      g.fillStyle = '#4a3f38'; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 900; i++) { const v = (40 + Math.random() * 55) | 0; g.globalAlpha = 0.5; g.fillStyle = `rgb(${v + 16},${v + 8},${v})`; g.fillRect(Math.random() * s, Math.random() * s, 2 + Math.random() * 12, 2 + Math.random() * 12); }
      g.globalAlpha = 1; g.strokeStyle = 'rgba(12,6,4,.75)'; g.lineWidth = 2;
      for (let i = 0; i < 28; i++) { let x = Math.random() * s, y = Math.random() * s; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (Math.random() - 0.5) * 50; y += (Math.random() - 0.5) * 50; g.lineTo(x, y); } g.stroke(); }
    });
    const lavaTex = canvasTex(512, (g, s) => {           // lava: brasa laranja com placas escuras de crosta e bordas incandescentes
      g.fillStyle = '#ff5a00'; g.fillRect(0, 0, s, s);
      for (let i = 0; i < 600; i++) { g.globalAlpha = 0.35; g.fillStyle = Math.random() < 0.5 ? '#ffc030' : '#ff8a10'; g.beginPath(); g.arc(Math.random() * s, Math.random() * s, 2 + Math.random() * 8, 0, 6.3); g.fill(); }
      g.globalAlpha = 1;
      for (let i = 0; i < 46; i++) {
        const cx = Math.random() * s, cy = Math.random() * s, r = 26 + Math.random() * 34, dark = Math.random() < 0.5 ? '#2a0a04' : '#3d1207';
        const pts = Array.from({ length: 9 }, (_, k) => { const a = (k / 9) * 6.283, rr = r * (0.65 + Math.random() * 0.35); return [Math.cos(a) * rr, Math.sin(a) * rr]; });
        for (const ox of [-s, 0, s]) for (const oy of [-s, 0, s]) {
          g.beginPath();
          pts.forEach(([px, py], k) => (k ? g.lineTo(cx + ox + px, cy + oy + py) : g.moveTo(cx + ox + px, cy + oy + py)));
          g.closePath(); g.fillStyle = dark; g.fill(); g.strokeStyle = 'rgba(255,200,70,.55)'; g.lineWidth = 3; g.stroke();
        }
      }
    }, (2 * W + 20) / 40, 520 / 40);
    const wallGeo = (side) => gridGeo(10, 14, (u, v, i) => {      // paredão irregular (periódico em z: emenda sem costura)
      const z = -CH * u, y = -3 + (CEIL + 20) * v, jit = i > 0 && i < 10 ? Math.random() * 2 : 0;
      const b = 4.5 + 2.4 * Math.sin(Math.PI * 4 * u + 1.3 * v + (side > 0 ? 1.7 : 0)) + 1.8 * Math.sin(Math.PI * 6 * u + 3 * v + 0.5) + jit;
      return [side * (W - b), y, z, z / 18, y / 18];
    });
    const ceilGeo = () => gridGeo(10, 12, (u, v, i) => {
      const x = (v - 0.5) * 2 * (W + 10), z = -CH * u, jit = i > 0 && i < 10 ? (Math.random() - 0.5) * 3 : 0;
      return [x, CEIL + 2.5 * Math.sin(Math.PI * 4 * u + x * 0.09) + jit, z, z / 18, x / 18];
    });
    const add = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const body = new THREE.CylinderGeometry(0.32, 0.32, 3.2, 8); body.rotateX(Math.PI / 2);
    const nose = new THREE.ConeGeometry(0.32, 1, 8); nose.rotateX(-Math.PI / 2); nose.translate(0, 0, -2.1);
    const gy = new THREE.CylinderGeometry(1, 1.25, 1, 16, 1, true); gy.translate(0, 0.5, 0);
    const ring = new THREE.RingGeometry(3.4, 4.8, 32); ring.rotateX(-Math.PI / 2);
    K = {
      rockMat: new THREE.MeshLambertMaterial({ map: rockTex, side: THREE.DoubleSide }),
      pilMat: new THREE.MeshLambertMaterial({ map: rockTex, color: 0xb8a898 }),
      lavaTex, lavaMat: new THREE.MeshBasicMaterial({ map: lavaTex }),
      wallL: [0, 1, 2].map(() => wallGeo(-1)), wallR: [0, 1, 2].map(() => wallGeo(1)), ceil: [0, 1, 2].map(ceilGeo),
      stal: new THREE.ConeGeometry(1, 1, 6), rockG: new THREE.DodecahedronGeometry(1, 0),
      gyG: gy, gyOut: add(0xff7a18, 0.8), gyIn: add(0xffe080, 0.9), ringG: ring, ringMat: add(0xff2a1f, 0.85),
      ghost: add(0xb04bff, 0.6),
      mBody: body, mNose: nose, mBodyMat: new THREE.MeshBasicMaterial({ color: 0xd8d8e0 }), mNoseMat: new THREE.MeshBasicMaterial({ color: 0xff3a2a }),
      glow: canvasTex(64, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.4)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); }),
      crack: new THREE.MeshBasicMaterial({ color: 0x050302 }), gateMat: add(0xff2a1f, 0.2), shG: (() => { const c = new THREE.CircleGeometry(1, 28); c.rotateX(-Math.PI / 2); return c; })(), shMat: add(0xfff0c0, 0.5),
      sand: new THREE.MeshLambertMaterial({ color: 0xc9a85a }), road: new THREE.MeshLambertMaterial({ color: 0x55565c }),
    };
    return K;
  }

  /* ================= utilidades ================= */
  function tint(obj, hex, emi = 0) {                   // cor única (clona os materiais: os templates não mudam)
    obj.traverse((m) => {
      if (!m.isMesh) return;
      const ms = [].concat(m.material).map((mt) => { const n = mt.clone(); n.map = null; n.color.setHex(hex); if (emi && n.emissive) n.emissive.setHex(emi); n.needsUpdate = true; return n; });
      m.material = ms.length === 1 ? ms[0] : ms;
    });
    return obj;
  }
  function glowEm(obj, k) { obj.traverse((m) => { if (m.isMesh) [].concat(m.material).forEach((mt) => { if (mt.emissive) mt.emissive.setRGB(k, k * 0.7, k * 0.4); }); }); }
  function glowSprite(hex, size) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: K.glow, color: hex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
    s.scale.set(size, size, 1);
    return s;
  }
  function makeMissile(sc = 1) {                       // nariz para -Z, chama para +Z
    const g = new THREE.Group(), f = C.makeFire(2.2, 0.35);
    g.scale.setScalar(sc);
    f.position.z = 1.6;
    g.add(new THREE.Mesh(K.mBody, K.mBodyMat), new THREE.Mesh(K.mNose, K.mNoseMat), f);
    g.userData.fire = f;
    return g;
  }
  function mkWarn(txt = '!', color = '#ff2a1f', size = 84) {   // cada ataque tem seu próprio sinal (glifo + cor)
    const e = document.createElement('div');
    e.className = 'bwarn'; e.textContent = txt; e.style.color = color; e.style.fontSize = size + 'px';
    document.body.appendChild(e); warnEls.push(e);
    return e;
  }
  function bars(on) {                                  // faixas pretas de cinema
    if (!barEls.length) ['top', 'bottom'].forEach((p) => { const d = document.createElement('div'); d.style.cssText = `position:fixed;left:0;right:0;${p}:0;height:0;background:#000;z-index:5;pointer-events:none;transition:height .6s`; document.body.appendChild(d); barEls.push(d); });
    barEls.forEach((d) => { d.style.height = on ? '11vh' : '0'; });
  }
  function flash(c = '#fff', op = 0.6) { C.setFade(c, op, 0); setTimeout(() => C.setFade(c, 0, 350), 60); }
  function dropWarn(e) { if (!e) return; e.remove(); const i = warnEls.indexOf(e); if (i >= 0) warnEls.splice(i, 1); }
  function putWarn(e, x, y, z) {
    if (!e) return;
    const v = V3(x, y, z).project(C.camera), ok = v.z < 1 && Math.abs(v.x) < 1.15;
    e.style.display = ok ? '' : 'none';
    e.style.left = ((v.x + 1) / 2) * innerWidth + 'px';
    e.style.top = ((1 - v.y) / 2) * innerHeight + 'px';
  }
  const zhit = (z, pz, R) => { const a = z - C.cz, b = pz - S.pcz; return Math.min(a, b) <= R && Math.max(a, b) >= -R; };   // colisão em z (varre o passo do frame)
  const laneNear = (d = [-2, -1, 0, 0, 1, 2]) => clamp(C.lane + pick(d), 0, 8);
  const alive = () => ['leo', 'hen'].filter((k) => !S.dead[k]);
  const hits = () => S.hits.leo + S.hits.hen;

  function die(hard) {                                 // morreu: o game.js mostra "Aldemir morreu" (tela preta + mensagem)
    if (S.over) return;
    if (!hard && S.shield && S.form === 'jet') { breakShield(); return; }   // o escudo dourado toma 1 batida
    S.over = true;
    S.gl.visible = false;
    const P = C.carObj.position;
    C.explode(P.x, Math.max(P.y, 1), C.cz);
  }
  const hurt = () => (S.phase === 'collapse' ? blast() : S.inv > 0 ? undefined : die());

  /* ================= caverna ================= */
  function buildCave() {
    const cave = new THREE.Group(), cz = C.cz;
    S.chunks = [];
    for (let k = 0; k < NCH; k++) {
      const c = new THREE.Group(), v = k % 3;
      c.add(new THREE.Mesh(K.wallL[v], K.rockMat), new THREE.Mesh(K.wallR[v], K.rockMat), new THREE.Mesh(K.ceil[v], K.rockMat));
      for (let i = 0; i < 6; i++) {                    // estalactites
        const h = rnd(8, 22), r = rnd(2, 4.5), m = new THREE.Mesh(K.stal, K.rockMat);
        m.scale.set(r, h, r); m.rotation.x = Math.PI; m.position.set(rnd(-W + 8, W - 8), CEIL + 1 - h / 2, -rnd(0, CH));
        c.add(m);
      }
      for (let i = 0; i < 4; i++) {                    // estalagmites perto das paredes
        const h = rnd(10, 32), r = rnd(2.5, 5), m = new THREE.Mesh(K.stal, K.rockMat);
        m.scale.set(r, h, r); m.position.set((i % 2 ? 1 : -1) * rnd(22, 31), h / 2 - 2, -rnd(0, CH));
        c.add(m);
      }
      c.position.z = cz + 60 - k * CH;
      cave.add(c); S.chunks.push(c);
    }
    const lava = new THREE.Mesh(new THREE.PlaneGeometry(2 * W + 20, 520), K.lavaMat);
    lava.rotation.x = -Math.PI / 2; cave.add(lava); S.lava = lava;
    const n = 180, ep = new Float32Array(n * 3);       // brasas subindo
    for (let i = 0; i < n; i++) ep.set([rnd(-W, W), rnd(0, CEIL), cz - rnd(0, 260)], i * 3);
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(ep, 3));
    S.embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: 0xff9a3c, size: 0.7, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    S.embers.frustumCulled = false;
    cave.add(S.embers);
    cave.visible = false;
    S.cave = cave; S.root.add(cave);
  }
  function caveLook() {
    const sc = C.scene;
    sc.background = new THREE.Color(0x120402);
    sc.fog.color.setHex(0x2a0c06); sc.fog.near = 45; sc.fog.far = 240;
    C.hemi.color.setHex(0x8a7a78); C.hemi.groundColor.setHex(0xff6a20); C.hemi.intensity = 1.5;
    C.sun.intensity = 0.35; C.sun.color.setHex(0xffb080);
    C.ground.visible = false; C.road.visible = false;
    if (C.stars) C.stars.visible = false;
    if (C.streaks) C.streaks.visible = false;
  }
  function updCave(dt) {
    const cz = C.cz;
    S.chunks.forEach((c) => { if (c.position.z - CH > cz + 60) c.position.z -= NCH * CH; });
    S.lava.position.set(0, 0, cz - 220);
    K.lavaTex.offset.y = -(cz - 220) / 40 - S.time * 0.012;
    const a = S.embers.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) {
      let y = a.getY(i) + (3 + (i % 5)) * dt, z = a.getZ(i);
      if (y > CEIL) y = 0;
      if (z > cz + 25) z -= 285;
      a.setY(i, y); a.setZ(i, z);
    }
    a.needsUpdate = true;
  }

  /* ================= personagens ================= */
  function makeLeo() {                                 // Leo: caça escuro com chama (sem mostrar quem está dentro)
    const g = new THREE.Group(), jet = tint(C.templates.jet.clone(true), 0x3a3f4c, 0x120406), f = C.makeFire(3.6, 0.8);
    jet.scale.setScalar(1.4); f.position.set(0, 0.4, 3.4);
    g.add(jet, f); g.userData.fire = f;
    return g;
  }
  function makeLiz() {                                 // Henrique: lagartixa vermelha gigante com um jato nas costas
    const root = new THREE.Group(), body = tint(C.templates.lizard.clone(true), 0xc4261d, 0x300403);
    const sz = new THREE.Box3().setFromObject(body).getSize(V3()), k = 16 / Math.max(sz.x, sz.z, 0.01), h = sz.y * k;
    body.scale.setScalar(k);
    const jet = tint(C.templates.jet.clone(true), 0x40444f, 0x100508), f = C.makeFire(4, 0.9);
    jet.scale.setScalar(1.8); jet.position.set(0, h * 0.9, 0); f.position.set(0, h * 0.9 + 0.3, 4.6);
    root.add(body, jet, f); root.userData.fire = f;
    return root;
  }

  /* ================= início / fim ================= */
  function begin(fromLanding) {
    clear();
    getKit();
    C.prep();                                          // modo avião (jato), faixa central, motor
    const root = new THREE.Group();
    C.scene.add(root);
    S = {
      root, phase: fromLanding ? 'crack' : 'fall', t: 0, time: 0, form: 'jet', over: false, pcz: C.cz,
      hits: { leo: 0, hen: 0 }, dead: { leo: false, hen: false }, stock: 0, round: 0, roundT: ROUND_TIME[0],
      lock: 0, grace: 0, lastLane: 4, roll: null, rise: null, y0: CEIL - 6, jv: 0,
      cd: { msl: 3.5, prop: 6, gey: 14, clone: 20, shield: rnd(14, 22), clock: rnd(24, 34) },
      shield: false, inv: 0, shItem: null, tmItem: null, ts: { on: false, left: 0, tick: 0, alt: false },
      rocks: [], geysers: [], clones: [], cmarks: [], pshots: [], blasts: [], reload: 0, vol: null, mm: null, jz: C.cz, gate: null, slow: 0, props: [], outs: [], warns: [], ins: [], shots: [], wrecks: [], pil: [],
      gold: null, pk: null, salvo: null, lz: null, collapseIn: 0, deb: 0, gey: 0,
    };
    bossAudio = bossAudio || Object.assign(new Audio('desert_boss.mp3'), { loop: true, volume: 0.6 });
    C.setMusic(bossAudio);
    S.gl = tint(C.templates.lizard.clone(true), 0xffc928, 0x6a4a00);    // lagartixa dourada (você, no parkour)
    S.gl.scale.setScalar(1.5); S.gl.visible = false; root.add(S.gl);
    K.lavaMat.color.setHex(0xffffff);
    S.aura = makeAura(); S.aura.visible = false; C.carObj.add(S.aura);
    buildCave();
    S.leo = { g: makeLeo(), x: 19, y: CY + 4, rz: -58, mode: 'idle', t: 0, D: 160, p1: [4], p2: [4], spawned: false, flash: 0 };
    S.liz = { root: makeLiz(), x: -30, y: 28, z: C.cz - 80, mode: 'wall', side: -1, t: 0, next: 8, slam: 1, lt: 0, wz: 0, x0: 0, y0: 0, warn: null, flash: 0, e: new THREE.Euler(), q: new THREE.Quaternion() };
    S.liz.root.quaternion.setFromEuler(new THREE.Euler(0, 0, -Math.PI / 2, 'YXZ'));
    S.liz.root.position.set(S.liz.x, S.liz.y, S.liz.z);
    root.add(S.leo.g, S.liz.root);
    S.leo.g.visible = S.liz.root.visible = false;
    const P = C.carObj.position;
    C.lane = 4; S.lastLane = 4;
    D.on = true;
    if (fromLanding) {
      P.set(0, 0, C.cz); C.carObj.rotation.set(0, 0, 0);
      S.cracks = new THREE.Group(); root.add(S.cracks);
      for (let i = 0; i < 9; i++) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 1), K.crack);
        c.position.set(P.x + rnd(-7, 7), 0.06, P.z - rnd(2, 40)); c.rotation.y = rnd(-0.7, 0.7); c.userData.len = rnd(14, 40); c.scale.z = 0.01;
        S.cracks.add(c);
      }
    } else {
      enterCave();
      C.setFade('#000', 1, 0); setTimeout(() => C.setFade('#000', 0, 800), 80);
    }
    bars(true);
    C.say('CHEFÃO: a caverna é a sua última chance!', 4000);
  }
  function enterCave() {                               // sai da cena da rua e entra na caverna, já em queda
    if (S.tiles) { S.root.remove(S.tiles); S.tiles = null; }
    if (S.cracks) { S.root.remove(S.cracks); S.cracks = null; }
    caveLook(); S.cave.visible = true;
    S.leo.g.visible = S.liz.root.visible = true;
    const P = C.carObj.position;
    P.set(LANE[4], S.y0, C.cz);
    C.carObj.rotation.set(-1.15, 0, 0);
    S.phase = 'fall'; S.t = 0; C.speed = 50;
    C.setFade('#000', 0, 600); C.camSnap(); C.shake(0.6);
  }
  function clear() {
    if (S) { C.scene.remove(S.root); if (S.aura) C.carObj.remove(S.aura); C.carObj.visible = true; if (bossAudio) bossAudio.playbackRate = 1; }
    warnEls.slice().forEach(dropWarn); barEls.splice(0).forEach((d) => d.remove());
    S = null; D.on = false;
    C.setFade('#000', 0, 0);
  }

  /* ================= cena da rua quebrando (vindo do pouso da fase 4) ================= */
  function startTiles() {
    const P = C.carObj.position, geo = new THREE.BoxGeometry(8, 3, 8);
    S.tiles = new THREE.Group(); S.tl = [];
    C.ground.visible = false;
    for (let ix = -6; ix < 6; ix++) for (let iz = 0; iz < 22; iz++) {
      const x = ix * 8 + 4, z = P.z + 36 - iz * 8 - 4, m = new THREE.Mesh(geo, Math.abs(x) < 8 ? K.road : K.sand);
      m.position.set(x, -1.5, z); S.tiles.add(m);
      S.tl.push({ m, vy: 0, delay: Math.hypot(x - P.x, z - P.z) * 0.014 + Math.random() * 0.2, rx: rnd(-2, 2), rz: rnd(-2, 2) });
    }
    S.root.add(S.tiles);
    C.sfx.boom();
  }
  function updCrack(dt) {
    const P = C.carObj.position, t = S.t;
    C.speed = Math.max(0, 10 - t * 5); C.cz -= C.speed * dt; P.z = C.cz;
    C.shake(0.2 + 0.5 * Math.min(1, t / 1.5));
    if (!S.rumb) { S.rumb = true; C.noise(2.2, 0.5, 160); }
    S.cracks.children.forEach((c) => { c.scale.z = Math.max(0.01, c.userData.len * ease(t / 1.1)); });
    if (t >= 1 && !S.tiles) startTiles();
    if (S.tl) S.tl.forEach((o) => { if (t - 1 > o.delay) { o.vy += 34 * dt; o.m.position.y -= o.vy * dt; o.m.rotation.x += o.rx * dt; o.m.rotation.z += o.rz * dt; } });
    if (t >= 1.3) { S.jv += 26 * dt; P.y -= S.jv * dt; C.carObj.rotation.x = -Math.min(0.9, (t - 1.3) * 0.8); }
    if (t >= 2.3 && !S.fadeOut) { S.fadeOut = true; C.setFade('#000', 1, 450); }
    if (t >= 2.9) enterCave();
  }

  /* ================= jogador: jato ================= */
  function updJet(dt) {
    const P = C.carObj.position, car = C.carObj, ph = S.phase;
    let sp = C.speed;
    if (ph === 'fall') sp += (CRUISE - sp) * Math.min(1, 1.5 * dt);
    else if (ph === 'collapse' || ph === 'final') sp = Math.max(24, sp - (S.t > 1.2 ? 16 : 6) * dt);   // sem combustível: perde velocidade
    else {
      if (keys['w'] || keys['arrowup']) sp += 30 * dt;
      else if (keys['s'] || keys['arrowdown']) sp -= 55 * dt;
      else sp += Math.sign(CRUISE - sp) * Math.min(Math.abs(CRUISE - sp), 14 * dt);
      sp = clamp(sp, MIN_SPD, MAX_SPD);
    }
    C.speed = sp; C.cz -= sp * dt; P.z = C.cz;
    const tx = LANE[C.lane];
    P.x += (tx - P.x) * Math.min(1, 11 * dt);
    if (C.lane !== S.lastLane) { S.roll = { t: 0, dir: Math.sign(C.lane - S.lastLane) || 1 }; S.lastLane = C.lane; }   // giro ao trocar de faixa
    let ang = (P.x - tx) * 0.06;
    if (S.roll) { S.roll.t += dt; const u = S.roll.t / 0.5; ang -= S.roll.dir * Math.PI * 2 * ease(u); if (u >= 1) S.roll = null; }
    car.rotation.z = ang;
    if (ph === 'fall') {                               // cai pelo buraco e recupera o controle
      const u = clamp(S.t / 2, 0, 1);
      P.y = CY + (S.y0 - CY) * (1 - u) * (1 - u);
      car.rotation.x = -1.15 * Math.pow(1 - u, 1.5);
      if (u >= 1) {
        S.phase = 'fight'; S.grace = 3; car.rotation.x = 0;
        C.say('Você recuperou o controle! W/S: velocidade · A/D: trocar de faixa · ESPAÇO: tiro (recarga 2s)', 5000);
        C.sfx.growl(); C.shake(1.2); flash('#ffb060', 0.5);
        const s0 = S; setTimeout(() => { if (S === s0) bars(false); }, 1800);
      }
    } else if (S.rise) {                               // voltando a ser caça depois do parkour
      S.rise.t += dt;
      const u = S.rise.t / 1.3;
      P.y = S.rise.y0 + (CY - S.rise.y0) * ease(u);
      car.rotation.x = 0.4 * Math.sin(Math.PI * clamp(u, 0, 1));
      if (u >= 1) S.rise = null;
    } else if (ph === 'collapse' || ph === 'final') {
      const k = Math.max(0, S.t - 1.8);                // planando: afunda cada vez mais rápido
      if (ph === 'collapse' && k > 0) P.y -= (1.5 + 1.1 * k) * dt;
      car.rotation.x = -Math.min(0.6, k * 0.12);
      if (ph === 'collapse' && P.y <= 1.8) blast();
    } else { P.y = CY + Math.sin(S.time * 2.2) * 0.25; car.rotation.x = Math.sin(S.time * 1.7) * 0.02; }
  }

  /* ================= jogador: lagartixa dourada (parkour) ================= */
  function startParkour() {
    clearHazards(); endTimeStop(true);
    S.phase = 'parkour'; S.form = 'lz'; S.roll = null;
    const P = C.carObj.position;
    C.jetModel.visible = false; C.engine(false);
    C.carObj.rotation.set(0, 0, 0);
    S.gl.visible = true; S.gl.position.copy(P);
    flash('#ffd040', 0.55); C.burst(P.x, P.y, P.z, [0xffc928, 0xffe080, 0xffffff], 40, 6);
    S.lz = { vy: 0, grounded: false, hold: 0, spd: 22, coy: 0, want: 0 };
    if (S.gold) { S.root.remove(S.gold.g); S.gold = null; }
    buildCourse();
    C.speed = S.lz.spd;
    C.sfx.power();
    C.say('Você virou a LAGARTIXA! ESPAÇO pula (segure para pular mais alto), A/D troca de pilar. Não caia na lava!', 6000);
  }
  function buildCourse() {
    const cz = C.cz, round = S.round;
    const addP = (c0, c1, z0, z1, top) => {
      const x0 = -13.5 + 9 * c0, x1 = -13.5 + 9 * (c1 + 1), m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, top + 6, z0 - z1), K.pilMat);
      m.position.set((x0 + x1) / 2, (top - 6) / 2, (z0 + z1) / 2);
      S.root.add(m); S.pil.push({ m, x0, x1, z0, z1, top });
    };
    let z = cz + 6, top = 12, last = [0, 1, 2];
    addP(0, 2, z, z - 64, 12); z -= 64;
    const rows = 7 + round * 2;
    for (let r = 0; r < rows; r++) {
      z -= rnd(8, Math.min(24, 13 + round * 3 + r * 0.9));
      const len = rnd(11, 19);
      const opts = [[0], [1], [2], [0, 1], [1, 2], [0, 2]].filter((cols) => cols.some((c) => last.some((l) => Math.abs(c - l) <= 1)));
      const cols = pick(opts.filter((c) => c.length === 1).concat(opts));
      top = clamp(top + pick([-3, -2, 0, 2, 3, 4]), 8, 17);
      cols.forEach((c) => addP(c, c, z, z - len, top));
      last = cols; z -= len;
    }
    z -= 12;
    addP(0, 2, z, z - 48, 12);
    const g = makeMissile();                           // o míssil no fim do parkour
    g.rotation.x = Math.PI / 2; g.scale.setScalar(1.8);
    const gs = glowSprite(0xff5030, 9); g.add(gs);
    g.position.set(0, 14.5, z - 24); S.root.add(g);
    S.pk = { g, x: 0, y: 14.5, z: z - 24 };
  }
  function updLizard(dt) {
    const P = C.carObj.position, L = S.lz, gl = S.gl, py = P.y;
    if (keys['w'] || keys['arrowup']) L.spd += 20 * dt; else if (keys['s'] || keys['arrowdown']) L.spd -= 28 * dt; else L.spd += (22 - L.spd) * Math.min(1, 3 * dt);
    L.spd = clamp(L.spd, 14, 30);
    C.speed = L.spd; C.cz -= L.spd * dt; P.z = C.cz;
    P.x += (LANE[C.lane] - P.x) * Math.min(1, 11 * dt);
    L.coy = L.grounded ? 0.09 : L.coy - dt;
    if (L.want > 0) {
      L.want -= dt;
      if (L.coy > 0) { L.vy = 15; L.grounded = false; L.coy = 0; L.hold = 0.35; L.want = 0; C.sfx.pop(); }
    }
    if (!L.grounded) {                                 // segurar ESPAÇO anula a gravidade por um instante: pulo mais alto
      if (L.hold > 0 && keys[' '] && L.vy > 0) L.hold -= dt; else { L.hold = 0; L.vy -= 40 * dt; }
      P.y += L.vy * dt;
    }
    let sup = null, crash = false;
    for (const p of S.pil) {
      if (P.z > p.z0 + 0.4 || P.z < p.z1 - 0.4 || P.x < p.x0 - 0.3 || P.x > p.x1 + 0.3) continue;
      if (py >= p.top - 0.1 && P.y <= p.top && L.vy <= 0) sup = p;
      else if (P.y < p.top - 0.7) crash = true;        // bateu na lateral de um pilar mais alto
    }
    if (crash && !sup) return die(true);
    if (sup) { P.y = sup.top; L.vy = 0; if (!L.grounded) { L.grounded = true; C.shake(0.15); } }
    else if (L.grounded) { L.grounded = false; L.vy = 0; L.hold = 0; }
    if (P.y < 1.2) return die(true);                   // caiu na lava
    gl.position.set(P.x, P.y + (L.grounded ? Math.abs(Math.sin(S.time * 16)) * 0.18 : 0), P.z);
    gl.rotation.x = clamp(L.vy * 0.025, -0.5, 0.5);
    if (S.pk) {
      const k = S.pk;
      k.g.rotation.y += 2 * dt; k.g.position.y = k.y + Math.sin(S.time * 3) * 0.5;
      if (Math.abs(k.z - C.cz) < 3.4 && Math.abs(k.x - P.x) < 4.6 && Math.abs(k.y - P.y) < 5) endParkour();
    }
  }
  function endParkour() {                              // pegou o míssil: volta a ser o caça
    const P = C.carObj.position;
    S.root.remove(S.pk.g); S.pk = null;
    S.gl.visible = false; C.jetModel.visible = true; C.engine(true);
    S.form = 'jet'; S.phase = 'fight'; S.stock = MISSILES_PER_PICKUP;
    S.rise = { t: 0, y0: P.y }; C.speed = 55;
    S.grace = 1.5; S.lock = 1.5; S.cd.msl = 3; S.cd.gey = Math.max(S.cd.gey, 8); S.cd.clone = Math.max(S.cd.clone, 12);
    C.sfx.power(); C.camSnap(); flash('#ff7a50', 0.45); C.burst(P.x, P.y, P.z, [0xff5030, 0xffe080, 0xffffff], 40, 6);
    C.say('MÍSSIL PRONTO! Aperte ESPAÇO para atirar!', 4500);
  }
  function updCourse() {
    for (let i = S.pil.length - 1; i >= 0; i--) if (S.pil[i].z1 > C.cz + 70) { S.root.remove(S.pil[i].m); S.pil.splice(i, 1); }
  }

  /* ================= tiro do jogador / morte dos inimigos ================= */
  function fireMissile() {                             // míssil do chefe: leque de mísseis limpa tudo, depois você vira o míssil
    const al = alive();
    if (S.form !== 'jet' || S.stock <= 0 || !al.length || S.phase !== 'fight' || S.vol || S.mm) return;
    S.stock--; endTimeStop(true);
    clearHazards();                                    // nada mais cai enquanto você mira
    if (S.liz.mode === 'ceil') S.liz.mode = 'wall';
    S.vol = { t: 0, n: 0, list: [] };
    if (S.stock === 0) S.roundT = ROUND_TIME[Math.min(S.round, 3)];
    bars(true); flash('#ffe080', 0.35); C.sfx.shoot(); C.sfx.whoosh();
    C.say('MÍSSEIS EM LEQUE: limpando tudo!', 1500);
    return true;
  }
  function updVolley(dt) {
    const V = S.vol, P = C.carObj.position;
    V.t += dt;
    while (V.n < 9 && V.t >= V.n * 0.07) {
      const i = V.n++, g = makeMissile(0.8);
      g.position.set(P.x, P.y - 0.4, P.z - 3); S.root.add(g);
      V.list.push({ g, vx: (LANE[i] - P.x) * 2.4, z: P.z - 3, range: 70 + Math.random() * 70, z0: P.z - 3 });
      C.sfx.shoot();
    }
    for (let i = V.list.length - 1; i >= 0; i--) {
      const m = V.list[i];
      m.z -= 260 * dt; m.g.position.x += m.vx * dt; m.g.position.z = m.z;
      m.g.userData.fire.scale.z = 0.7 + Math.random() * 0.8;
      if (m.z < m.z0 - m.range) {
        C.burst(m.g.position.x, m.g.position.y, m.z, [0xff3300, 0xff9900, 0xffdd33], 26, 9); C.noise(0.4, 0.3, 1000); C.shake(0.3);
        S.root.remove(m.g); V.list.splice(i, 1);
      }
    }
    if (V.n >= 9 && !V.list.length && V.t > 1) { S.vol = null; startMM(); }
  }
  /* ---- você é o míssil: A/D escolhe o alvo (Leo ou Henrique), o míssil segue o inimigo escolhido ---- */
  function startMM() {
    const P = C.carObj.position, al = alive();
    const M = S.mm = { x: P.x, y: P.y, t: 0, g: makeMissile(1.4), lane0: C.lane, jx: P.x, ret: {}, tk: al.reduce((a, k) => (Math.abs(tgtPos(k).x - P.x) < Math.abs(tgtPos(a).x - P.x) ? k : a), al[0]) };
    S.jz = C.cz;                                       // o caça segue sozinho, atrás, sem aparecer
    M.g.position.set(M.x, M.y, C.cz); S.root.add(M.g);
    C.carObj.visible = false;
    al.forEach((k) => {
      const e = document.createElement('div');
      e.style.cssText = 'position:fixed;width:110px;height:110px;border:5px solid #fff;border-radius:50%;transform:translate(-50%,-50%);pointer-events:none;z-index:6';
      document.body.appendChild(e); warnEls.push(e); M.ret[k] = e;
    });
    C.speed = 100; C.sfx.power(); C.sfx.whoosh(); flash('#fff', 0.45); C.shake(0.8);
    C.say(al.length > 1 ? 'VOCÊ É O MÍSSIL! A/D: escolher o alvo' : 'VOCÊ É O MÍSSIL!', 3500);
  }
  function endMM() {                                   // volta para o caça
    const M = S.mm, P = C.carObj.position;
    C.cz = S.jz; P.set(M.jx, CY, C.cz); C.carObj.rotation.set(0, 0, 0); C.carObj.visible = true;
    C.lane = S.lastLane = M.lane0;
    S.root.remove(M.g); Object.values(M.ret).forEach(dropWarn);
    C.speed = CRUISE; C.camSnap(); flash('#fff', 0.5); bars(false);
    S.mm = null; S.grace = 1.5; S.lock = 2; S.cd.msl = Math.max(S.cd.msl, 3);
  }
  function updMM(dt) {
    const M = S.mm, P = C.carObj.position, al = alive();
    M.t += dt; S.jz -= CRUISE * dt;
    if (C.lane !== 4) {                                // A/D troca de alvo (esquerda/direita)
      const d = C.lane - 4; C.lane = 4;
      const so = al.slice().sort((a, b) => tgtPos(a).x - tgtPos(b).x);
      if (so.length > 1) M.tk = d < 0 ? so[0] : so[so.length - 1];
    }
    const T = tgtPos(M.tk), vz = Math.min(150, 100 + M.t * 60);
    const dx = clamp((T.x - M.x) * 3.2, -45, 45), dy = clamp((T.y - M.y) * 3.2, -45, 45);
    M.x += dx * dt; M.y += dy * dt; C.cz -= vz * dt; C.speed = vz;
    P.set(M.x, M.y, C.cz);
    M.g.position.set(M.x, M.y, C.cz); M.g.lookAt(M.x - dx, M.y - dy, C.cz + vz);
    M.g.userData.fire.scale.z = 0.7 + Math.random() * 0.8;
    if ((M.tr = (M.tr || 0) - dt) <= 0) { C.burst(M.x, M.y, C.cz + 4, [0xff7a1a, 0xffe080], 2, -2); M.tr = 0.05; }
    Object.keys(M.ret).forEach((k) => {
      const t = tgtPos(k), el = M.ret[k];
      putWarn(el, t.x, t.y, t.z);
      el.style.borderColor = k === M.tk ? '#5dff6a' : 'rgba(255,255,255,.45)';
      el.style.boxShadow = k === M.tk ? '0 0 18px #5dff6a' : 'none';
    });
    const dist = Math.hypot(T.x - M.x, T.y - M.y, T.z - C.cz), r = M.tk === 'leo' ? 6 : 9;
    if (dist < r || (C.cz < T.z - 4 && dist < 22)) {
      const at = V3(M.x, M.y, C.cz), who = M.tk;
      endMM(); hitTarget(who, at);
    } else if (C.cz < T.z - 25 || M.t > 7) {           // errou: o míssil volta
      C.burst(M.x, M.y, C.cz, [0xff3300, 0xff9900, 0xffdd33], 40, 10);
      endMM(); S.stock++; C.say('ERROU! O míssil foi devolvido.', 2500);
    }
  }

  /* ================= tiro pequeno: explode 3 faixas na frente (inimigos comuns e pedras), recarrega em 2 s ================= */
  const SMALL_RELOAD = 2;
  function fireSmall() {
    if (S.form !== 'jet' || S.reload > 0 || S.vol || S.mm || (S.phase !== 'fight' && S.phase !== 'collapse')) return;
    S.reload = SMALL_RELOAD;
    const g = makeMissile(0.8), P = C.carObj.position, z = P.z - 3;
    g.position.set(P.x, P.y - 0.4, z); S.root.add(g);
    S.pshots.push({ g, x: P.x, z, pz: z, z0: z });
    C.sfx.shoot(); C.shake(0.15);
  }
  function blastAt(bx, bz) {                           // destrói tudo que for comum dentro de 3 faixas (±4,6 m) e ~14 m de profundidade
    const inside = (x, z) => Math.abs(x - bx) <= 4.6 && Math.abs(z - bz) <= 14;
    for (let i = S.rocks.length - 1; i >= 0; i--) { const o = S.rocks[i]; if (inside(o.x, o.z)) { C.burst(o.x, o.y, o.z, [0xff9900, 0x8a7a6a], 14, 8); S.root.remove(o.m, o.sh); dropWarn(o.w); S.rocks.splice(i, 1); } }
    for (let i = S.props.length - 1; i >= 0; i--) { const o = S.props[i]; if (inside(o.x, o.z)) { C.burst(o.x, CY, o.z, [0xff9900, 0xffe080], 14, 8); S.root.remove(o.m); dropWarn(o.w); S.props.splice(i, 1); } }
    for (let i = S.ins.length - 1; i >= 0; i--) { const o = S.ins[i]; if (inside(o.x, o.z)) { C.burst(o.x, o.g.position.y, o.z, [0xff3300, 0xff9900, 0xffdd33], 24, 8); S.root.remove(o.g); S.ins.splice(i, 1); } }
    for (let i = S.clones.length - 1; i >= 0; i--) { const o = S.clones[i]; if (inside(o.x, o.z)) { C.burst(o.x, CY, o.z, [0xb04bff, 0xe6b0ff], 14, 8); S.root.remove(o.m); S.clones.splice(i, 1); } }
    C.burst(bx, CY, bz, [0xff3300, 0xff9900, 0xffdd33], 40, 10);
    C.noise(0.7, 0.4, 900); C.shake(0.4);
    const m = new THREE.Mesh(new THREE.BoxGeometry(9.2, 9, 28), new THREE.MeshBasicMaterial({ color: 0xff9a30, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    m.position.set(bx, CY, bz); S.root.add(m); S.blasts.push({ m, t: 0 });
  }
  function updPShots(dt) {
    for (let i = S.pshots.length - 1; i >= 0; i--) {
      const o = S.pshots[i];
      o.pz = o.z; o.z -= 240 * dt;
      o.g.position.z = o.z;
      o.g.userData.fire.scale.z = 0.7 + Math.random() * 0.8;
      const lo = Math.min(o.pz, o.z) - 6, hi = Math.max(o.pz, o.z) + 6;
      const near = (x, z) => Math.abs(x - o.x) <= 4.6 && z >= lo && z <= hi;
      const touch = S.rocks.some((r) => near(r.x, r.z)) || S.props.some((r) => near(r.x, r.z)) || S.ins.some((r) => near(r.x, r.z)) || S.clones.some((r) => near(r.x, r.z));
      if (touch || o.z < o.z0 - 140) { blastAt(o.x, o.z); S.root.remove(o.g); S.pshots.splice(i, 1); }
    }
    for (let i = S.blasts.length - 1; i >= 0; i--) {
      const b = S.blasts[i];
      b.t += dt; b.m.material.opacity = Math.max(0, 0.5 * (1 - b.t / 0.35));
      if (b.t >= 0.35) { S.root.remove(b.m); S.blasts.splice(i, 1); }
    }
  }
  const tgtPos = (k) => (k === 'leo' ? S.leo.g.position : S.liz.root.position);
  function updShots(dt) {
    for (let i = S.shots.length - 1; i >= 0; i--) {
      const s = S.shots[i];
      s.life -= dt;
      if (S.dead[s.tgt]) s.tgt = alive()[0] || null;
      if (!s.tgt || s.life <= 0) { C.burst(s.g.position.x, s.g.position.y, s.g.position.z, [0xffaa33, 0x888888], 14); S.root.remove(s.g); S.shots.splice(i, 1); continue; }
      const d = tgtPos(s.tgt).clone().sub(s.g.position), dist = d.length();
      if (dist < (s.tgt === 'leo' ? 6 : 9)) { hitTarget(s.tgt, s.g.position); S.root.remove(s.g); S.shots.splice(i, 1); continue; }
      d.multiplyScalar(210 / dist);
      s.vel.lerp(d, Math.min(1, 4 * dt));
      s.g.position.addScaledVector(s.vel, dt);
      s.g.lookAt(s.g.position.clone().sub(s.vel));
      s.g.userData.fire.scale.z = 0.7 + Math.random() * 0.8;
    }
  }
  function hitTarget(who, at) {
    S.hits[who]++;
    C.burst(at.x, at.y, at.z, [0xff3300, 0xff9900, 0xffdd33, 0xffffff], 40, 10);
    C.sfx.boom(); C.shake(1.2); flash('#fff', 0.5);
    C.burst(at.x, at.y, at.z, [0xff3300, 0xff9900, 0xffdd33], 50, 14);
    (who === 'leo' ? S.leo : S.liz).flash = 1;
    S.round = hits();
    S.roundT = ROUND_TIME[Math.min(S.round, 3)];
    if (S.hits[who] >= HITS_TO_KILL) killTarget(who);
    C.say(`Acertou! ${hits()}/${HITS_TO_KILL * 2}`, 1800);
  }
  function killTarget(who) {                           // cai na lava com o aluno dentro; o som dele vai baixando até explodir
    S.dead[who] = true; S.slow = 1.6; bars(true);
    if (who === 'leo') S.salvo = null;
    const o = who === 'leo' ? S.leo.g : S.liz.root, nm = who === 'leo' ? 'leonardo' : 'henrique';
    const sp = C.makeStudent(nm, 6);
    S.root.add(sp);
    const vy0 = 4, y0 = o.position.y, T = (vy0 + Math.sqrt(vy0 * vy0 + 22 * Math.max(1, y0 - 1.5))) / 11;
    const a = C.students[nm] && C.students[nm].audio;
    if (a) { a.currentTime = 0; a.preservesPitch = a.mozPreservesPitch = a.webkitPreservesPitch = false; a.playbackRate = 1; a.volume = 0.9; a.play().catch(() => {}); }
    if (S.liz.warn) { dropWarn(S.liz.warn); S.liz.warn = null; }
    if (S.gate) { S.root.remove(S.gate); S.gate = null; }
    S.wrecks.push({ who, g: o, sp, x: o.position.x, y: y0, rz: Math.max(o.position.z - S.jz, -85), vy: vy0, vx: rnd(-3, 3), t: 0, T, spin: rnd(-1.5, 1.5), a });
  }
  function updWrecks(dt) {
    for (let i = S.wrecks.length - 1; i >= 0; i--) {
      const w = S.wrecks[i];
      w.t += dt; w.vy -= 11 * dt; w.y += w.vy * dt; w.x += w.vx * dt;
      const z = S.jz + w.rz;
      w.g.position.set(w.x, w.y, z);
      w.g.rotation.z += w.spin * dt; w.g.rotation.x -= 0.5 * dt;
      w.sp.position.set(w.x + 1, w.y + 4, z + 2); w.sp.rotation.z += w.spin * 0.4 * dt;
      C.burst(w.x, w.y, z, [0x222222, 0xff7a1a], 2, -3);
      if ((w.ch = (w.ch || 0) - dt) <= 0) { C.burst(w.x + rnd(-3, 3), w.y + rnd(-2, 3), z + rnd(-3, 3), [0xff3300, 0xff9900, 0xffdd33], 14, 8); C.shake(0.5); C.noise(0.3, 0.4, 1200); w.ch = 0.28; }   // explosões em cadeia na queda
      if (w.a) { w.a.volume = Math.max(0, 0.9 * (1 - w.t / w.T)); w.a.playbackRate = Math.max(0.5, 1 - 0.5 * (w.t / w.T)); }
      if (w.y <= 1.5) {
        C.burst(w.x, 2, z, [0xff3300, 0xff9900, 0xffdd33, 0x444444], 90, 14);
        C.burst(w.x, 4, z, [0xff5a14, 0xffe080], 50, 6);
        C.sfx.boom(); C.shake(1.6); flash('#fff3d0', 0.7); S.slow = 0.8;
        if (w.a) w.a.pause();
        S.root.remove(w.g, w.sp); S.wrecks.splice(i, 1);
        if (S.dead.leo && S.dead.hen && !S.wrecks.length) S.collapseIn = 1.6;
        else if (!S.wrecks.length) bars(false);
      }
    }
    if (S.collapseIn > 0 && (S.collapseIn -= dt) <= 0 && S.phase === 'fight') startCollapse();
  }

  /* ================= Leo (caça): mísseis e clones roxos ================= */
  function updLeo(dt) {
    const L = S.leo;
    if (S.dead.leo) return;
    L.t += dt;
    let tx = 19 + Math.sin(S.time * 0.8) * 3, tz = -58 + Math.sin(S.time * 0.5) * 7, ty = CY + 4 + Math.sin(S.time * 1.2) * 2, k = 2.2;
    if (S.mm) tz = -165;                               // enquanto você é o míssil, eles ficam mais longe para dar tempo de escolher
    if (L.mode === 'clone') {                          // entra na sua frente e cria os clones
      tx = 0; tz = -L.D; ty = CY + 14; k = 5;
      if (!L.spawned && ((Math.abs(L.rz + L.D) < 12 && Math.abs(L.x) < 4) || L.t > 2.5)) {
        L.spawned = true; L.t = 0;
        const z = C.cz + L.rz;
        spawnCloneRow(z, L.p1); spawnCloneRow(z - 45, L.p2); C.shake(0.6); flash('#b04bff', 0.35);
        C.tone(220, 0.6, 'sawtooth', 0.14, 700); C.noise(0.5, 0.25, 2500);
      }
      if (L.spawned && L.t > 0.9) { L.mode = 'idle'; S.lock = Math.max(S.lock, 1); }
    }
    k = Math.min(1, k * dt);
    L.x += (tx - L.x) * k; L.y += (ty - L.y) * k; L.rz += (tz - L.rz) * k;
    L.g.position.set(L.x, L.y, S.jz + L.rz);
    L.g.rotation.z = -(tx - L.x) * 0.08; L.g.rotation.x = Math.sin(S.time * 1.5) * 0.04;
    L.g.userData.fire.scale.z = 0.7 + Math.random() * 0.8;
    if (L.flash > 0) { L.flash -= dt * 4; glowEm(L.g, Math.max(0, L.flash)); }
    if (S.salvo) {                                     // rajada de mísseis que vão lá longe
      S.salvo.t -= dt;
      if (S.salvo.t <= 0) {
        const m = makeMissile(3.2);
        m.position.copy(L.g.position); m.position.x += (S.salvo.n - 2) * 2; S.root.add(m);
        S.outs.push({ g: m, z: m.position.z });
        C.sfx.shoot(); C.sfx.whoosh(); C.shake(0.3);
        C.burst(L.g.position.x, L.g.position.y, L.g.position.z - 3, [0xffe080, 0xff7a1a, 0xffffff], 14, 4);
        S.salvo.t = 0.45;
        if (--S.salvo.n <= 0) S.salvo = null;
      }
    }
  }
  const PATTERNS = [[3, 4], [4, 5], [4], [3, 4, 8], [0, 4, 5], [0, 4], [4, 8], [0, 4, 8], [3], [5]];   // faixas com clone: todo espaço livre tem >= 3 faixas seguidas
  const emptyOf = (p) => [0, 1, 2, 3, 4, 5, 6, 7, 8].filter((l) => !p.includes(l));
  function startClone() {
    const L = S.leo;
    L.mode = 'clone'; L.t = 0; L.spawned = false; L.D = Math.max(150, C.speed * 1.85);
    L.p1 = pick(PATTERNS);
    do L.p2 = pick(PATTERNS); while (L.p2 === L.p1 || !emptyOf(L.p2).some((l) => emptyOf(L.p1).includes(l)));   // sempre existe uma faixa livre nas duas fileiras
    C.say('CLONES ROXOS! Passe pelos espaços livres', 3000);
  }
  function spawnCloneRow(z, pattern) {
    pattern.forEach((l) => {
      const m = C.templates.jet.clone(true);
      m.traverse((o) => { if (o.isMesh) o.material = K.ghost; });
      m.position.set(LANE[l], CY, z); m.scale.setScalar(0.01);
      S.root.add(m); S.clones.push({ m, x: LANE[l], z, pz: z, pop: 0 });
      C.burst(LANE[l], CY, z, [0xb04bff, 0xe6b0ff], 5, 3);
    });
  }
  function updClones(dt) {
    K.ghost.opacity = 0.45 + 0.2 * Math.sin(S.time * 20);
    const P = C.carObj.position;
    for (let i = S.cmarks.length - 1; i >= 0; i--) { const m = S.cmarks[i]; putWarn(m.el, m.x, CY + 3, m.z); if (m.z - C.cz > -25) { dropWarn(m.el); S.cmarks.splice(i, 1); } }
    for (let i = S.clones.length - 1; i >= 0; i--) {
      const c = S.clones[i];
      c.pop = Math.min(1, c.pop + dt * 4); c.m.scale.setScalar(1.15 * ease(c.pop) + 0.01);
      c.m.position.y = CY + Math.sin(S.time * 5 + c.x) * 0.3;
      if (c.z - C.cz > 25) { S.root.remove(c.m); S.clones.splice(i, 1); continue; }
      if (c.pop > 0.5 && zhit(c.z, c.pz, 2.2) && Math.abs(c.x - P.x) < PHW + 0.8 && Math.abs(P.y - CY) < 4) return hurt();
    }
  }
  function updMissiles(dt) {
    const P = C.carObj.position;
    for (let i = S.outs.length - 1; i >= 0; i--) {     // saem do caça e somem na distância
      const o = S.outs[i];
      o.z -= 170 * dt; o.g.position.z = o.z; o.g.userData.fire.scale.z = 0.7 + Math.random() * 0.8;
      if (o.z < C.cz - 250) {                          // explode lá longe e o ! azul marca onde ele vai cair
        C.burst(o.g.position.x, o.g.position.y, o.z, [0xffaa33, 0xff5a14, 0xffffff], 40, 6);
        S.root.remove(o.g); S.outs.splice(i, 1);
        const used = S.warns.map((w) => w.lane).concat(S.ins.map((m) => Math.round(m.x / 3) + 4));
        let lane = laneNear(), tries = 0;
        while (used.includes(lane) && tries++ < 14) lane = laneNear([-3, -2, -1, 0, 1, 2, 3]);
        if (S.warns.length < 4) S.warns.push({ lane, t: 0, el: mkWarn('!', '#2a7fff', 84), beep: 0 });
      }
    }
    for (let i = S.warns.length - 1; i >= 0; i--) {    // sinal "!" e depois o míssil cai em cima da faixa
      const w = S.warns[i];
      w.t += dt; w.beep -= dt;
      putWarn(w.el, LANE[w.lane], CY + 2, C.cz - 45);
      if (w.beep <= 0) { C.sfx.beep(); w.beep = Math.max(0.1, 0.24 - w.t * 0.1); }
      if (w.t >= 1.4) {
        dropWarn(w.el); S.warns.splice(i, 1);
        const m = makeMissile(3.2); m.rotation.y = Math.PI;
        const z = C.cz - 170;
        m.position.set(LANE[w.lane], CY + 14, z); S.root.add(m);
        S.ins.push({ g: m, x: LANE[w.lane], z, pz: z, trail: 0 });
      }
    }
    for (let i = S.ins.length - 1; i >= 0; i--) {
      const m = S.ins[i];
      m.pz = m.z; m.z += 120 * dt;
      const rel = m.z - C.cz;
      m.g.position.set(m.x, CY + clamp(-rel - 10, 0, 160) * 0.09, m.z);
      m.g.userData.fire.scale.z = 0.7 + Math.random() * 0.8;
      if ((m.trail -= dt) <= 0) { C.burst(m.x, m.g.position.y, m.z - 5, [0xff7a1a, 0x666666], 2, -2); m.trail = 0.07; }
      if (zhit(m.z, m.pz, 3.5) && Math.abs(m.x - P.x) < PHW + 1.2 && Math.abs(m.g.position.y - P.y) < 3.5) return hurt();
      if (rel > 25) {                                  // errou: explode atrás de você
        C.burst(m.x, m.g.position.y, m.z, [0xff3300, 0xff9900, 0xffdd33], 40, 8); C.noise(0.6, 0.35, 900);
        if (Math.abs(m.x - P.x) < 9) C.shake(0.5);
        S.root.remove(m.g); S.ins.splice(i, 1);
      }
    }
  }

  /* ================= Henrique (lagartixa gigante): paredes, teto, pulos ================= */
  function updLiz(dt) {
    const Z = S.liz, P = C.carObj.position, cz = C.cz;
    if (S.dead.hen) return;
    Z.t += dt;
    let tx, ty, wz = null, rzAng = 0, ry = 0, rz = 0;
    if (Z.mode === 'wall' || Z.mode === 'crouch') {
      tx = Z.side * (W - 3.5); ty = 24 + 14 * Math.sin(S.time * 0.6); rz = -(82 + 16 * Math.sin(S.time * 0.4)); rzAng = Z.side * Math.PI / 2;
      if (Z.mode === 'crouch') {
        wz = Z.wz;
        if (Z.warn) putWarn(Z.warn, Z.x, Z.y + 6, Z.z);
        C.shake(0.25);
        if (S.gate) K.gateMat.opacity = 0.12 + 0.12 * Math.sin(Z.t * 10);
        if (Z.t > 1.8) {                               // pula para a parede do outro lado
          Z.mode = 'leap'; Z.lt = 0; Z.x0 = Z.x; Z.y0 = Z.y;
          C.sfx.whoosh(); C.sfx.growl(); C.shake(0.8);
          C.burst(Z.x, Z.y, Z.z, [0x8a7a6a, 0x5a4a3a, 0xff7a1a], 24, 10);
        }
      }
    } else if (Z.mode === 'ceil') {
      tx = 8 * Math.sin(S.time * 0.5); ty = CEIL - 2; rz = -Math.max(75, C.speed * 1.7); rzAng = Math.PI;
      if ((Z.slam -= dt) <= 0) { slam(); Z.slam = rnd(0.9, 1.3); }
      if (Z.t > 6.5) { Z.mode = 'wall'; Z.side = pick([-1, 1]); Z.t = 0; }
    }
    const k = Math.min(1, 3 * dt);
    if (Z.mode === 'leap') {
      Z.lt += dt;
      const u = Z.lt / 1.7, x1 = -Z.side * (W - 3.5);
      Z.x = Z.x0 + (x1 - Z.x0) * Math.min(1, u);
      Z.y = CY + (Z.y0 - CY) * (1 - Math.sin(Math.PI * Math.min(1, u)));
      Z.z = Z.wz; ry = x1 > Z.x0 ? -Math.PI / 2 : Math.PI / 2;
      if (S.gate) K.gateMat.opacity = 0.3 + 0.2 * Math.sin(Z.lt * 25);
      if (zhit(Z.z, Z.z, 4.6) && Math.abs(Z.x - P.x) < 8.4 && Math.abs(Z.y - P.y) < 4.5) return hurt();
      if (u >= 1) { Z.mode = 'wall'; Z.side = -Z.side; Z.t = 0; if (Z.warn) { dropWarn(Z.warn); Z.warn = null; } if (S.gate) { S.root.remove(S.gate); S.gate = null; } C.shake(1.1); C.sfx.crate(); C.sfx.boom(); C.burst(Z.x, Z.y, Z.z, [0x8a7a6a, 0x5a4a3a, 0xff7a1a], 40, 10); }
    } else {
      const kz = Z.mode === 'crouch' ? Math.min(1, 6 * dt) : k;
      Z.x += (tx - Z.x) * k; Z.y += (ty - Z.y) * k;
      if (S.mm) rz = -170;
      Z.z += ((wz !== null ? wz : S.jz + rz) - Z.z) * kz;
    }
    Z.root.position.set(Z.x, Z.y, Z.z);
    Z.e.set(0, ry, rzAng, 'YXZ'); Z.q.setFromEuler(Z.e);
    Z.root.quaternion.slerp(Z.q, Math.min(1, 6 * dt));
    Z.root.userData.fire.scale.z = 0.7 + Math.random() * 0.8;
    if (Z.flash > 0) { Z.flash -= dt * 4; glowEm(Z.root, Math.max(0, Z.flash)); }
  }
  function startLeap() {
    const Z = S.liz;
    Z.mode = 'crouch'; Z.t = 0;
    Z.wz = C.cz - clamp(C.speed * 2.65, 130, 250);      // ela cruza a cavidade na linha vermelha: freie (S) para chegar depois que ela passar
    Z.warn = null;
    S.gate = new THREE.Mesh(new THREE.PlaneGeometry(2 * W, CEIL), K.gateMat);
    S.gate.position.set(0, CEIL / 2, Z.wz); S.root.add(S.gate);
    C.sfx.growl();
  }
  function slam() {                                    // bate no teto: caem pedras e estalactites
    const Z = S.liz;
    C.shake(0.5); C.sfx.crate();
    C.burst(Z.x, CEIL - 3, Z.z, [0x8a7a6a, 0x5a4a3a], 12, 8);
    const n = S.round >= 2 ? 2 : 1 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) spawnRock(laneNear(), Math.random() < 0.4 ? 'spike' : 'rock', Z.z - rnd(0, 6));
  }
  function spawnRock(lane, kind, z) {                  // a queda é calculada para a pedra cruzar a sua altura quando você chegar
    const T = (C.cz - z) / Math.max(30, C.speed);
    if (T < 0.7) return;
    const y0 = CEIL - 6, g = (2 * (y0 - CY)) / (T * T), spike = kind === 'spike', r = spike ? 1.7 : rnd(2.6, 3.6);
    const m = new THREE.Mesh(spike ? K.stal : K.rockG, K.rockMat);
    if (spike) { m.scale.set(r, 9, r); m.rotation.x = Math.PI; } else m.scale.set(r, r * 0.85, r);
    m.position.set(LANE[lane], y0, z); S.root.add(m);
    const sh = new THREE.Mesh(K.shG, K.shMat.clone());
    sh.position.set(LANE[lane], 0.5, z); sh.scale.set(r * 1.6, 1, r * 1.6); S.root.add(sh);
    S.rocks.push({ m, x: LANE[lane], y: y0, z, pz: z, vy: 0, g, r, hh: spike ? 4.5 : r, spike, w: null, sh, y0 });
  }
  function updRocks(dt) {
    const P = C.carObj.position;
    for (let i = S.rocks.length - 1; i >= 0; i--) {
      const o = S.rocks[i];
      o.pz = o.z; o.vy -= o.g * dt; o.y += o.vy * dt;
      o.m.position.y = o.y;
      if (!o.spike) { o.m.rotation.x += dt; o.m.rotation.z += dt * 0.7; }
      const rel = o.z - C.cz;
      { const p = clamp(1 - (o.y - CY) / (o.y0 - CY), 0, 1), q = 1 + 0.12 * Math.sin(S.time * 14); o.sh.material.opacity = 0.2 + 0.6 * p; o.sh.scale.set(o.r * (1.5 + 0.9 * p) * q, 1, o.r * (1.5 + 0.9 * p) * q); }   // a sombra de luz cresce e brilha quando a pedra vai chegar
      if (zhit(o.z, o.pz, 2.4 + o.r * 0.6) && Math.abs(o.x - P.x) < o.r * 0.8 + PHW && Math.abs(o.y - P.y) < o.hh + 1.8) return hurt();
      if (o.y < 1 || rel > 25) {
        if (o.y < 1) C.burst(o.x, 2, o.z, [0xff5a14, 0xffb030], 10, 8);
        S.root.remove(o.m, o.sh); S.rocks.splice(i, 1);
      }
    }
  }

  /* ================= jato de lava (3 faixas) e bichos ================= */
  function spawnGeyser(lane) {
    const g = new THREE.Group(), out = new THREE.Mesh(K.gyG, K.gyOut), inn = new THREE.Mesh(K.gyG, K.gyIn), ring = new THREE.Mesh(K.ringG, K.ringMat);
    out.scale.set(4.4, 0.01, 4.4); inn.scale.set(2.6, 0.01, 2.6); ring.position.y = 0.4;
    g.add(out, inn, ring);
    const z = C.cz - Math.max(60, C.speed * 2.35);
    g.position.set(LANE[lane], 0, z); S.root.add(g);
    S.geysers.push({ g, out, inn, ring, x: LANE[lane], z, t: 0, w: mkWarn('!', '#ffd21f', 84), boom: false });
    C.noise(1.6, 0.35, 180);
    if (S.phase !== 'collapse') C.say('A CAVERNA TREME: JATO DE LAVA! Saia das 3 faixas marcadas', 3000);
  }
  function updGeysers(dt) {
    const P = C.carObj.position;
    for (let i = S.geysers.length - 1; i >= 0; i--) {
      const o = S.geysers[i];
      o.t += dt;
      if (o.t < 1.5) {
        C.shake(0.5);                                  // tudo treme
        o.ring.visible = true; const s = 1 + 0.15 * Math.sin(o.t * 14); o.ring.scale.set(s, 1, s);
        putWarn(o.w, o.x, CY + 2, C.cz - 45);
      } else if (o.w) { dropWarn(o.w); o.w = null; o.ring.visible = false; }
      if (o.t >= 1.5) {
        if (!o.boom) { o.boom = true; C.burst(o.x, 4, o.z, [0xff5a14, 0xffb030, 0xffe080], 28, 6); C.shake(1); C.sfx.boom(); }
        const h = 70 * Math.min(1, (o.t - 1.5) / 0.25) * (o.t < 2.9 ? 1 : Math.max(0.01, 1 - (o.t - 2.9) / 0.4));
        o.out.scale.y = o.inn.scale.y = Math.max(0.01, h);
      }
      if (o.t > 1.6 && o.t < 3 && zhit(o.z, o.z, 5) && Math.abs(o.x - P.x) < 4.4 + PHW) return hurt();
      if (o.t > 3.3) { dropWarn(o.w); S.root.remove(o.g); S.geysers.splice(i, 1); }
    }
  }
  function spawnProps() {                              // poucas galinhas e capivaras: aparece o ! vermelho e elas saem voadas na sua direção
    const n = Math.random() < 0.3 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const kind = pick(['chicken', 'capybara']), m = new THREE.Group(), f = C.makeFire();
      m.add(C.templates[kind].clone(true)); m.scale.setScalar(1.6);
      f.position.set(0, 0.9, 1.6); m.add(f);
      const lane = Math.floor(rnd(0, 9)), z = C.cz - 170;
      m.position.set(LANE[lane], CY, z); S.root.add(m);
      S.props.push({ m, x: LANE[lane], z, pz: z, f, t: 0, go: false, w: mkWarn('!', '#ff2a1f', 84) });
      C.sfx.beep();
    }
  }
  function updProps(dt) {
    const P = C.carObj.position;
    for (let i = S.props.length - 1; i >= 0; i--) {
      const o = S.props[i];
      o.pz = o.z; o.t += dt;
      if (!o.go) {
        o.z = C.cz - 170;                              // fica parada na sua frente enquanto o sinal pisca
        putWarn(o.w, o.x, CY + 2, C.cz - 45);
        if (o.t >= 1.3) { o.go = true; dropWarn(o.w); o.w = null; o.f.position.z = -1.6; o.f.rotation.y = Math.PI; C.sfx.whoosh(); C.burst(o.x, CY, o.z, [0xff7a1a, 0xffe080], 12, 4); }
      } else o.z += 110 * dt;                          // saiu voada
      o.m.position.set(o.x, CY + Math.sin(S.time * 3 + o.x) * 0.4, o.z);
      o.f.scale.z = (o.go ? 1.6 : 0.7) + Math.random() * 0.8;
      if (o.go && zhit(o.z, o.pz, 1.6 + 1.5) && Math.abs(o.x - P.x) < 1.6 + PHW && Math.abs(o.m.position.y - P.y) < 3.5) return hurt();
      if (o.go && o.z - C.cz > 20) { S.root.remove(o.m); S.props.splice(i, 1); }
    }
  }
  function clearHazards() {
    [...S.rocks.map((o) => o.m), ...S.rocks.map((o) => o.sh), ...S.geysers.map((o) => o.g), ...S.clones.map((o) => o.m), ...S.props.map((o) => o.m), ...S.outs.map((o) => o.g), ...S.ins.map((o) => o.g), ...S.shots.map((o) => o.g), ...S.pshots.map((o) => o.g), ...S.blasts.map((o) => o.m), ...[S.shItem, S.tmItem].filter(Boolean).map((o) => o.g)].forEach((m) => S.root.remove(m));
    S.shItem = S.tmItem = null; S.pshots = []; S.blasts = [];
    S.props.forEach((o) => dropWarn(o.w)); S.geysers.forEach((o) => dropWarn(o.w)); S.warns.forEach((o) => dropWarn(o.el));
    S.rocks = []; S.geysers = []; S.clones = []; S.props = []; S.outs = []; S.ins = []; S.warns = []; S.shots = []; S.salvo = null;
    S.cmarks.forEach((o) => dropWarn(o.el)); S.cmarks = [];
    if (S.gate) { S.root.remove(S.gate); S.gate = null; }
    const L = S.leo, Z = S.liz;
    if (L.mode === 'clone') L.mode = 'idle';
    if (Z.mode === 'crouch' || Z.mode === 'leap') { Z.mode = 'wall'; if (Z.side === 0) Z.side = -1; }
    if (Z.warn) { dropWarn(Z.warn); Z.warn = null; }
  }

  /* ================= power-ups dourados: escudo (1 batida) e relógio (para o tempo) ================= */
  function makeAura() {                                // casca dourada em volta do jato
    const g = new THREE.Group(), geo = new THREE.SphereGeometry(1, 24, 16);
    const shell = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffc928, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    shell.scale.set(3.3, 2.4, 4.2); shell.position.y = 0.9;
    const rim = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide, fog: false }));
    rim.scale.copy(shell.scale).multiplyScalar(1.05); rim.position.copy(shell.position);
    g.add(shell, rim); g.userData = { shell };
    return g;
  }
  function makeShieldItem() {
    const g = new THREE.Group(), inner = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffc928, transparent: true, opacity: 0.45, depthWrite: false, fog: false }));
    const cage = new THREE.Mesh(new THREE.IcosahedronGeometry(1.75, 1), new THREE.MeshBasicMaterial({ color: 0xfff0b0, wireframe: true, fog: false }));
    const aura = glowSprite(0xffc928, 10), core = glowSprite(0xfff2c0, 4);
    inner.add(ball, cage, aura, core); g.add(inner);
    return { g, inner, aura, spin: (dt) => { inner.rotation.y += 2 * dt; cage.rotation.x += 1.3 * dt; } };
  }
  function makeClockItem() {
    const g = new THREE.Group(), inner = new THREE.Group();
    const face = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.3, 28), new THREE.MeshBasicMaterial({ color: 0xfff2c0, fog: false }));
    face.rotation.x = Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.2, 10, 32), new THREE.MeshBasicMaterial({ color: 0xffc928, fog: false }));
    const dark = new THREE.MeshBasicMaterial({ color: 0x5a3a00, fog: false });
    const mark = (a) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.1), dark); m.position.set(Math.sin(a) * 1.15, Math.cos(a) * 1.15, 0.2); m.rotation.z = -a; return m; };
    const hand = (len, w) => { const p = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.1), dark); m.position.y = len / 2 - 0.1; p.position.z = 0.24; p.add(m); return p; };
    const h1 = hand(1.15, 0.1), h2 = hand(0.8, 0.16), aura = glowSprite(0xffc928, 10), core = glowSprite(0xfff2c0, 4);
    inner.add(face, rim, mark(0), mark(Math.PI / 2), mark(Math.PI), mark(-Math.PI / 2), h1, h2, aura, core); g.add(inner);
    return { g, inner, aura, spin: (dt, t) => { inner.rotation.y = Math.sin(t * 1.6) * 0.7; h1.rotation.z -= 6 * dt; h2.rotation.z -= 0.5 * dt; } };
  }
  function spawnPU(kind) {
    const it = kind === 'shield' ? makeShieldItem() : makeClockItem(), lane = Math.floor(rnd(1, 8)), z = C.cz - 175;
    it.g.position.set(LANE[lane], CY, z); it.g.scale.setScalar(2.2); S.root.add(it.g);
    Object.assign(it, { kind, x: LANE[lane], z, y: CY, t: 0 });
    if (kind === 'shield') S.shItem = it; else S.tmItem = it;
    C.say(kind === 'shield' ? 'ESCUDO DOURADO! Pegue: aguenta 1 batida.' : 'RELÓGIO DOURADO! Pegue para parar o tempo.', 3000);
  }
  function updPU(dt) {
    const P = C.carObj.position;
    for (const key of ['shItem', 'tmItem']) {
      const it = S[key];
      if (!it) continue;
      it.t += dt; it.spin(dt, it.t);
      it.g.position.y = it.y + Math.sin(it.t * 3) * 0.5; it.aura.scale.setScalar(10 + Math.sin(it.t * 6) * 1.5);
      if (Math.random() < dt * 10) C.burst(it.x + rnd(-1, 1), it.y + rnd(-1, 2), it.z + rnd(-1, 1), [0xffc928, 0xfff0b0], 1, -4);
      const rel = it.z - C.cz;
      if (Math.abs(rel) < 4 && Math.abs(it.x - P.x) < 4.5 && Math.abs(it.y - P.y) < 6) { S.root.remove(it.g); S[key] = null; if (it.kind === 'shield') gainShield(); else startTimeStop(); }
      else if (rel > 14) { S.root.remove(it.g); S[key] = null; S.cd[it.kind === 'shield' ? 'shield' : 'clock'] = rnd(12, 20); }
    }
  }
  function gainShield() {
    S.shield = true;
    C.sfx.power(); flash('#ffd040', 0.35);
    C.say('ESCUDO DOURADO! Ele aguenta só 1 batida.', 3500);
  }
  function breakShield() {                             // o escudo toma a batida e some; você fica invencível por 2 s
    S.shield = false; S.inv = 2; S.cd.shield = rnd(25, 35);
    const P = C.carObj.position;
    C.burst(P.x, P.y + 1, P.z, [0xffc928, 0xfff0b0, 0xffffff], 50, 8);
    C.sfx.boom(); C.shake(1); flash('#ffd040', 0.5);
    C.say('O ESCUDO QUEBROU!', 2000);
  }
  function startTimeStop() {
    S.ts.on = true; S.ts.left = TIME_DUR; S.ts.tick = 0; S.ts.alt = false;
    K.lavaMat.color.setHex(0xffe3a0);                  // tudo fica dourado e lento
    if (bossAudio) bossAudio.playbackRate = 0.55;
    C.sfx.timeStop(); flash('#ffd060', 0.55);
    C.say(`O TEMPO PAROU! ${TIME_DUR}s: nada novo aparece e tudo fica lento.`, 3500);
  }
  function endTimeStop(silent) {
    if (!S.ts.on) return;
    S.ts.on = false; S.cd.clock = rnd(30, 40);
    K.lavaMat.color.setHex(0xffffff);
    if (bossAudio) bossAudio.playbackRate = 1;
    if (!silent) { C.sfx.timeEnd(); C.say('O tempo voltou ao normal!', 2200); }
  }

  /* ================= agenda dos ataques e lagartixa dourada ================= */
  function updSchedule(dt) {
    if (S.grace > 0) { S.grace -= dt; return; }
    const al = alive(), mult = al.length === 2 ? 1 : 0.75, tight = 1 - 0.06 * S.round;
    S.lock -= dt;
    Object.keys(S.cd).forEach((k) => { S.cd[k] -= dt; });
    // lagartixa dourada: quando o tempo da rodada acaba (e você não tem míssil guardado) ela aparece assim que o ataque atual terminar
    const goldDue = S.phase === 'fight' && S.stock === 0 && !S.gold && !S.wrecks.length && al.length > 0;
    if (goldDue) S.roundT -= dt;
    const due = goldDue && S.roundT <= 0;
    if (due && S.lock <= 0) {
      const g = new THREE.Group(), m = tint(C.templates.lizard.clone(true), 0xffc928, 0x6a4a00), sp = glowSprite(0xffd040, 24);
      m.scale.setScalar(2.2); sp.position.y = 1; g.add(m, sp);
      const lane = Math.floor(rnd(1, 8)), z = C.cz - 175;
      g.position.set(LANE[lane], CY - 1, z); S.root.add(g);
      S.gold = { g, x: LANE[lane], z, y: CY - 1 };
      C.say('LAGARTIXA DOURADA! Pegue para virar a lagartixa!', 3500);
      C.sfx.power();
    }
    if (!due && !S.gold && !S.shItem && !S.tmItem) {
      if (!S.shield && S.cd.shield <= 0) spawnPU('shield');
      else if (S.cd.clock <= 0) spawnPU('clock');
    }
    if (!due && !S.dead.leo && S.cd.msl <= 0 && S.lock <= 0 && S.leo.mode === 'idle') { S.salvo = { n: 3, t: 0 }; S.lock = 3.2; S.cd.msl = rnd(6, 8) * mult * tight; C.say('JATO INIMIGO: 3 MÍSSEIS! Saia das faixas com ! azul', 3200); }
    if (!S.dead.hen && S.liz.mode === 'wall') {
      S.liz.next -= dt;
      if (!due && S.liz.next <= 0 && S.lock <= 0) {
        if (Math.random() < 0.45) { S.liz.mode = 'ceil'; S.liz.t = 0; S.liz.slam = 1.2; S.lock = 7; C.sfx.growl(); C.say('LAGARTIXA NO TETO: PEDRAS CAINDO! Fuja das sombras de luz na lava', 3000); } else { startLeap(); S.lock = 4.8; }
        S.liz.next = rnd(6.5, 9.5) * mult * tight;
      }
    }
    if (!due && S.cd.gey <= 0 && S.lock <= 0) {
      if (S.round >= 2 && Math.random() < 0.5) { spawnGeyser(1); spawnGeyser(7); } else spawnGeyser(Math.floor(rnd(1, 8)));
      S.lock = 3.8; S.cd.gey = rnd(13, 19) * mult * tight;
    }
    if (!due && !S.dead.leo && S.cd.clone <= 0 && S.lock <= 0 && S.leo.mode === 'idle') { startClone(); S.lock = 5; S.cd.clone = rnd(18, 26) * mult * tight; }
    if (S.cd.prop <= 0) { spawnProps(); S.cd.prop = rnd(5, 8); }
  }
  function updGold(dt) {
    const k = S.gold, P = C.carObj.position;
    if (!k) return;
    k.g.rotation.y += 2.5 * dt; k.g.position.y = k.y + Math.sin(S.time * 3) * 0.5;
    const rel = k.z - C.cz;
    if (Math.abs(rel) < 4 && Math.abs(k.x - P.x) < 4.5 && Math.abs(k.y - P.y) < 6) startParkour();
    else if (rel > 14) { S.root.remove(k.g); S.gold = null; S.roundT = 5; }
  }

  /* ================= desabamento e final ================= */
  function startCollapse() {
    clearHazards(); endTimeStop(true);
    S.phase = 'collapse'; S.t = 0; S.deb = 1.5; S.gey = 3; S.alarm = 0; S.sput = false; S.boomT = 0;
    bars(true); C.shake(1.5); C.sfx.boom();
    C.say('A CAVERNA ESTÁ DESABANDO! COMBUSTÍVEL ACABANDO!', 3500);
  }
  function updCollapse(dt) {
    C.shake(0.8);
    S.alarm -= dt;
    if (S.alarm <= 0) { C.tone(880, 0.2, 'square', 0.12); S.alarm = 0.5; }
    if (S.t > 2.4 && !S.sput) { S.sput = true; C.engine(false); C.say('Sem combustível... plane e desvie das pedras!', 4000); }
    if (S.t > 1.2) {
      S.deb -= dt; S.gey -= dt;
      if (S.deb <= 0) { spawnRock(Math.floor(rnd(0, 9)), Math.random() < 0.35 ? 'spike' : 'rock', C.cz - Math.max(110, C.speed * 1.5)); S.deb = rnd(0.35, 0.6); }
      if (S.gey <= 0) { spawnGeyser(Math.floor(rnd(1, 8))); S.gey = rnd(2.2, 3.2); }
    }
    if ((S.boomT -= dt) <= 0) {                        // explosões e desabamento pela caverna toda
      C.burst(rnd(-28, 28), rnd(8, 50), C.cz - rnd(40, 150), [0xff5a14, 0xffb030, 0x555555], 22, 10);
      C.noise(0.4, 0.4, 900); S.boomT = rnd(0.25, 0.5);
      if (Math.random() < 0.25) flash('#ff7a30', 0.3);
    }
    updRocks(dt); updGeysers(dt);
  }
  function blast() {                                   // morrer aqui não muda nada: cai na lava e explode de qualquer jeito
    if (S.phase === 'final') return;
    S.phase = 'final'; S.t = 0;
    const P = C.carObj.position;
    C.carObj.visible = false; C.engine(false);
    C.sfx.boom();
    C.burst(P.x, P.y, C.cz, [0xff3300, 0xff9900, 0xffdd33, 0x444444], 90, 14);
    C.burst(P.x, P.y, C.cz, [0xff5a14, 0xffe080], 50, 6);
    C.shake(2); C.setFade('#fff', 1, 900);
  }

  /* ================= loop principal do chefão ================= */
  function update(dt) {
    if (!S || S.over) return;
    const rdt = dt;                                    // tempo real (o relógio dourado conta segundos reais)
    if (S.slow > 0) { S.slow -= dt; dt *= 0.4; }       // câmera lenta quando um inimigo cai
    S.t += dt; S.time += dt; S.pcz = C.cz;
    C.updateParticles(dt);
    if (S.phase === 'crack') { updCrack(dt); return; }
    if (!S.mm) S.jz = C.cz;
    if (S.reload > 0) S.reload -= dt;
    if (S.inv > 0) { S.inv -= dt; if (!S.mm) C.carObj.visible = S.inv <= 0 || Math.floor(S.time * 16) % 2 === 0; }
    if (S.ts.on) {
      S.ts.left -= rdt;
      if (S.ts.left <= 0) endTimeStop();
      else if ((S.ts.tick -= rdt) <= 0) { S.ts.tick = S.ts.left < 2 ? 0.25 : 0.5; C.tone((S.ts.alt = !S.ts.alt) ? 1250 : 950, 0.06, 'square', 0.08); }
    }
    const dtP = S.ts.on ? dt * TIME_CAR : dt, dtW = S.ts.on ? dt * TIME_WORLD : dt;   // jogador / ataques
    updCave(dtP);
    if (S.mm) updMM(dt); else if (S.form === 'jet') updJet(dtP); else updLizard(dtP);
    if (S.over) return;
    if (S.phase === 'final') { if (S.t >= 1.6) { S.over = true; C.win(END_TEXT); } return; }
    updCourse();
    updWrecks(dt);
    if (S.form === 'jet') updPShots(dt);
    if (S.vol) updVolley(dt);
    if (S.phase === 'collapse') updCollapse(dt);
    else {
      updLeo(dtW); updLiz(dtW);
      if (S.over) return;
      updShots(dtP);
      if (S.form === 'jet') {
        if (!S.ts.on && !S.vol && !S.mm) updSchedule(dt);   // com o tempo parado (ou mirando o míssil) nada novo nasce
        updMissiles(dtW); updRocks(dtW); updGeysers(dtW); updClones(dtW); updProps(dtW);
        updGold(dt); updPU(dt);
      }
    }
    if (S.over || S.phase === 'final') return;
    S.aura.visible = S.shield && S.form === 'jet';
    if (S.aura.visible) S.aura.userData.shell.material.opacity = 0.3 + 0.12 * Math.sin(S.time * 5);
    C.hud.speed.textContent = Math.round(C.speed * 3.6 * 1.5) + ' km/h';
    C.hud.bar.style.width = (hits() / (HITS_TO_KILL * 2)) * 100 + '%'; C.hud.bar.style.background = '#ff5a4d';
    C.hud.dist.textContent = `Chefão ${hits()}/${HITS_TO_KILL * 2}` + (S.mm ? ' · MÍSSIL: A/D troca o alvo' : S.form !== 'jet' ? '' : S.stock > 0 ? ' · ESPAÇO: míssil do chefe' : S.reload > 0 ? ` · RECARGA ${Math.ceil(S.reload)}s` : ' · ESPAÇO: tiro') + (S.shield ? ' · ESCUDO' : '') + (S.ts.on ? ` · TEMPO ${Math.ceil(S.ts.left)}s` : '');
  }

  addEventListener('keydown', (e) => {
    if (!S || S.over || e.key !== ' ' || e.repeat) return;
    if (S.form === 'lz' && S.lz) S.lz.want = 0.12;     // pulo (com um pequeno buffer)
    else if (!fireMissile()) fireSmall();              // com míssil do chefe guardado, ESPAÇO atira ele; senão sai o tiro pequeno
  });

  const D = { on: false, begin, update, clear, get active() { return D.on; } };
  return D;
}
