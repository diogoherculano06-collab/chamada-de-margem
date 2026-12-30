// Tela do jogo: desenha o estado e traduz cliques em decisões. As regras ficam em motor.js.
import {
  CAPITAL, DIVIDA, TRIMESTRES, CUSTO_DO_PARECER, CLASSES, DIFICULDADES, RECURSOS,
  acumula, simula, fase, spreadNoTrimestre,
} from './motor.js';

const EVENTOS = await fetch('eventos.json').then(resposta => resposta.json());
const DIA_1 = new Date(2026, 11, 30);
const CHAVE = 'bata-o-cdi:v4';
const SO_CDI = [100, 0, 0, 0, 0, 0];

const $ = seletor => document.querySelector(seletor);
const semMovimento = matchMedia('(prefers-reduced-motion: reduce)');

// ---------- estado: o navegador guarda só a semente e as decisões; o resto é recalculado

const estado = { partida: null, spread: 4, recordes: {}, pesos: [...SO_CDI], parecer: false };
let animando = false;

function salva() {
  try { localStorage.setItem(CHAVE, JSON.stringify(estado)); } catch { /* sem armazenamento, joga sem salvar */ }
}

function carrega() {
  try { Object.assign(estado, JSON.parse(localStorage.getItem(CHAVE) || '{}')); } catch { /* começa do zero */ }
}

/** Número da rodada do dia, contado no fuso de quem joga. */
function diaDeHoje() {
  const agora = new Date();
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  return Math.max(1, Math.round((hoje - DIA_1) / 864e5) + 1);
}
const sementeDoDia = dia => Math.imul(dia + 99148, 2654435761) >>> 0;

// ---------- textos

const numero = x => x.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const milhoes = x => `R$\u00a0${numero(x)}\u00a0mi`;
const porcento = fracao => {
  const x = fracao * 100;
  const sinal = Math.abs(x) < 0.05 ? '' : x < 0 ? '−' : '+';
  return `${sinal}${numero(Math.abs(x))}%`;
};
const titulo = evento => (evento.nome.includes(evento.ano) ? evento.nome : `${evento.nome}, ${evento.ano}`);
const alocacao = pesos => pesos.map((peso, i) => peso && `${CLASSES[i].nome} ${peso}%`).filter(Boolean).join(', ');
const nomesDosRecursos = () => estado.partida.recursos.map(id => RECURSOS[id].nome).join(', ');

/** Índices das classes que o jogador pode usar: ouro e petróleo dependem de recurso. */
const classesLiberadas = recursos => CLASSES.flatMap((c, i) => (!c.limite || recursos.has(c.id) ? [i] : []));

// ---------- gráficos

