// Regras do jogo. Este arquivo não conhece a tela: recebe as decisões e devolve o que aconteceu.
// Tudo é recalculado a partir da semente e das decisões, então uma rodada salva cabe em poucos números.

export const CAPITAL = 10; // capital do jogador, em R$ milhões
export const DIVIDA = 90; // dinheiro captado a CDI + spread, em R$ milhões
export const TRIMESTRES = 12;
export const CUSTO_DO_PARECER = 0.5; // em R$ milhões
export const AJUDA_DA_LINHA = 5; // em R$ milhões

export const CLASSES = [
  { id: 'cdi', nome: 'CDI', detalhe: 'o que sobrar' },
  { id: 'bolsa', nome: 'Bolsa', detalhe: 'Ibovespa' },
  { id: 'dolar', nome: 'Dólar', detalhe: 'câmbio' },
  { id: 'inflacao', nome: 'Inflação', detalhe: 'IMA-B' },
  { id: 'ouro', nome: 'Ouro', detalhe: 'até 20%', limite: 20 },
  { id: 'petroleo', nome: 'Petróleo', detalhe: 'até 20%', limite: 20 },
];

export const DIFICULDADES = [
  { spread: 2, nome: 'Tranquilo' },
  { spread: 4, nome: 'Apertado' },
  { spread: 6, nome: 'Difícil' },
  { spread: 8, nome: 'Quase impossível' },
];

export const RECURSOS = {
  research: { nome: 'Equipe de research', efeito: 'O parecer passa a ser de graça em todos os trimestres.' },
  cenario: { nome: 'Inteligência de mercado', efeito: 'Um cenário errado é descartado antes de cada decisão.' },
  put: { nome: 'Put de Ibovespa', efeito: 'A perda da bolsa para em 8% no trimestre. Custa 0,5% da posição por trimestre.' },
  stop: { nome: 'Stop de perda', efeito: 'Classe que cair mais de 5% em um mês vai para o CDI até o fim do trimestre.' },
  linha: { nome: 'Linha de liquidez', efeito: 'Se o capital zerar, entram R$ 5 milhões. Vale uma vez.' },
  socio: { nome: 'Novo sócio', efeito: 'O capital base sobe de R$ 10 para R$ 14 milhões.' },
  renegocia: { nome: 'Renegociação da dívida', efeito: 'O spread cai 1 ponto até o fim da rodada.' },
  ouro: { nome: 'Mesa de ouro', efeito: 'Libera o ouro, com até 20% da carteira.' },
  petroleo: { nome: 'Mesa de petróleo', efeito: 'Libera o petróleo, com até 20% da carteira.' },
  perf: { nome: 'Taxa de performance', efeito: 'Você recebe 20% a mais sobre tudo o que o capital ganhar no trimestre.' },
};

const soma = lista => lista.reduce((a, b) => a + b, 0);

/** Retorno acumulado (0,05 = 5%) de uma lista de retornos mensais em %. */
export const acumula = meses => meses.reduce((fator, r) => fator * (1 + r / 100), 1) - 1;

