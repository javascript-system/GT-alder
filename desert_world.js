// desert_world.js — segundo mundo secreto do GTAlder.
// O game.js importa este arquivo, carrega os modelos daqui e usa estas fases/objetos quando o jogador acerta a senha da catraca.
// Para criar mais fases do deserto: adicione 2: { ... }, 3: { ... } em "levels" (mesmos campos de LEVELS no game.js).
export const DesertWorld = {
  id: 'desert',
  name: 'Deserto Secreto',

  // modelos extras (pasta objects/<dir>/<file>.obj + .mtl). Se o arquivo tiver outro nome, ponha file: 'nome'.
  models: {
    cactus: { dir: 'cactus', size: 5, rot: 0, byY: true },
  },
  fallbackColor: { cactus: 0x3c9a3e },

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
    // Fase 2: você vira uma LAGARTIXA BEGE (sem arma). ESPAÇO pula: toque rápido = pulo baixo, segurando = pulo alto e longo.
    // rifts  = intervalo (m) entre fendas; riftLen = comprimento de cada fenda (10-19 m; pulo baixo cobre ~14 m, pulo alto ~24 m).
    // As fendas rasgam o mapa inteiro (chão e as 3 faixas) e embaixo é escuro. Cair = morte normal (alunos aparecem do outro lado).
    // Obstáculos (galinha, capivara) dá para pular por cima; cacto é alto demais: desvie de faixa (A/D).
    2: {
      finish: 3000, cruise: 28, min: 10, max: 44, obsGap: [26, 50], missile: [12, 22], enemy: null,
      gecko: true,
      rifts: [55, 105], riftLen: [10, 19],
      sand: true, fog: 0xf1dca8, groundCol: 0xc9a85a, sunCol: 0xfff0c8,
      final: true,             // ao chegar: tela de vitória. Para criar a fase 3, tire isto daqui e adicione 3: { ... }
      intro: 'DESERTO FASE 2: você é uma lagartixa! ESPAÇO pula (segure para pular mais alto). Cuidado com as fendas!',
    },
  },

  // o que aparece ao lado da pista e na pista (nome do modelo, peso)
  scenery: [['cactus', 0.7], ['rock', 0.3]],
  obstacles: [['chicken', 0.38], ['capybara', 0.38], ['cactus', 0.24]],
  staticObstacles: ['cactus'],   // obstáculos que não correm nem trocam de faixa
};