function rotulo(x, y, texto, { cor = '--apagado', ancora = 'middle', peso = 400 } = {}) {
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${ancora}" font-size="13" font-weight="${peso}"
    fill="var(${cor})" stroke="var(--fundo)" stroke-width="3" paint-order="stroke">${texto}</text>`;
}

function preparaSvg() {
  const svg = $('#grafico');
  const largura = svg.clientWidth || 340;
  const altura = svg.clientHeight || 200;
  svg.setAttribute('viewBox', `0 0 ${largura} ${altura}`);
  return { svg, largura, altura };
}

/** Abertura: quanto a bolsa ganhou ou perdeu do CDI em cada evento do baralho. */
function desenhaBaralho() {
  const { svg, largura, altura } = preparaSvg();
  const excesso = EVENTOS.map(e => acumula(e.retornos.bolsa) - acumula(e.retornos.cdi));
  const maior = Math.max(...excesso);
  const menor = Math.min(...excesso);
  const passo = largura / EVENTOS.length;
  const y = valor => 20 + ((maior - valor) / (maior - menor)) * (altura - 40);

  const barras = excesso.map((valor, i) => {
    const topo = Math.min(y(0), y(valor));
    const alto = Math.max(1, Math.abs(y(valor) - y(0)));
    return `<rect x="${(i * passo + passo * 0.14).toFixed(1)}" y="${topo.toFixed(1)}" width="${(passo * 0.72).toFixed(1)}"
      height="${alto.toFixed(1)}" fill="var(${EVENTOS[i].crise ? '--tinta' : '--linha'})"/>`;
  });
  const marcos = ['1999-01', '2008-09', '2009-03', '2020-02', '2026-03'];
  if (largura >= 520) marcos.push('1929-10');
  const anos = marcos.map(inicio => {
    const i = EVENTOS.findIndex(e => e.inicio === inicio);
    const x = Math.min(largura - 16, Math.max(16, (i + 0.5) * passo));
    return rotulo(x, y(excesso[i]) + (excesso[i] > 0 ? -6 : 15), EVENTOS[i].ano, { cor: '--tinta', peso: 700 });
  });
  svg.innerHTML = `${barras.join('')}<path d="M0 ${y(0)}H${largura}" stroke="var(--apagado)"/>${anos.join('')}`;
}

/** Curva do capital até o mês `ate`. Devolve o capital nesse ponto, para o placar acompanhar a animação. */
function desenhaCapital(curvas, historico, ate = Infinity) {
  const { svg, largura, altura } = preparaSvg();
  const esquerda = 34;
  const base = altura - 22;
  const teto = Math.max(12, ...curvas.flat()) * 1.12;
  const x = mes => esquerda + (mes / 36) * (largura - esquerda - 10);
  const y = valor => base - (valor / teto) * (base - 8);
  const intervalo = [2, 5, 10, 20, 50].find(p => teto / p <= 4.6) || 100;

  let desenho = [11, 23, 35].map(mes =>
    `<rect x="${x(mes - 2)}" y="0" width="${x(3) - x(0)}" height="${base}" fill="var(--faixa)"/>`).join('');
  for (let valor = intervalo; valor < teto; valor += intervalo) {
    desenho += `<path d="M${esquerda} ${y(valor)}H${largura - 10}" stroke="var(--linha)"/>`;
    desenho += rotulo(esquerda - 6, y(valor) + 4.5, valor, { ancora: 'end' });
  }
  desenho += rotulo(esquerda - 6, base + 4.5, '0', { ancora: 'end' });

  let ponta = { mes: 0, capital: curvas[0][0] };
  curvas.forEach((curva, ano) => {
    const pontos = [];
    curva.forEach((capital, i) => {
      const mes = 12 * ano + i;
      if (mes <= ate) pontos.push({ mes, capital });
      else if (mes - 1 < ate) pontos.push({ mes: ate, capital: curva[i - 1] + (capital - curva[i - 1]) * (ate - mes + 1) });
    });
    if (!pontos.length) return;
    ponta = pontos.at(-1);
    const linha = 'M' + pontos.map(p => `${x(p.mes).toFixed(1)} ${y(p.capital).toFixed(1)}`).join('L');
    desenho += `<path d="${linha}L${x(ponta.mes).toFixed(1)} ${base}L${x(12 * ano).toFixed(1)} ${base}z" fill="var(--tinta)" opacity=".08"/>`;
    desenho += `<path d="${linha}" fill="none" stroke="var(--tinta)" stroke-width="3" stroke-linejoin="round"/>`;
  });

  for (const q of historico.filter(q => q.distribuido > 0.05 && 3 * q.t + 3 <= ate)) {
    const altura = Math.max(14, y(q.capitalDepois) - 8);
    desenho += rotulo(x(3 * q.t + 3) - 5, altura, `+${numero(q.distribuido)}`, { cor: '--tinta', ancora: 'end', peso: 700 });
  }
  desenho += `<path d="M${esquerda} ${base}H${largura - 10}" stroke="var(--tinta)" stroke-width="2"/>`;
  desenho += `<circle cx="${x(ponta.mes)}" cy="${y(ponta.capital)}" r="5" fill="var(--tinta)"/>`;

  const estreito = largura < 520;
  for (let t = 0; t < TRIMESTRES; t++) {
    const jogado = historico[t] && 3 * t + 3 <= ate + 0.01;
    const crise = t % 4 === 3;
    const ano = jogado && historico[t].evento.ano;
    const texto = jogado ? (estreito ? `’${ano.slice(2)}` : ano) : crise ? 'crise' : estreito ? '·' : t + 1;
    desenho += rotulo(x(3 * t + 1.5), altura - 5, texto, { cor: jogado || crise ? '--tinta' : '--apagado', peso: crise ? 700 : 400 });
  }
  svg.innerHTML = desenho;
  return ponta.capital;
}

function desenha(resultado) {
  if (resultado) desenhaCapital(resultado.curvas, resultado.historico);
  else desenhaBaralho();
}

// ---------- pedaços da tela

function mostraPlacar(resultado, capital = resultado?.capital ?? CAPITAL) {
  const { partida } = estado;
  const jogados = partida ? Math.min(partida.trimestres.length, TRIMESTRES - 1) : 0;
  const spread = partida ? spreadNoTrimestre(partida, resultado.recursos, jogados) : estado.spread;
  $('#placar').innerHTML = `
    <div><dt>Capital</dt><dd class="capital">${milhoes(capital)}</dd></div>
    <div><dt>Você paga</dt><dd>CDI + ${spread}%</dd></div>
    <div><dt>Lucro distribuído</dt><dd>${milhoes(resultado?.distribuido ?? 0)}</dd></div>`;
}

function resumoDoTrimestre(q, recursos) {
  const retornos = classesLiberadas(recursos)
    .map(i => `${CLASSES[i].nome} ${porcento(acumula(q.evento.retornos[CLASSES[i].id]))}`).join(', ');
  return `<div class="resultado">
    <b>Trimestre ${q.t + 1}: ${titulo(q.evento)}</b><br>
    ${retornos}.<br>
    Sua carteira rendeu ${porcento(q.carteira)} e o passivo custou ${porcento(q.passivo)}.
    O capital foi de ${milhoes(q.capitalAntes)} para <b>${milhoes(q.capitalDepois)}</b>.
    ${q.usouLinha ? 'A linha de liquidez salvou a mesa.' : ''}
    ${q.evento.nota ? `<br><span class="apagado">${q.evento.nota}</span>` : ''}
  </div>`;
}

/** ▲ rende pelo menos 3 pontos a mais que o CDI no trimestre, ▼ pelo menos 3 a menos. */
function seta(evento, classe) {
  const excesso = acumula(evento.retornos[classe.id]) - acumula(evento.retornos.cdi);
  return excesso >= 0.03 ? '▲' : excesso <= -0.03 ? '▼' : '=';
}

// ---------- telas, uma por fase

function telaInicio() {
  const opcoes = DIFICULDADES.map(({ spread, nome }) => {
    const recorde = estado.recordes[spread];
    return `<label class="opcao">
      <input class="so-leitor" type="radio" name="spread" value="${spread}" ${spread === estado.spread ? 'checked' : ''}>
      <b>CDI + ${spread}%</b><span>${nome}${recorde == null ? '' : `, recorde ${milhoes(recorde)}`}</span>
    </label>`;
  });
  return `<h2>Escolha quanto você paga pelo dinheiro</h2>
    <p>Você entra com R$\u00a0${CAPITAL} milhões de capital e capta R$\u00a0${DIVIDA} milhões a CDI + spread.
    Se a carteira render menos do que o passivo custa, o capital encolhe. Se zerar, a rodada acaba.</p>
    <fieldset class="opcoes"><legend class="so-leitor">Spread</legend>${opcoes.join('')}</fieldset>
    <div class="acoes">
      <button class="botao principal" data-acao="rodada-do-dia">Jogar a rodada do dia</button>
      <button class="botao" data-acao="rodada-sorteada">Rodada sorteada</button>
    </div>
    <ul class="regras">
      <li>São ${TRIMESTRES} trimestres. Em cada um acontece um de três cenários, todos tirados da história real.</li>
      <li>O quarto trimestre de cada ano é sempre uma crise.</li>
      <li>No fim do ano, o lucro é distribuído, o spread sobe 1 ponto e você escolhe um recurso.</li>
    </ul>`;
}

function telaRecurso(resultado) {
  const { partida } = estado;
  const ano = partida.recursos.length;
  const ultimo = resultado.historico.at(-1);
  const ofertas = resultado.rodada.ofertas[ano].filter(id => !resultado.recursos.has(id)).slice(0, 3);
  const spread = spreadNoTrimestre(partida, resultado.recursos, partida.trimestres.length);

  let abertura = '<h2>Escolha um recurso para começar</h2><p>Ele vale até o fim da rodada.</p>';
  if (ultimo) {
    const lucro = ultimo.distribuido > 0.05
      ? `Você distribuiu ${milhoes(ultimo.distribuido)} de lucro e o capital voltou a ${milhoes(resultado.capital)}.`
      : `Não houve lucro para distribuir. Você segue com ${milhoes(resultado.capital)}.`;
    abertura = `${resumoDoTrimestre(ultimo, resultado.recursos)}<h2>Ano ${ano} fechado</h2>
      <p>${lucro} O mercado agora cobra CDI + ${spread}%. Escolha mais um recurso.</p>`;
  }
  const botoes = ofertas.map(id => `<button class="opcao" data-acao="recurso" data-recurso="${id}">
    <b>${RECURSOS[id].nome}</b><span>${RECURSOS[id].efeito}</span></button>`);
  return `${abertura}<div class="opcoes lista">${botoes.join('')}</div>`;
}

function telaDecisao(resultado) {
  const t = estado.partida.trimestres.length;
  const { cenarios, chances, descartado, crise } = resultado.rodada.trimestres[t];
  const { recursos, historico } = resultado;
  const liberadas = classesLiberadas(recursos);
  const mostraSetas = estado.parecer || recursos.has('research');
  const fora = recursos.has('cenario') ? descartado : -1;
  const total = chances.reduce((soma, chance, i) => soma + (i === fora ? 0 : chance), 0);

  const lista = cenarios.map((carta, i) => {
    const evento = EVENTOS[carta];
    const setas = liberadas.slice(1).map(c => `<span>${CLASSES[c].nome} ${seta(evento, CLASSES[c])}</span>`);
    return `<li class="${i === fora ? 'descartado' : ''}">
      <span class="chance">${i === fora ? 0 : Math.round((chances[i] / total) * 100)}%</span>
      <span><b>${titulo(evento)}</b><br>${evento.texto}</span>
      ${mostraSetas && i !== fora ? `<span class="setas">${setas.join('')}</span>` : ''}
    </li>`;
  });
  const parecer = mostraSetas
    ? '<p class="apagado dica">▲ rende mais que o CDI, ▼ rende menos, = empata.</p>'
    : `<div class="parecer">
        <button class="botao pequeno" data-acao="parecer" ${resultado.capital > CUSTO_DO_PARECER + 0.3 ? '' : 'disabled'}>
          Comprar parecer por R$\u00a0${numero(CUSTO_DO_PARECER)} mi</button>
        <span class="apagado">Mostra o que bate o CDI em cada cenário.</span>
      </div>`;
  const controles = liberadas.map(i => {
    const { id, nome, detalhe, limite = 100 } = CLASSES[i];
    const controle = i
      ? `<input type="range" id="peso-${id}" data-classe="${i}" min="0" max="${limite}" step="5" aria-label="Alocação em ${nome}">`
      : '<span class="barra"></span>';
    return `<label class="classe" data-classe="${i}"><span>${nome}<small>${detalhe}</small></span>${controle}<output></output></label>`;
  });

  return `${t % 4 ? resumoDoTrimestre(historico.at(-1), recursos) : ''}
    <h2>Trimestre ${t + 1} de ${TRIMESTRES}${crise ? ': crise à vista' : ''}</h2>
    <p class="apagado">Um destes cenários vai acontecer.</p>
    <ul class="cenarios">${lista.join('')}</ul>
    ${parecer}
    <div id="classes">${controles.join('')}</div>
    <button class="botao principal inteiro" data-acao="fecha">Fechar o trimestre ${t + 1}</button>
    <p class="recursos apagado">Recursos: ${nomesDosRecursos()}.</p>
    <button class="link" data-acao="abandona">Abandonar a rodada</button>`;
}

function telaFim(resultado) {
  const { spread } = estado.partida;
  const { historico, distribuido, quebrouEm } = resultado;
  const ultimo = historico.at(-1);
  const pior = historico.reduce((a, b) =>
    (b.capitalDepois - b.capitalAntes < a.capitalDepois - a.capitalAntes ? b : a));
  const aoAno = campo => historico.reduce((fator, q) => fator * (1 + q[campo]), 1) ** (4 / historico.length) - 1;

  if (!(estado.recordes[spread] >= distribuido)) {
    estado.recordes[spread] = distribuido;
    salva();
  }
  const crises = historico.filter(q => q.t % 4 === 3).length;
  const [manchete, texto] = quebrouEm
    ? [`A mesa quebrou no trimestre ${quebrouEm}`,
      `${titulo(ultimo.evento)}: ${ultimo.evento.texto} Com ${alocacao(ultimo.pesos)}, a carteira rendeu
       ${porcento(ultimo.carteira)} enquanto o passivo custou ${porcento(ultimo.passivo)}.
       ${distribuido > 0.05 ? `Antes disso, você distribuiu ${milhoes(distribuido)}.` : ''}`]
    : [`Você pagou CDI + ${spread}% e sobreviveu`,
      `Foram três anos, ${crises} crises e ${milhoes(distribuido)} de lucro distribuído.`];
  const metricas = [
    ['Lucro distribuído', milhoes(distribuido)],
    [`Recorde a CDI + ${spread}%`, milhoes(estado.recordes[spread])],
    ['Carteira ao ano', porcento(aoAno('carteira'))],
    ['Passivo ao ano', porcento(aoAno('passivo'))],
    ['Trimestres vividos', `${historico.length} de ${TRIMESTRES}`],
    ['Pior trimestre', titulo(pior.evento)],
  ];
  return `<h2 id="fim" tabindex="-1">${manchete}</h2>
    <p>${texto}</p>
    <div class="acoes">
      <button class="botao principal" data-acao="copia">Copiar resultado</button>
      <button class="botao" data-acao="nova">Nova rodada</button>
    </div>
    <dl class="metricas">${metricas.map(([nome, valor]) => `<div><dt>${nome}</dt><dd>${valor}</dd></div>`).join('')}</dl>
    <p class="recursos apagado">Recursos: ${nomesDosRecursos()}.</p>`;
}

function linhasDoDiario(historico) {
  return historico.map(q => `<tr>
    <td class="larga">${q.t + 1}${q.t % 4 === 3 ? ', crise' : ''}</td>
    <td class="larga"><b>${titulo(q.evento)}</b><br>${q.evento.texto}</td>
    <td class="larga">${alocacao(q.pesos)}</td>
    <td class="direita" data-rotulo="Carteira">${porcento(q.carteira)}</td>
    <td class="direita" data-rotulo="Passivo">${porcento(q.passivo)}</td>
    <td class="direita" data-rotulo="Capital">${milhoes(q.capitalDepois)}</td>
  </tr>`).join('');
}

/** Redesenha tudo a partir do estado. */
function mostra() {
  const { partida } = estado;
  const resultado = partida && simula(partida, EVENTOS);
  const atual = fase(partida, resultado);
  const telas = { inicio: telaInicio, recurso: telaRecurso, decisao: telaDecisao, fim: telaFim };

  if (atual === 'decisao') { // peso em classe que não está liberada volta para o CDI
    const liberadas = classesLiberadas(resultado.recursos);
    estado.pesos = estado.pesos.map((peso, i) => (liberadas.includes(i) ? peso : 0));
    completaComCdi();
  }
  $('#painel').innerHTML = telas[atual](resultado);
  $('#mesa').classList.toggle('jogando', atual === 'decisao' || atual === 'recurso');
  $('#qual').textContent = !partida ? '' : partida.dia ? `Rodada do dia nº ${partida.dia}` : 'Rodada sorteada';
  $('#legenda').textContent = partida
    ? 'Capital em R$ milhões. No zero, a rodada acaba. Faixas cinza: trimestres de crise.'
    : `Bolsa acima ou abaixo do CDI em cada um dos ${EVENTOS.length} eventos do baralho. Em destaque, as crises.`;
  $('#diario').hidden = atual !== 'fim';
  if (atual === 'fim') $('#linhas').innerHTML = linhasDoDiario(resultado.historico);
  if (atual === 'decisao') mostraPesos();
  mostraPlacar(resultado);
  desenha(resultado);
}

// ---------- decisões

function completaComCdi() {
  estado.pesos[0] = 100 - estado.pesos.slice(1).reduce((a, b) => a + b, 0);
}

function mostraPesos() {
  for (const linha of document.querySelectorAll('.classe')) {
    const i = +linha.dataset.classe;
    const peso = estado.pesos[i];
    const controle = linha.querySelector('input, .barra');
    if (i) controle.value = peso;
    controle.style.setProperty('--cheio', `${(peso / (CLASSES[i].limite ?? 100)) * 100}%`);
    linha.querySelector('output').textContent = `${peso}%`;
  }
}

/** No celular, volta para o gráfico, que fica acima das decisões. */
function sobe() {
  if (innerWidth <= 940) $('#mesa').scrollIntoView({ block: 'start', behavior: semMovimento.matches ? 'auto' : 'smooth' });
}

function comeca(dia) {
  const semente = dia ? sementeDoDia(dia) : Math.floor(Math.random() * 2 ** 32);
  estado.partida = { semente, dia, spread: estado.spread, recursos: [], trimestres: [] };
  estado.pesos = [...SO_CDI];
  estado.parecer = false;
  atualiza();
}

function atualiza() {
  salva();
  mostra();
  sobe();
}

function fechaTrimestre() {
  const { partida } = estado;
  const antes = simula(partida, EVENTOS);
  partida.trimestres.push({ pesos: [...estado.pesos], parecer: estado.parecer });
  estado.parecer = false;
  if (semMovimento.matches) return atualiza();

  salva();
  const depois = simula(partida, EVENTOS);
  const { evento } = depois.historico.at(-1);
  $('#painel').innerHTML = `<h2>Deu ${titulo(evento)}</h2><p>${evento.texto}</p><p class="apagado periodo">${evento.periodo}</p>`;
  sobe();
  anima(antes, depois);
}

/** Corre os três meses no gráfico antes de mostrar a conta do trimestre. */
function anima(antes, depois) {
  const { t } = depois.historico.at(-1);
  const ano = Math.floor(t / 4);
  const curvas = depois.curvas.slice(0, ano + 1); // esconde o capital do ano seguinte até o fim
  const historico = depois.historico.slice(0, -1);
  const de = 3 * t;
  const ate = 12 * ano + curvas[ano].length - 1;
  let inicio;
  animando = true;
  const quadro = agora => {
    inicio ??= agora;
    const mes = Math.min(ate, de + (agora - inicio) / 420);
    mostraPlacar(antes, desenhaCapital(curvas, historico, mes));
    if (mes < ate) return requestAnimationFrame(quadro);
    setTimeout(() => {
      animando = false;
      mostra();
      $('#fim')?.focus({ preventScroll: true });
    }, 450);
  };
  requestAnimationFrame(quadro);
}

function textoDoResultado() {
  const { partida } = estado;
  const { historico, distribuido, quebrouEm } = simula(partida, EVENTOS);
  const crises = historico.filter(q => q.t % 4 === 3).map(q => `${q.evento.nome} (${q.evento.ano})`);
  const publico = /\.(github\.io|vercel\.app)$/.test(location.hostname);
  return [
    `Bata o CDI, ${partida.dia ? `rodada do dia nº ${partida.dia}` : 'rodada sorteada'}`,
    quebrouEm
      ? `Quebrei no trimestre ${quebrouEm} pagando CDI + ${partida.spread}%: ${titulo(historico.at(-1).evento)}`
      : `Paguei CDI + ${partida.spread}% por ${TRIMESTRES} trimestres e sobrevivi`,
    `Lucro distribuído: ${milhoes(distribuido)}`,
    crises.length && `Crises: ${crises.join(', ')}`,
    publico && location.origin + location.pathname,
  ].filter(Boolean).join('\n');
}

const acoes = {
  'rodada-do-dia': () => comeca(diaDeHoje()),
  'rodada-sorteada': () => comeca(0),
  recurso: botao => {
    estado.partida.recursos.push(botao.dataset.recurso);
    atualiza();
  },
  parecer: () => {
    estado.parecer = true;
    salva();
    mostra();
    $('[data-acao="fecha"]').focus({ preventScroll: true });
  },
  fecha: fechaTrimestre,
  abandona: botao => { // pede um segundo toque
    if (!botao.dataset.confirma) {
      botao.dataset.confirma = 'sim';
      botao.textContent = 'Abandonar mesmo? Toque de novo para confirmar';
      return;
    }
    acoes.nova();
  },
  nova: () => {
    estado.partida = null;
    atualiza();
  },
  copia: async botao => {
    try {
      await navigator.clipboard.writeText(textoDoResultado());
      botao.textContent = 'Copiado';
    } catch {
      botao.textContent = 'Não deu para copiar';
    }
    setTimeout(() => { botao.textContent = 'Copiar resultado'; }, 2200);
  },
};

$('#painel').addEventListener('click', evento => {
  const botao = evento.target.closest('[data-acao]');
  if (botao && !animando) acoes[botao.dataset.acao](botao);
});

$('#painel').addEventListener('input', evento => {
  const { name, value, dataset } = evento.target;
  if (name === 'spread') {
    estado.spread = +value;
    mostraPlacar(null);
  } else {
    const i = +dataset.classe;
    const outras = estado.pesos.slice(1).reduce((a, b) => a + b, 0) - estado.pesos[i];
    estado.pesos[i] = Math.min(+value, 100 - outras);
    completaComCdi();
    mostraPesos();
  }
});
$('#painel').addEventListener('change', salva);

// ---------- começo

function abre() {
  const { partida } = estado;
  const deOntem = partida?.dia && partida.dia !== diaDeHoje();
  if (deOntem && fase(partida, simula(partida, EVENTOS)) === 'fim') estado.partida = null;
  mostra();
}

carrega();
abre();
new ResizeObserver(() => {
  if (!animando) desenha(estado.partida && simula(estado.partida, EVENTOS));
}).observe($('#grafico'));
