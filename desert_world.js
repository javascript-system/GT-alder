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
    // Fase 3: MIRAGENS (não dá para frear; poucos inimigos na estrada normal). Você é o carro (com o power-up da lagartixa verde, como na fase 1; ESPAÇO pula). De tempos em tempos a pista vira uma bifurcação com 2 ou 3 CURVAS
    // (esquerda, meio, direita). Cada via começa com 1 faixa, alarga para 3 e tem um buraco igual ao da fase 2; só UMA via é real, nas outras você cai no limbo.
    // Cada via pode ter MIRAGEM (mostra o contrário da verdade): em buraco com miragem, pedaços do chão somem e mostram o buraco (um some, outro aparece, aleatório);
    // em via real com miragem, ela pode ficar levemente vermelha e/ou pedaços do buraco somem mostrando o chão. A via real sempre tem inimigos no chão (as falsas nunca).
    // mirage.gap = distância (m) entre o fim de uma bifurcação e o começo da próxima; len = comprimento do buraco (12-19 m, a lagartixa verde consegue pular); three = chance (0 a 1) de 3 curvas (senão 2).
    3: {
      finish: 3000, cruise: 28, min: 10, max: 44, obsGap: [60, 110], missile: [14, 26], enemy: null,   // obsGap grande: poucos inimigos na estrada normal
      mirage: { gap: [110, 200], len: [12, 19], three: 0.5 },
      sand: true, fog: 0xf1dca8, groundCol: 0xc9a85a, sunCol: 0xfff0c8,
      final: true,             // ao chegar: tela de vitória. Para criar a fase 4, tire isto daqui e adicione 4: { ... }
      intro: 'DESERTO FASE 3: miragens! Em cada bifurcação só uma via é real: é a que tem inimigos no chão. Você não pode frear. Miragem vai falhando em pedaços.',
      introMs: 7500,
    },
  },

  // o que aparece ao lado da pista e na pista (nome do modelo, peso)
  scenery: [['cactus', 0.7], ['rock', 0.3]],
  obstacles: [['chicken', 0.38], ['capybara', 0.38], ['cactus', 0.24]],
  staticObstacles: ['cactus'],   // obstáculos que não correm nem trocam de faixa
};
