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
    // Fase 2: alunos atiram-se atrás de você (ESPAÇO atira, igual à fase 2 normal) + buracos reais na pista.
    // enemy = intervalo (s) entre alunos; craters = intervalo (m) entre fileiras de buracos. Cair num buraco = morte normal.
    2: {
      finish: 3000, cruise: 28, min: 10, max: 44, obsGap: [28, 52], missile: [12, 22],
      enemy: [2.6, 4.4], enemySpeed: [9, 15],
      craters: [34, 62],
      sand: true, fog: 0xf1dca8, groundCol: 0xc9a85a, sunCol: 0xfff0c8,
      final: true,             // ao chegar: tela de vitória. Para criar a fase 3, tire isto daqui e adicione 3: { ... }
      intro: 'DESERTO FASE 2: ESPAÇO atira nos alunos. Cuidado com os buracos!',
    },
  },

  // o que aparece ao lado da pista e na pista (nome do modelo, peso)
  scenery: [['cactus', 0.7], ['rock', 0.3]],
  obstacles: [['chicken', 0.38], ['capybara', 0.38], ['cactus', 0.24]],
  staticObstacles: ['cactus'],   // obstáculos que não correm nem trocam de faixa
};
