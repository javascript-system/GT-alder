import { Game } from './game.js';

const $ = (id) => document.getElementById(id);
const screens = ['s-click', 's-press', 's-menu', 's-levels', 's-story', 's-win', 's-lose', 's-victory', 's-again', 's-bossdead'];
const video = $('bgvid');

const STORY =
  'Você estava dando aula para o 7B, mas estavam fazendo muita bagunça e você ficou cansado. ' +
  'O seu objetivo é fugir com o seu carro e não deixar que os seus melhores alunos te alcancem, ' +
  'para descansar em paz não eterna.';

let current = 's-click';
let loaded = false;
let typer = null;
let typing = false;
let level = 1;
const vText = document.createElement('p');
vText.className = 'big hidden';
vText.style.cssText = 'max-width:16em;padding:24px;line-height:1.3;font-family:Georgia,serif';
$('s-victory').appendChild(vText);

function show(id) {
  current = id;
  screens.forEach((s) => $(s).classList.toggle('hidden', s !== id));
}

/* 1) Clique para iniciar -> toca o vídeo e carrega os assets */
$('s-click').addEventListener('click', () => {
  if (current !== 's-click') return;
  show('s-press');
  video.controls = false;
  video.play().catch(() => {});
  Game.loadAssets((p) => ($('press-text').textContent = `Carregando... ${Math.round(p * 100)}%`)).then(() => {
    loaded = true;
    $('press-text').textContent = 'Pressione ENTER';
  });
});

/* 2) ENTER -> tela principal */
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (current === 's-press' && loaded) show('s-menu');
  else if (current === 's-story') advanceStory();
});

/* Códigos secretos no menu: "aldemas" abre a escolha de fase; "alder" (ou aldemas) mostra o botão de testar sem propagandas.
   O botão é só para testes e não mexe no chefão final. */
let typed = '';
let adsOff = false;
window.addEventListener('keydown', (e) => {
  if (current !== 's-menu' || e.key.length !== 1) return;
  typed = (typed + e.key.toLowerCase()).slice(-7);
  if (typed.endsWith('aldemas')) { typed = ''; $('btn-noads').classList.remove('hidden'); show('s-levels'); }
  else if (typed.endsWith('alder')) { typed = ''; $('btn-noads').classList.remove('hidden'); }
});
$('btn-noads').addEventListener('click', () => {
  adsOff = !adsOff;
  $('btn-noads').textContent = adsOff ? 'Propagandas desativadas (clique para ativar)' : 'Desativar propagandas';
});
document.querySelectorAll('.lvl').forEach((b) =>
  b.addEventListener('click', () => { level = +b.dataset.lv; startGame(); }));
$('btn-levels-back').addEventListener('click', () => show('s-menu'));

/* 3) Jogar -> historinha */
$('btn-play').addEventListener('click', () => {
  show('s-story');
  typeStory();
});

function typeStory() {
  const el = $('story-text');
  el.textContent = '';
  let i = 0;
  typing = true;
  clearInterval(typer);
  typer = setInterval(() => {
    el.textContent = STORY.slice(0, ++i);
    if (i >= STORY.length) { clearInterval(typer); typing = false; }
  }, 35);
}

function advanceStory() {
  if (typing) {            // primeiro toque: completa o texto
    clearInterval(typer);
    typing = false;
    $('story-text').textContent = STORY;
  } else {                 // segundo toque: começa o jogo
    level = 1;
    startGame();
  }
}
document.querySelector('.story-box').addEventListener('click', advanceStory);

/* 4) Jogo */
function startGame(opts = {}) {
  screens.forEach((s) => $(s).classList.add('hidden'));
  current = 'playing';
  video.pause();
  document.body.classList.add('playing');
  $('hud').classList.remove('hidden');
  Game.start(level, opts);
}

let victoryTimer;
function goAgain() {
  clearTimeout(victoryTimer);
  if (current === 's-victory') show('s-again');
}

