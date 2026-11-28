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
    // jato da fase 4 (objects/jet/jet.obj + jet.mtl). Se ele voar de costas, troque rot (Math.PI <-> 0); se ficar grande/pequeno, mude size.
    jet: { dir: 'jet', size: 5, rot: Math.PI },
  },
  fallbackColor: { cactus: 0x3c9a3e, lizard: 0xd9c59a, jet: 0xb8bcc8 },   // lizard: o bege da lagartixa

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
      intro: 'DESERTO FASE 3: miragens! Em cada bifurcação só uma via é real: é a que tem inimigos no chão. Você não pode frear. Miragem vai falhando em pedaços.',
      introMs: 7500,
    },
    // Fase 4: igual à fase 4 normal (noite, decolagem, 9 filas no céu), mas você pilota um JATO e embaixo tem o deserto.
    // Bem mais rápido, bem mais obstáculos, e o jato ocupa só 1 fila das 9 (jet: true). Ao pousar: tela de vitória.
    // row9.free = meia largura da janela livre (1 = 3 filas livres); row9.n = obstáculos por fileira; land = distância (m) da descida para o pouso.
    4: {
      finish: 4500, cruise: 62, min: 45, max: 88, obsGap: [26, 44], missile: [24, 36], warnT: 2.4, enemy: null,
      plane: true, jet: true, night: true, scenery: true, sand: true, land: 230,
      row9: { free: 1, n: [2, 4] },
      toBoss: true,            // ao pousar: a rua quebra e começa a fase 5 (chefão, desert_boss.js)
      intro: 'DESERTO FASE 4: você é um JATO! Muito mais rápido, e ocupa só 1 fila. Desvie de tudo!',
      introMs: 5000,
    },
    // Fase 5: CHEFÃO na caverna de lava (desert_boss.js faz tudo). bossFight faz a morte mostrar "Aldemir morreu"; música: desert_boss.mp3.
    5: {
      finish: 1e6, cruise: 86, min: 38, max: 118, obsGap: [40, 60], missile: [9999, 9999], enemy: null,
      boss: true, bossFight: true, jet: true, night: true,
      intro: 'CHEFÃO: a caverna é a sua última chance!', introMs: 3500,
    },
  },

  // o que aparece ao lado da pista e na pista (nome do modelo, peso)
  scenery: [['cactus', 0.7], ['rock', 0.3]],
  obstacles: [['chicken', 0.38], ['capybara', 0.38], ['cactus', 0.24]],
  staticObstacles: ['cactus'],   // obstáculos que não correm nem trocam de faixa
};
