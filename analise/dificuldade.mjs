// Quantas rodadas cada tipo de jogador sobrevive? Usa o mesmo motor do jogo.
// Rode com: node analise/dificuldade.mjs [rodadas por célula]
import { readFileSync } from 'node:fs';
import { CLASSES, DIFICULDADES, TRIMESTRES, acumula, simula, vitoriasSobreCdi } from '../site/motor.js';

const EVENTOS = JSON.parse(readFileSync(new URL('../site/eventos.json', import.meta.url)));
const RODADAS = Number(process.argv[2] ?? 1500);

// +1 se a classe bate o CDI por 3 pontos no trimestre, -1 se perde por 3, 0 no meio
const SINAIS = EVENTOS.map(e => CLASSES.map(c => {
  const excesso = acumula(e.retornos[c.id]) - acumula(e.retornos.cdi);
  return excesso >= 0.03 ? 1 : excesso <= -0.03 ? -1 : 0;
}));

// Fração de vitórias de cada classe sobre o CDI, como a tela mostra: nas crises e fora delas
const [NAS_CRISES, FORA_DELAS] = [true, false].map(crise =>
  vitoriasSobreCdi(EVENTOS, crise).map(({ vitorias, total }) => vitorias / total));

/** Aposta `aposta`% na classe com melhor chance de bater o CDI e deixa o resto no caixa.
 *  `memoria` é a probabilidade de lembrar o que cada classe fez em cada evento.
 *  Quem segue a tela ignora os cenários e escolhe a classe que mais venceu o CDI naquele tipo de trimestre. */
function decide({ aposta, memoria, compraParecer, segueTela }, sorteio, resultado) {
  const { recursos, capital } = resultado;
  const parecer = compraParecer && !recursos.has('research') && capital > 0.8;
  const ve = parecer || recursos.has('research');
  const chances = sorteio.chances.map((c, i) => (recursos.has('cenario') && i === sorteio.descartado ? 0 : c));
  const total = chances.reduce((a, b) => a + b, 0);

  const notas = CLASSES.map((classe, i) => {
    if (i === 0 || (classe.limite && !recursos.has(classe.id))) return -Infinity;
    if (segueTela) return (sorteio.crise ? NAS_CRISES : FORA_DELAS)[i];
    return sorteio.cenarios.reduce((nota, carta, j) =>
      nota + (chances[j] / total) * (ve || Math.random() < memoria ? SINAIS[carta][i] : 0), 0);
  });
  const melhor = notas.indexOf(Math.max(...notas));
  const pesos = [100, 0, 0, 0, 0, 0];
  if (notas[melhor] > 0.2) {
    pesos[melhor] = Math.min(aposta, CLASSES[melhor].limite ?? 100);
    pesos[0] = 100 - pesos[melhor];
  }
  return { pesos, parecer };
}

function jogaRodada(spread, jogador) {
  const partida = { semente: Math.floor(Math.random() * 2 ** 32), spread, recursos: [], trimestres: [] };
  while (true) {
    const resultado = simula(partida, EVENTOS);
    const t = partida.trimestres.length;
    if (resultado.quebrouEm || t === TRIMESTRES) return resultado;
    if (t % 4 === 0 && partida.recursos.length === t / 4) {
      const ofertas = resultado.rodada.ofertas[t / 4].filter(id => !resultado.recursos.has(id));
      partida.recursos.push(ofertas[Math.floor(Math.random() * 3)]);
    } else {
      partida.trimestres.push(decide(jogador, resultado.rodada.trimestres[t], resultado));
    }
  }
}

const JOGADORES = {
  'Só CDI': { aposta: 0, memoria: 0 },
  'Lembra 30% da história': { aposta: 30, memoria: 0.3 },
  'Lembra 70% da história': { aposta: 30, memoria: 0.7 },
  'Segue o histórico que a tela mostra': { aposta: 30, memoria: 0, segueTela: true },
  'Compra o relatório sempre': { aposta: 30, memoria: 0, compraParecer: true },
};

console.log(`| Jogador | ${DIFICULDADES.map(d => `CDI + ${d.spread}%`).join(' | ')} |`);
console.log(`|---|${DIFICULDADES.map(() => '---:|').join('')}`);
for (const [nome, jogador] of Object.entries(JOGADORES)) {
  const colunas = DIFICULDADES.map(({ spread }) => {
    let vivas = 0;
    for (let i = 0; i < RODADAS; i++) if (!jogaRodada(spread, jogador).quebrouEm) vivas++;
    return `${Math.round((vivas / RODADAS) * 100)}%`;
  });
  console.log(`| ${nome} | ${colunas.join(' | ')} |`);
}
