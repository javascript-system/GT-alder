// desert_world.js — segundo mundo secreto do GTAlder.
// O game.js importa este arquivo, carrega os modelos daqui e usa estas fases/objetos quando o jogador acerta a senha da catraca.
// Para criar mais fases do deserto: adicione 2: { ... }, 3: { ... } em "levels" (mesmos campos de LEVELS no game.js).
export const DesertWorld = {
  id: 'desert',
  name: 'Deserto Secreto',

  music: 'desert_theme.mp3',     // toca no lugar do music.mp3 enquanto estiver no deserto
  musicVolume: 0.55,

  // modelos extras (pasta objects/<dir>/<file>.obj + .mtl). Se o arquivo tiver outro nome, ponha file: 'nome'.
  models: {
    cactus: { dir: 'cactus', size: 5, rot: 0, byY: true },
    // lagarto (objects/lizard/lizard.obj): cor única verde-clara. Se ficar de costas, ponha flip: true.
    lizard: { dir: 'lizard', size: 4.2, rot: 0, align: 'wide', noTex: true },
  },
  fallbackColor: { cactus: 0x3c9a3e, lizard: 0x9be36a },

  // power-up do deserto: o lagarto substitui o avião (mesma duração: 3,5 + 12 + 3,5 + 2,2 s)
  powerup: {
    model: 'lizard', itemScale: 0.5,
    duration: 21.2, blink: 2.2,     // tempo total e quanto pisca no fim
    jumpV: 24, gravity: 36,         // pulo ~8 m de altura (passa por cima de cacto, que tem ~5 m)
    bounce: 14,                     // quique depois de esmagar algo
  },

  // fases do deserto. Fase 1 = igual à fase 1 normal, só que na areia.
  levels: {
    1: {
      finish: 3000, cruise: 24, min: 8, max: 40, obsGap: [30, 60], missile: [14, 26], enemy: null,
      sand: true,              // filtro amarelo-areia na grama
      fog: 0xf1dca8,           // névoa/horizonte quente
      groundCol: 0xc9a85a,     // luz rebatida do chão
      sunCol: 0xfff0c8,        // sol mais quente
      final: true,             // ao chegar: tela normal de zerar o jogo (depois isto vira "próxima fase")
      intro: 'MUNDO SECRETO: O DESERTO!',
    },
  },

  // o que aparece ao lado da pista e na pista (nome do modelo, peso)
  scenery: [['cactus', 0.7], ['rock', 0.3]],
  obstacles: [['chicken', 0.38], ['capybara', 0.38], ['cactus', 0.24]],
  staticObstacles: ['cactus'],   // obstáculos que não correm nem trocam de faixa
};