Game.onEnd = (result, lv, canRevive, endText) => {
  if (current !== 'playing') return;      // ignora fim de fase atrasado (ex.: depois do Ctrl+E)
  level = lv;
  $('hud').classList.add('hidden');
  $('warn').classList.add('hidden');
  $('ammo').classList.add('hidden');
  kpEl.classList.add('hidden'); kpCb = null;
  wmEl.classList.add('hidden'); wmCb = null;
  if (result === 'win' && lv >= 4) {
    // vitória final: a imagem tem texto, então aparece sozinha; depois só o botão
    $('victory-img').classList.toggle('hidden', !!endText);   // chefão do deserto: texto no lugar da imagem
    vText.textContent = endText || '';
    vText.classList.toggle('hidden', !endText);
    show('s-victory');
    victoryTimer = setTimeout(goAgain, endText ? 12000 : 8000);
  } else if (result === 'win') {
    $('win-sub').textContent = (Game.inSecret() ? {
      1: 'O deserto não acabou... o chão começou a rachar, e agora você vai ter que correr como uma lagartixa e pular as fendas.',
      2: 'Você atravessou as fendas, mas o calor está brincando com a sua vista... Nem tudo que parece chão é chão. Cuidado com as miragens!',
      3: 'Você passou pelas miragens, mas a noite caiu sobre o deserto. Um jato espera na pista... Hora de decolar, e bem mais rápido!',
    } : {
      1: 'Mas eles ainda estão na sua cola... e agora os alunos vêm atrás de você.',
      2: 'A estrada acabou no rio. Hora de pegar o barco... mas tem algo nadando atrás de você.',
      3: 'Você despistou o jacaré, mas a noite caiu e o mar acabou. Hora de decolar.',
    })[lv];
    $('btn-next').textContent = `Fase ${lv + 1}`;
    show('s-win');
  } else if (lv >= 5) {
    show('s-bossdead');                 // chefão: tudo preto + mensagem
  } else {
    // tela de morte: reviver (anúncio, 1x por fase) ou tentar novamente
    $('btn-revive').classList.toggle('hidden', !canRevive);
    show('s-lose');
  }
};

$('s-victory').addEventListener('click', goAgain);
window.addEventListener('keydown', (e) => { if (e.key === 'Enter') goAgain(); });
$('btn-again').addEventListener('click', () => { level = 1; startGame(); });

// no mundo secreto o "próxima fase" continua no deserto (retry mantém o mundo atual); no normal volta ao mundo normal
$('btn-next').addEventListener('click', () => { level = Math.min(5, level + 1); startGame(Game.inSecret() ? { retry: true } : {}); });

/* Anúncios: 5s até poder pular */
const AD_COUNT = 7; // ads/1.webp ... ads/7.webp
function showAd(done) {
  $('ad-img').src = `ads/${1 + Math.floor(Math.random() * AD_COUNT)}.webp`;
  $('ad').classList.remove('hidden');
  $('ad-msg').className = 'hidden';
  $('ad-img').classList.remove('hidden');
  const btn = $('ad-skip');
  btn.classList.remove('hidden');
  let t = 5;
  btn.disabled = true;
  btn.textContent = `Pular anúncio em ${t}s`;
  const iv = setInterval(() => {
    if (--t > 0) { btn.textContent = `Pular anúncio em ${t}s`; return; }
    clearInterval(iv);
    btn.disabled = false;
    btn.textContent = 'Pular anúncio';
  }, 1000);
  btn.onclick = () => {
    if (btn.disabled) return;
    $('ad').classList.add('hidden');
    done();
  };
}
Game.onAd = () => (adsOff ? Game.resume() : showAd(() => Game.resume()));

/* Tentar novamente: repete a fase atual */
$('btn-revive').addEventListener('click', () => (adsOff ? doRevive() : showReviveAd()));
document.querySelectorAll('.retry').forEach((b) => b.addEventListener('click', () => startGame({ retry: true })));

/* Anúncio de reviver: 30s. Pular só depois de 5s e perde o prêmio. */
function showReviveAd() {
  const msg = $('ad-msg'), btn = $('ad-skip'), img = $('ad-img');
  img.src = `ads/${1 + Math.floor(Math.random() * AD_COUNT)}.webp`;
  img.classList.remove('hidden');
  $('ad').classList.remove('hidden');
  msg.className = '';
  msg.textContent = 'Assista até o fim para reviver: 30s';
  btn.classList.add('hidden');
  btn.disabled = false;
  btn.textContent = 'Pular anúncio';
  let t = 0;
  const iv = setInterval(() => {
    t += 0.25;
    msg.textContent = `Assista até o fim para reviver: ${Math.ceil(30 - t)}s`;
    if (t >= 5) btn.classList.remove('hidden');
    if (t >= 30) {
      clearInterval(iv);
      doRevive();
    }
  }, 250);
  btn.onclick = () => {
    clearInterval(iv);
    img.classList.add('hidden');
    btn.classList.add('hidden');
    msg.className = 'lost';
    msg.textContent = 'Você perdeu o prêmio! Recomeçando...';
    setTimeout(() => { $('ad').classList.add('hidden'); msg.className = 'hidden'; startGame(Game.inSecret() ? { retry: true } : {}); }, 2200);
  };
}

