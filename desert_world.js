// desert_world.js — segundo mundo secreto do GTAlder.
// O game.js importa este arquivo, carrega os modelos daqui e usa estas fases/objetos quando o jogador acerta a senha da catraca.
// Para criar mais fases do deserto: adicione 2: { ... }, 3: { ... } em "levels" (mesmos campos de LEVELS no game.js).
export const DesertWorld = {
  id: 'desert',
  name: 'Deserto Secreto',
  music: 'desert_theme.mp3',   // música do deserto (mesma pasta do music.mp3). musicVolume: 0.55 por padrão

  // modelos extras (pasta objects/<dir>/<file>.obj + .mtl). Se o arquivo tiver outro nome, ponha file: 'nome'.
  models: {
    cactus: { dir: 'cactus', size: 5, rot: 0, byY: true },
    // lagartixa da fase 2 (objects/lizard/lizard.obj). noTex = cor única bege. Se ela andar de costas, ponha flip: true; se ficar pequena/grande, mude size.
    lizard: { dir: 'lizard', size: 3.2, rot: 0, align: 'wide', noTex: true },
  },
  fallbackColor: { cactus: 0x3c9a3e, lizard: 0xd9c59a },   // lizard: o bege da lagartixa

  // fases do deserto. Fase 1 = igual à fase 1 normal, só que na areia.
  levels: {
    1: {
      finish: 3000, cruise: 24, min: 8, max: 40, obsGap: [30, 60], missile: [14, 26], enemy: null,
      sand: true,              // filtro amarelo-areia na grama
      fog: 0xf1dca8,           // névoa/horizonte quente
      groundCol: 0xc9a85a,     // luz rebatida do chão
      sunCol: 0xfff0c8,        // sol mais quente
      intro: 'MUNDO SECRETO: O DESERTO!',
    },
    // Fase 2: você vira a LAGARTIXA BEGE (sem arma). ESPAÇO pula: quanto mais tempo segurar, mais alto e mais longe (toque = ~14 m, segurar até ~0,5 s = ~32 m).
    // rifts = intervalo (m) entre fendas; riftLen = comprimento normal (10-19 m); bigRift = chance (0 a 1) de a fenda ser GRANDE, com bigLen de comprimento (22-28 m: só passa segurando quase tudo).
    // As fendas rasgam o mapa inteiro (chão e as 3 faixas) e embaixo é escuro. Cair = morte normal (alunos aparecem do outro lado).
    // Galinha e capivara dá para pular por cima; cacto é alto demais: desvie de faixa (A/D).
    2: {
      finish: 3000, cruise: 28, min: 10, max: 44, obsGap: [26, 50], missile: [12, 22], enemy: null,
      gecko: true,
      rifts: [55, 105], riftLen: [10, 19], bigRift: 0.3, bigLen: [22, 28],
      sand: true, fog: 0xf1dca8, groundCol: 0xc9a85a, sunCol: 0xfff0c8,
      intro: 'DESERTO FASE 2: você é uma lagartixa! ESPAÇO pula (segure para pular mais alto). Cuidado com as fendas!',
    },
    // Fase 3: MIRAGENS. Você é o carro (com o power-up da lagartixa verde, como na fase 1). De tempos em tempos a pista vira uma bifurcação de 2 ou 3 vias (faixas, A/D):
    // só UMA tem chão de verdade, as outras são buracos. O que aparece na tela pode mentir: buraco desenhado no chão real ou chão desenhado sobre buraco.
    // A miragem PISCA a verdade, e a sombra de um aluno voando por cima de uma via mostra o chão de verdade dela.
    // mirage.gap = distância (m) entre uma bifurcação e a próxima; len = comprimento do trecho (12-19 m, a lagartixa verde consegue pular); three = chance (0 a 1) de ter 3 vias (senão 2).
    3: {
      finish: 3000, cruise: 28, min: 10, max: 44, obsGap: [30, 55], missile: [14, 26], enemy: null,
      mirage: { gap: [90, 160], len: [12, 19], three: 0.5 },
      sand: true, fog: 0xf1dca8, groundCol: 0xc9a85a, sunCol: 0xfff0c8,
      final: true,             // ao chegar: tela de vitória. Para criar a fase 4, tire isto daqui e adicione 4: { ... }
      intro: 'DESERTO FASE 3: miragens! Em cada bifurcação só uma via tem chão de verdade. O que pisca é miragem, e a sombra dos alunos mostra o chão real.',
      introMs: 7000,
    },
  },

  // o que aparece ao lado da pista e na pista (nome do modelo, peso)
  scenery: [['cactus', 0.7], ['rock', 0.3]],
  obstacles: [['chicken', 0.38], ['capybara', 0.38], ['cactus', 0.24]],
  staticObstacles: ['cactus'],   // obstáculos que não correm nem trocam de faixa
};