/** Gerador de números aleatórios com semente (mulberry32): mesma semente, mesma sequência. */
export function sorteador(semente) {
  let estado = semente;
  return () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sorteia os cenários dos 12 trimestres e a ordem dos recursos oferecidos a cada ano. */
export function sorteiaRodada(semente, eventos) {
  const acaso = sorteador(semente);
  const usados = new Set();
  const indices = crise => eventos.flatMap((e, i) => (e.crise === crise ? [i] : []));
  const crises = indices(true);
  const comuns = indices(false);

  const tira = baralho => {
    const livres = baralho.filter(i => !usados.has(i));
    const carta = livres[Math.floor(acaso() * livres.length)];
    usados.add(carta);
    return carta;
  };

  const trimestres = [];
  for (let t = 0; t < TRIMESTRES; t++) {
    const crise = t % 4 === 3; // o último trimestre do ano é sempre de crise
    const cenarios = [0, 1, 2].map(i => tira(crise || (i === 2 && acaso() < 0.5) ? crises : comuns));
    const chances = crise ? [40, 35, 25] : [50, 35, 15];
    const dado = acaso() * 100;
    const saiu = dado < chances[0] ? 0 : dado < chances[0] + chances[1] ? 1 : 2;
    const errados = [0, 1, 2].filter(i => i !== saiu);
    trimestres.push({ crise, cenarios, chances, saiu, descartado: errados[acaso() < 0.5 ? 0 : 1] });
  }

  const ofertas = [0, 1, 2].map(() => {
    const restam = Object.keys(RECURSOS);
    const ordem = [];
    while (restam.length) ordem.push(restam.splice(Math.floor(acaso() * restam.length), 1)[0]);
    return ordem;
  });
  return { trimestres, ofertas };
}

/** Spread cobrado no trimestre t: sobe 1 ponto por ano, e a renegociação tira 1. */
export function spreadNoTrimestre(partida, recursos, t) {
  return partida.spread + Math.floor(t / 4) - (recursos.has('renegocia') ? 1 : 0);
}

/** Roda os três meses de um trimestre. `retornos` tem uma linha por classe, em fração. */
function rodaTrimestre({ pesos, ativos, divida, retornos, spread, recursos, temLinha }) {
  const inicio = ativos;
  const parou = CLASSES.map(() => false);
  const capital = [];
  let posicoes = pesos.map(peso => (inicio * peso) / 100);
  let bolsa = 1;
  let usouLinha = false;
  let quebrou = false;

  for (let mes = 0; mes < 3; mes++) {
    const cdi = retornos[0][mes];
    posicoes = posicoes.map((valor, i) => valor * (1 + (parou[i] ? cdi : retornos[i][mes])));
    bolsa *= 1 + retornos[1][mes];
    if (recursos.has('put') && !parou[1]) {
      posicoes[1] = ((inicio * pesos[1]) / 100) * Math.max(bolsa - 0.005, 0.915);
    }
    if (recursos.has('stop')) {
      retornos.forEach((r, i) => { if (i > 0 && r[mes] < -0.05) parou[i] = true; });
    }

    divida *= (1 + cdi) * (1 + spread) ** (1 / 12);
    ativos = soma(posicoes);
    if (ativos <= divida) {
      if (!temLinha || usouLinha) {
        quebrou = true;
        capital.push(0);
        break;
      }
      usouLinha = true;
      posicoes[0] += divida - ativos + AJUDA_DA_LINHA;
      ativos = divida + AJUDA_DA_LINHA;
    }
    capital.push(ativos - divida);
  }
  return { ativos, divida, capital, usouLinha, quebrou };
}

/** Refaz a rodada inteira a partir da semente e das decisões tomadas até aqui. */
export function simula(partida, eventos) {
  const rodada = sorteiaRodada(partida.semente, eventos);
  const recursos = new Set();
  const curvas = [[CAPITAL]]; // capital mês a mês, uma curva por ano
  const historico = [];
  let ativos = DIVIDA + CAPITAL;
  let divida = DIVIDA;
  let capitalBase = CAPITAL;
  let distribuido = 0;
  let temLinha = false;
  let quebrouEm = 0;

  for (let t = 0; t <= partida.trimestres.length; t++) {
    const novo = t % 4 === 0 && partida.recursos[t / 4];
    if (novo) {
      recursos.add(novo);
      if (novo === 'linha') temLinha = true;
      if (novo === 'socio') {
        capitalBase += 4;
        ativos += 4;
        curvas.at(-1)[0] += 4;
      }
    }
    if (t === partida.trimestres.length || quebrouEm) break;

    const { pesos, parecer } = partida.trimestres[t];
    const sorteio = rodada.trimestres[t];
    const evento = eventos[sorteio.cenarios[sorteio.saiu]];
    const capitalAntes = ativos - divida;
    if (parecer && !recursos.has('research')) ativos -= CUSTO_DO_PARECER;

    const inicio = { ativos, divida, capital: ativos - divida };
    const r = rodaTrimestre({
      pesos, ativos, divida, recursos, temLinha,
      retornos: CLASSES.map(c => evento.retornos[c.id].map(x => x / 100)),
      spread: spreadNoTrimestre(partida, recursos, t) / 100,
    });
    ({ ativos, divida } = r);
    if (r.usouLinha) temLinha = false;
    if (r.quebrou) quebrouEm = t + 1;

    let capital = r.quebrou ? 0 : ativos - divida;
    if (recursos.has('perf') && capital > inicio.capital) {
      ativos += 0.2 * (capital - inicio.capital);
      capital = ativos - divida;
      r.capital[r.capital.length - 1] = capital;
    }
    curvas.at(-1).push(...r.capital);

    const linha = {
      t, evento, pesos, capitalAntes, capitalDepois: capital, usouLinha: r.usouLinha, distribuido: 0,
      carteira: ativos / inicio.ativos - 1,
      passivo: divida / inicio.divida - 1,
    };
    if (!quebrouEm && t % 4 === 3) { // fim de ano: distribui o que passou do capital base
      linha.distribuido = Math.max(0, capital - capitalBase);
      distribuido += linha.distribuido;
      divida = DIVIDA;
      ativos = DIVIDA + Math.min(capitalBase, capital);
      if (t < TRIMESTRES - 1) curvas.push([ativos - divida]);
    }
    historico.push(linha);
  }

  return { rodada, recursos, curvas, historico, distribuido, quebrouEm, capital: quebrouEm ? 0 : ativos - divida };
}

/** Em que ponto da rodada o jogador está. */
export function fase(partida, resultado) {
  if (!partida) return 'inicio';
  const jogados = partida.trimestres.length;
  if (resultado.quebrouEm || jogados === TRIMESTRES) return 'fim';
  return jogados % 4 === 0 && partida.recursos.length === jogados / 4 ? 'recurso' : 'decisao';
}