function doRevive() {
  $('ad').classList.add('hidden');
  $('ad-msg').className = 'hidden';
  screens.forEach((s) => $(s).classList.add('hidden'));
  current = 'playing';
  $('hud').classList.remove('hidden');
  Game.revive();
}

/* Catraca secreta: teclado de senha (o game.js chama Game.onKeypad(callback); a senha em si é conferida lá).
   Digite 4 números (teclado ou botões); ESC ou "Sair" cancela e o carro dá ré. */
const kpEl = $('keypad');
let kpCb = null, kpCode = '', kpBusy = false;
function kpRender() { $('kp-display').textContent = [...kpCode.padEnd(4, '_')].join(' '); }
function kpClose(val) {
  if (!kpCb) return;
  const cb = kpCb;
  kpCb = null;
  kpEl.classList.add('hidden');
  cb(val);
}
function kpPress(k) {
  if (!kpCb || kpBusy) return;
  if (k === 'exit') return kpClose(null);
  if (k === 'back') kpCode = kpCode.slice(0, -1);
  else if (/^\d$/.test(k) && kpCode.length < 4) kpCode += k;
  kpRender();
  if (kpCode.length === 4) { kpBusy = true; setTimeout(() => kpClose(kpCode), 350); }
}
Game.onKeypad = (cb) => { kpCb = cb; kpCode = ''; kpBusy = false; kpRender(); kpEl.classList.remove('hidden'); };
kpEl.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => kpPress(b.dataset.k)));
window.addEventListener('keydown', (e) => {
  if (!kpCb) return;
  if (e.key === 'Escape') kpPress('exit');
  else if (e.key === 'Backspace') kpPress('back');
  else if (/^\d$/.test(e.key)) kpPress(e.key);
});

/* Menu de fases do mundo secreto: o game.js chama Game.onWorldMenu(mundo, callback) quando a senha 0397 é digitada na catraca.
   Os botões vêm de world.levels (desert_world.js), então novas fases aparecem aqui sozinhas. callback(numero) ou callback(null) = Voltar. */
const wmEl = $('worldmenu');
let wmCb = null;
function wmClose(v) {
  if (!wmCb) return;
  const cb = wmCb;
  wmCb = null;
  wmEl.classList.add('hidden');
  cb(v);
}
Game.onWorldMenu = (world, cb) => {
  wmCb = cb;
  $('wm-title').textContent = `${world.name}: escolha a fase`;
  const box = $('wm-btns');
  box.innerHTML = '';
  Object.keys(world.levels).forEach((n) => {
    const b = document.createElement('button');
    b.textContent = `Fase ${n}`;
    b.addEventListener('click', () => wmClose(+n));
    box.appendChild(b);
  });
  const back = document.createElement('button');
  back.className = 'small';
  back.textContent = 'Voltar';
  back.addEventListener('click', () => wmClose(null));
  box.appendChild(back);
  wmEl.classList.remove('hidden');
};
window.addEventListener('keydown', (e) => { if (wmCb && e.key === 'Escape') wmClose(null); });

/* Ctrl+E: volta para o menu principal (de qualquer tela, menos as de carregamento) */
window.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'e')) return;
  e.preventDefault();
  if (current === 's-click' || current === 's-press' || current === 's-menu') return;
  Game.stop();
  clearInterval(typer); typing = false; clearTimeout(victoryTimer);
  kpEl.classList.add('hidden'); kpCb = null;
  wmEl.classList.add('hidden'); wmCb = null;
  $('ad').classList.add('hidden'); $('ad-msg').className = 'hidden';
  ['hud', 'ammo', 'warn', 'hint', 'aim'].forEach((id) => $(id).classList.add('hidden'));
  $('redtint').classList.remove('on');
  $('fade').style.opacity = 0;
  document.querySelectorAll('.bwarn').forEach((n) => n.remove());
  document.body.classList.remove('playing');
  show('s-menu');
  video.play().catch(() => {});
});
