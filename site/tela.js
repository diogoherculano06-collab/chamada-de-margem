// Tela do jogo: desenha o estado e traduz cliques em decisões. As regras ficam em motor.js.
import {
  CAPITAL, DIVIDA, TRIMESTRES, CUSTO_DO_PARECER, CLASSES, DIFICULDADES, RECURSOS, CARGOS,
  acumula, simula, fase, spreadNoTrimestre, testaCrises, vitoriasSobreCdi,
} from './motor.js';
import { numero, milhoes, reais, cdiMais, junto, porcento, ganho, ganhoEmReais, cor, titulo, mesDoEvento, periodoCurto } from './formatos.js';
import { desenhaVelas, desenhaHistorico } from './graficos.js';
import { toca } from './som.js';

const EVENTOS = await fetch('eventos.json').then(resposta => resposta.json());
const VITORIAS = { crise: vitoriasSobreCdi(EVENTOS, true), comum: vitoriasSobreCdi(EVENTOS, false) };
const DIA_1 = new Date(2026, 11, 30);
const CHAVE = 'bata-o-cdi:v4';
const SO_CDI = [100, 0, 0, 0, 0, 0];
const PASSO = 5; // cada ordem move 5% da carteira
const MES_NA_TELA = 850; // duração de um mês de pregão, em milissegundos

const $ = seletor => document.querySelector(seletor);
const semMovimento = matchMedia('(prefers-reduced-motion: reduce)');

// ---------- estado: o navegador guarda só a semente e as decisões; o resto é recalculado

const estado = { partida: null, spread: 4, recordes: {}, pesos: [...SO_CDI], parecer: false, nome: '', som: false };
let nota = null; // trimestre que acabou de fechar, enquanto o resultado dele está na tela
let pregao = null; // pregão em andamento: { desde, pula }
let contagem = null; // leva a contagem do saldo direto para o fim

function salva() {
  try { localStorage.setItem(CHAVE, JSON.stringify(estado)); } catch { /* sem armazenamento, joga sem salvar */ }
}

function carrega() {
  try { Object.assign(estado, JSON.parse(localStorage.getItem(CHAVE) || '{}')); } catch { /* começa do zero */ }
}

/** Número do desafio do dia, contado no fuso de quem joga. */
function diaDeHoje() {
  const agora = new Date();
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  return Math.max(1, Math.round((hoje - DIA_1) / 864e5) + 1);
}
const sementeDoDia = dia => Math.imul(dia + 99148, 2654435761) >>> 0;

// ---------- pedaços usados em mais de uma tela

const som = nome => { if (estado.som) toca(nome); };
const alocacao = pesos => pesos.map((peso, i) => peso && `${CLASSES[i].nome} ${peso}%`).filter(Boolean).join(', ');
const nomesDosRecursos = () => estado.partida.recursos.map(id => RECURSOS[id].nome).join(', ');
const nomeDaPartida = ({ dia }) => (dia ? `Desafio do dia nº ${dia}` : 'Partida livre');
const posicaoNaCarreira = lucro => CARGOS.findLastIndex(cargo => lucro >= cargo.minimo);

/** Índices das classes que o jogador pode usar: ouro e petróleo dependem de recurso. */
const classesLiberadas = recursos => CLASSES.flatMap((c, i) => (!c.limite || recursos.has(c.id) ? [i] : []));

/** Chama `quadro` com o progresso de 0 a 1 e, no fim, `aoFim`. Devolve uma função que pula para o fim. */
function anima(duracao, quadro, aoFim = () => {}) {
  let inicio;
  let pedido;
  const termina = () => {
    if (pedido === null) return;
    cancelAnimationFrame(pedido);
    pedido = null;
    quadro(1);
    aoFim();
  };
  const corre = agora => {
    inicio ??= agora;
    const progresso = (agora - inicio) / duracao;
    if (progresso >= 1) return termina();
    quadro(progresso);
    pedido = requestAnimationFrame(corre);
  };
  if (semMovimento.matches) termina();
  else pedido = requestAnimationFrame(corre);
  return termina;
}
const desacelera = x => 1 - (1 - x) ** 3;

function escadaDeCargos(lucro) {
  const atual = posicaoNaCarreira(lucro);
  return CARGOS.map(({ nome, minimo }, i) =>
    `<li class="${i <= atual ? 'alcancado' : ''}"${i === atual ? ' aria-current="true"' : ''}>${minimo} <b>${nome}</b></li>`).join('');
}

function listaDeCenarios({ cenarios, chances, descartado, saiu }, recursos, { mostraSetas, revelado }) {
  const fora = recursos.has('cenario') ? descartado : -1;
  const total = chances.reduce((soma, chance, i) => soma + (i === fora ? 0 : chance), 0);
  const itens = cenarios.map((carta, i) => {
    const evento = EVENTOS[carta];
    const chance = i === fora ? 0 : Math.round((chances[i] / total) * 100);
    const estilo = revelado ? (i === saiu ? 'aconteceu' : 'apagada') : i === fora ? 'apagada riscada' : '';
    const setas = mostraSetas && i !== fora && classesLiberadas(recursos).slice(1).map(c => {
      // ▲ rende pelo menos 3 pontos a mais que o CDI no trimestre, ▼ pelo menos 3 a menos
      const excesso = acumula(evento.retornos[CLASSES[c].id]) - acumula(evento.retornos.cdi);
      const [seta, tom] = excesso >= 0.03 ? ['▲', 'sobe'] : excesso <= -0.03 ? ['▼', 'cai'] : ['=', ''];
      return `<span class="${tom}">${CLASSES[c].nome} ${seta}</span>`;
    });
    return `<li class="${estilo}" style="--chance: ${chance}%">
      <b class="chance">${chance}%</b>
      <div><h3>${titulo(evento)}</h3><p>${junto(evento.texto)}</p>${setas ? `<p class="setas">${setas.join('')}</p>` : ''}</div>
    </li>`;
  });
  return `<ul class="cenarios">${itens.join('')}</ul>`;
}

// ---------- entrada

function mostraEntrada() {
  const recordes = Object.values(estado.recordes);
  $('#dificuldades').innerHTML = DIFICULDADES.map(({ spread, nome }) => {
    const recorde = estado.recordes[spread];
    return `<label class="opcao">
      <input class="so-leitor" type="radio" name="spread" value="${spread}" ${spread === estado.spread ? 'checked' : ''}>
      <b>${cdiMais(spread)}</b><span>${nome}${recorde == null ? '' : `, recorde ${milhoes(recorde)}`}</span>
    </label>`;
  }).join('');
  $('#custo').textContent = cdiMais(estado.spread);
  $('#quantos').textContent = EVENTOS.length;
  $('#qual').textContent = 'Home broker com crises de verdade';
  $('#carreira').innerHTML = escadaDeCargos(recordes.length ? Math.max(...recordes) : 0);
  $('#acesso').elements.nome.value = estado.nome;
  $('#acesso').elements.som.checked = estado.som;
}

// ---------- terminal: topo, fita, conta, gráfico e extrato

function mostraTopo({ historico, distribuido }, atual) {
  const { partida } = estado;
  const jogados = partida.trimestres.length;
  const daVez = atual === 'nota' || atual === 'fim' ? jogados - 1 : jogados;
  $('#qual').textContent = nomeDaPartida(partida);
  $('#trimestre').textContent = atual === 'fim' ? 'Fim da partida' : `Trimestre ${daVez + 1} de ${TRIMESTRES}`;
  $('#trimestres').innerHTML = Array.from({ length: TRIMESTRES }, (_, t) => {
    const q = historico[t];
    const resultado = q && !(atual === 'nota' && t === daVez) ? (q.capitalDepois >= q.capitalAntes ? 'ganhou' : 'perdeu') : '';
    return `<li class="${resultado} ${t % 4 === 3 ? 'de-crise' : ''} ${t === daVez && atual !== 'fim' ? 'da-vez' : ''}"></li>`;
  }).join('');

  $('#mercado').innerHTML = `<span>Mercado</span> ${pregao ? 'aberto' : 'fechado'}`;
  $('#mercado').classList.toggle('aberto', Boolean(pregao));
  mostraBotaoDeSom();
  $('[data-acao="abandona"]').hidden = atual === 'fim';
  document.body.classList.toggle('crise', atual !== 'fim' && atual !== 'recurso' && daVez % 4 === 3);

  const lucro = atual === 'nota' ? distribuido - historico.at(-1).distribuido : distribuido;
  const proximo = CARGOS[posicaoNaCarreira(lucro) + 1];
  $('#titular').textContent = estado.nome ? `Conta de ${estado.nome}` : 'Sua conta';
  $('#cargo').textContent = proximo ? `faltam ${milhoes(proximo.minimo - lucro)} para ${proximo.nome}` : 'você chegou ao topo';
}

const mostraBotaoDeSom = () => { $('[data-acao="som"]').textContent = estado.som ? 'Desligar som' : 'Ligar som'; };

/** Os maiores movimentos do baralho. Evento que está na mesa aparece "em leilão", para não entregar o resultado. */
function montaFita() {
  const nomes = { bolsa: 'IBOV', dolar: 'DÓLAR', ouro: 'OURO', petroleo: 'BRENT' };
  const itens = EVENTOS.flatMap((evento, i) => Object.entries(nomes).map(([id, nome]) => {
    const retorno = acumula(evento.retornos[id]);
    if (Math.abs(retorno) < 0.28) return '';
    return `<li data-evento="${i}"><b>${id === 'bolsa' && evento.nota ? 'S&amp;P 500' : nome}</b> ${periodoCurto(evento)}
      <span class="${cor(retorno)}">${retorno > 0 ? '▲' : '▼'} ${numero(Math.abs(retorno * 100))}%</span><i>em leilão</i></li>`;
  }));
  $('#fita').innerHTML = itens.join('');
  const copia = $('#fita').cloneNode(true);
  copia.removeAttribute('id');
  copia.setAttribute('aria-hidden', 'true');
  $('.trilho').append(copia);
  $('.trilho').classList.add('anda');
}

function mostraFita(naMesa = []) {
  for (const item of document.querySelectorAll('.trilho li')) {
    item.classList.toggle('leilao', naMesa.includes(+item.dataset.evento));
  }
}

function mostraConta({ capital, divida, distribuido, variacao, prazo, spread }) {
  const parte = (100 * capital) / (capital + divida);
  $('#capital').textContent = reais(capital);
  $('#variacao').textContent = Math.abs(variacao) < 5e-7 ? '' : `${ganhoEmReais(variacao)} ${prazo}`;
  $('#variacao').className = cor(variacao);
  $('#balanca').style.setProperty('--meu', `${parte}%`);
  $('#balanca').classList.toggle('perigo', parte < 4);
  $('#fatos').innerHTML = [
    ['Dívida', milhoes(divida), `a ${cdiMais(spread)}`],
    ['Só o spread custa', milhoes(divida * ((1 + spread / 100) ** 0.25 - 1)), 'por trimestre'],
    ['Lucro no bolso', milhoes(distribuido), CARGOS[posicaoNaCarreira(distribuido)].nome],
  ].map(([nome, valor, detalhe]) => `<div><dt>${nome}</dt><dd>${valor}</dd><dd>${detalhe}</dd></div>`).join('');
}

/** O que a conta mostra em cada fase. O relatório sai do capital na hora da compra. */
function contaAgora(resultado, atual) {
  const { partida } = estado;
  const t = partida.trimestres.length;
  if (atual === 'nota') {
    return {
      capital: nota.capitalDepois, divida: nota.meses.at(-1).divida, distribuido: resultado.distribuido - nota.distribuido,
      variacao: nota.capitalDepois - nota.capitalAntes, prazo: 'no trimestre', spread: spreadNoTrimestre(partida, resultado.recursos, nota.t),
    };
  }
  const capital = resultado.capital - (atual === 'decisao' ? custoDoRelatorio(resultado) : 0);
  return {
    capital, divida: resultado.divida, distribuido: resultado.distribuido,
    variacao: atual === 'fim' ? 0 : capital - resultado.curvas.at(-1)[0], prazo: 'no ano',
    spread: spreadNoTrimestre(partida, resultado.recursos, Math.min(t, TRIMESTRES - 1)),
  };
}

function mostraGrafico(resultado, capital, ate) {
  desenhaVelas($('#grafico'), { ...resultado, capital, ate, aberto: Boolean(nota) });
}

function mostraExtrato({ historico }, atual) {
  const linhas = historico.slice(0, nota ? -1 : undefined).map(q => `<tr>
    <td><b>${titulo(q.evento)}</b><span class="so-no-fim">Trimestre ${q.t + 1}${q.t % 4 === 3 ? ', crise' : ''}. ${junto(q.evento.texto)}</span></td>
    <td class="so-no-fim">${alocacao(q.pesos)}</td>
    <td data-rotulo="Carteira" class="${cor(q.carteira)}">${porcento(q.carteira)}</td>
    <td data-rotulo="Dívida">${porcento(q.passivo)}</td>
    <td data-rotulo="Capital">${milhoes(q.capitalDepois)}</td>
  </tr>`);
  if (atual !== 'fim') linhas.reverse(); // durante a partida, o mais novo em cima
  $('#linhas').innerHTML = linhas.join('') || '<tr class="vazio"><td colspan="5">Os trimestres fechados aparecem aqui.</td></tr>';
  $('#reforcos').textContent = nomesDosRecursos();
}

// ---------- telas de ação, uma por fase

function telaRecurso(resultado) {
  const { partida } = estado;
  const ano = partida.recursos.length;
  const ultimo = resultado.historico.at(-1);
  const ofertas = resultado.rodada.ofertas[ano].filter(id => !resultado.recursos.has(id)).slice(0, 3);
  const spread = spreadNoTrimestre(partida, resultado.recursos, partida.trimestres.length);

  let manchete = `R$\u00a0${DIVIDA} milhões entraram na conta`;
  let texto = `O dinheiro custa ${cdiMais(spread)} ao ano. Antes de operar, escolha o primeiro reforço da mesa.`;
  if (ultimo) {
    const { distribuido } = ultimo;
    const cargo = posicaoNaCarreira(resultado.distribuido);
    const promovido = cargo > posicaoNaCarreira(resultado.distribuido - distribuido);
    manchete = distribuido > 0.05 ? `${milhoes(distribuido)} no bolso` : `Ano ${ano} sem lucro`;
    texto = `${promovido ? `Você foi promovido a ${CARGOS[cargo].nome}. ` : ''}${distribuido > 0.05 ? 'O capital volta a' : 'Você segue com'}
      ${milhoes(resultado.capital)} e o dinheiro agora custa ${cdiMais(spread)}. Escolha mais um reforço.`;
  }
  const cartoes = ofertas.map(id => `<li><button class="reforco" data-acao="recurso" data-recurso="${id}">
    <b>${RECURSOS[id].nome}</b><span>${junto(RECURSOS[id].efeito)}</span><i>Contratar</i></button></li>`);
  return `<section class="painel inteiro">
    <h2>${ultimo ? `Ano ${ano} fechado` : 'Reforço para a mesa'} <em>o reforço vale até o fim</em></h2>
    <div class="abertura"><h3>${manchete}</h3><p>${texto}</p></div>
    <ul class="reforcos">${cartoes.join('')}</ul>
    <div class="carreira"><p>Sua carreira, pelo lucro no bolso em R$ milhões</p><ol class="escada">${escadaDeCargos(resultado.distribuido)}</ol></div>
  </section>`;
}

function telaDecisao(resultado) {
  const t = estado.partida.trimestres.length;
  const sorteio = resultado.rodada.trimestres[t];
  const { recursos } = resultado;
  const mostraSetas = estado.parecer || recursos.has('research');
  const relatorio = mostraSetas
    ? '<p>▲ ganha do CDI, ▼ perde do CDI, = empata.</p>'
    : `<button class="botao pequeno" data-acao="parecer" ${resultado.capital > CUSTO_DO_PARECER + 0.3 ? '' : 'disabled'}>
        Comprar relatório por ${milhoes(CUSTO_DO_PARECER)}</button>
      <p>Mostra o que ganha do CDI em cada cenário.</p>`;

  const liberadas = classesLiberadas(recursos);
  const linhas = CLASSES.map(({ id, nome, codigo, limite = 100 }, i) => {
    const rotulo = `<b>${nome}${codigo ? ` <code>${codigo}</code>` : ''}</b>`;
    if (!liberadas.includes(i)) return `<li class="classe fechada"><p>${rotulo} <small>precisa do reforço ${RECURSOS[id].nome}</small></p></li>`;
    const { vitorias, total } = VITORIAS[sorteio.crise ? 'crise' : 'comum'][i];
    const detalhe = i ? `venceu o CDI em <span>${vitorias} de ${total} ${sorteio.crise ? 'crises' : 'vezes'}</span>` : 'caixa, o que sobra';
    const controles = i
      ? `<button class="vende" data-passo="-${PASSO}" aria-label="Vender ${nome}">−</button>
         <input type="range" id="peso-${id}" min="0" max="${limite}" step="${PASSO}" aria-label="${nome}, em % da carteira">
         <button class="compra" data-passo="${PASSO}" aria-label="Comprar ${nome}">+</button>`
      : '<span class="barrinha"></span>';
    return `<li class="classe" data-classe="${i}">
      <p>${rotulo} <small>${detalhe}</small></p>${controles}<output><b></b> <small></small></output></li>`;
  });

  return `<section class="painel">
      <h2><b>1</b> Veja os cenários <em>${sorteio.crise ? 'crise à vista' : 'só um vai acontecer'}</em></h2>
      ${listaDeCenarios(sorteio, recursos, { mostraSetas })}
      <div class="relatorio">${relatorio}</div>
    </section>
    <section class="painel">
      <div class="faixa"><h2><b>2</b> Monte a carteira</h2><em id="para-aplicar"></em><button data-acao="vende-tudo">Vender tudo</button></div>
      <ul id="classes">${linhas.join('')}</ul>
      <div class="estresse"><p id="veredito"></p><ol id="leds" aria-hidden="true"></ol></div>
      <div class="gatilho"><button class="botao principal" data-acao="fecha"><b>3</b> Abrir o pregão</button></div>
    </section>`;
}

/** Pregão e resultado do trimestre: a mesma tela, que se mexe durante os três meses e depois fica parada. */
function telaNota({ rodada, recursos }) {
  const { t, evento, inicio, relatorio, bonus, ajuda, pesos, quebrou, divida, ativos } = nota;
  const spread = spreadNoTrimestre(estado.partida, recursos, t);
  const linha = (nome, aplicado, atributos) =>
    `<tr ${atributos}><th scope="row">${nome}</th><td>${aplicado}</td><td></td><td></td></tr>`;
  const extras = [
    ['Relatório do research', -relatorio],
    ['Linha de liquidez', ajuda],
    ['Taxa de performance', bonus],
    ['Prejuízo que fica com o banco', quebrou ? divida - ativos : 0], // você só perde o que tinha
  ].filter(([, valor]) => valor)
    .map(([nome, valor]) => `<tr class="so-depois"><th scope="row" colspan="3">${nome}</th><td class="${cor(valor)}">${ganho(valor)}</td></tr>`);

  return `<section class="painel">
      <h2>Aconteceu <em id="mes"></em></h2>
      ${listaDeCenarios(rodada.trimestres[t], recursos, { revelado: true })}
      <div class="placar">
        <p class="rotulo" id="rotulo-do-placar"></p>
        <p class="quantia" id="resultado"></p>
        <p id="comparacao"></p>
        ${evento.nota ? `<p class="so-depois"><small>${evento.nota}</small></p>` : ''}
      </div>
    </section>
    <section class="painel">
      <h2>Suas posições <em>em R$ milhões</em></h2>
      <table class="posicoes">
        <thead><tr><th scope="col">Posição</th><th scope="col">Aplicado</th><th scope="col">Rendeu</th><th scope="col">Ganho</th></tr></thead>
        <tbody>
          ${classesLiberadas(recursos).map(i => linha(CLASSES[i].nome, pesos[i] ? numero(inicio.posicoes[i]) : '–', `data-classe="${i}"`)).join('')}
          ${linha(`Dívida a ${cdiMais(spread)}`, numero(inicio.divida), 'data-divida')}
          ${extras.join('')}
          <tr class="total"><th scope="row" colspan="3">Resultado</th><td></td></tr>
        </tbody>
      </table>
      <div class="gatilho"></div>
    </section>`;
}

function telaFim(resultado) {
  const { spread } = estado.partida;
  const { historico, distribuido, quebrouEm } = resultado;
  const ultimo = historico.at(-1);
  const pior = historico.reduce((a, b) => (b.capitalDepois - b.capitalAntes < a.capitalDepois - a.capitalAntes ? b : a));
  const aoAno = campo => historico.reduce((fator, q) => fator * (1 + q[campo]), 1) ** (4 / historico.length) - 1;

  if (!(estado.recordes[spread] >= distribuido)) {
    estado.recordes[spread] = distribuido;
    salva();
  }
  const crises = historico.filter(q => q.t % 4 === 3).length;
  const [manchete, texto] = quebrouEm
    ? [`A mesa quebrou no trimestre ${quebrouEm}`,
      `${titulo(ultimo.evento)}: ${junto(ultimo.evento.texto)} Com ${alocacao(ultimo.pesos)}, a carteira rendeu ${porcento(ultimo.carteira)}
       enquanto a dívida custou ${porcento(ultimo.passivo)}. ${distribuido > 0.05 ? 'O que já estava no bolso é seu.' : ''}`]
    : [`Você entrou a ${cdiMais(spread)} e sobreviveu`, `Foram três anos, ${crises} crises e ${milhoes(distribuido)} de lucro no bolso.`];
  const metricas = [
    ['Lucro no bolso', milhoes(distribuido)],
    [`Recorde a ${cdiMais(spread)}`, milhoes(estado.recordes[spread])],
    ['Carteira ao ano', porcento(aoAno('carteira'))],
    ['Dívida ao ano', porcento(aoAno('passivo'))],
    ['Trimestres vividos', `${historico.length} de ${TRIMESTRES}`],
    ['Pior trimestre', titulo(pior.evento)],
  ];
  return `<section class="painel inteiro fim ${quebrouEm ? 'quebrou' : ''}">
    <h2>Resultado final <em>${nomeDaPartida(estado.partida)}</em></h2>
    <div class="abertura">
      <p class="rotulo">Você saiu como</p>
      <p class="titulo-do-cargo">${CARGOS[posicaoNaCarreira(distribuido)].nome}</p>
      <h3 id="fim" tabindex="-1">${manchete}</h3>
      <p>${texto}</p>
    </div>
    <div class="carreira"><ol class="escada">${escadaDeCargos(distribuido)}</ol></div>
    <dl class="metricas">${metricas.map(([nome, valor]) => `<div><dt>${nome}</dt><dd>${valor}</dd></div>`).join('')}</dl>
    <div class="gatilho">
      <button class="botao principal" data-acao="nova">Jogar de novo</button>
      <button class="botao" data-acao="copia">Copiar resultado</button>
    </div>
  </section>`;
}

/** Redesenha tudo a partir do estado. */
function mostra() {
  const { partida } = estado;
  contagem?.();
  document.body.classList.toggle('dentro', Boolean(partida));
  $('#entrada').hidden = Boolean(partida);
  $('#mesa').hidden = !partida;
  if (!partida) {
    document.body.classList.remove('crise');
    mostraEntrada();
    mostraFita();
    desenhaHistorico($('#historico'), EVENTOS);
    return;
  }

  const resultado = simula(partida, EVENTOS);
  const atual = nota ? 'nota' : fase(partida, resultado);
  $('#mesa').dataset.fase = atual;
  if (atual === 'decisao') { // peso em classe que não está liberada volta para o CDI
    const liberadas = classesLiberadas(resultado.recursos);
    estado.pesos = estado.pesos.map((peso, i) => (liberadas.includes(i) ? peso : 0));
    completaComCdi();
  }
  const telas = { recurso: telaRecurso, decisao: telaDecisao, nota: telaNota, fim: telaFim };
  $('#painel').innerHTML = telas[atual](resultado);

  const conta = contaAgora(resultado, atual);
  mostraTopo(resultado, atual);
  mostraFita(atual === 'decisao' || atual === 'nota' ? resultado.rodada.trimestres[nota?.t ?? partida.trimestres.length].cenarios : []);
  mostraConta(conta);
  mostraExtrato(resultado, atual);
  mostraGrafico(resultado, conta.capital);
  if (atual === 'decisao') mostraPesos(resultado);
  if (atual === 'nota') mostraMes(resultado, nota.meses.length);
}

// ---------- carteira

const custoDoRelatorio = ({ recursos }) => (estado.parecer && !recursos.has('research') ? CUSTO_DO_PARECER : 0);

function completaComCdi() {
  estado.pesos[0] = 100 - estado.pesos.slice(1).reduce((a, b) => a + b, 0);
}

function mostraPesos(resultado) {
  const ativos = resultado.ativos - custoDoRelatorio(resultado);
  for (const linha of document.querySelectorAll('.classe[data-classe]')) {
    const i = +linha.dataset.classe;
    const peso = estado.pesos[i];
    const limite = CLASSES[i].limite ?? 100;
    linha.style.setProperty('--cheio', `${(peso / limite) * 100}%`);
    linha.classList.toggle('vazia', !peso);
    const [valor, parte] = linha.querySelector('output').children;
    valor.textContent = milhoes((ativos * peso) / 100);
    parte.textContent = `${peso}%`;
    if (!i) continue;
    const controle = linha.querySelector('input');
    controle.value = peso;
    controle.setAttribute('aria-valuetext', `${peso}%, ${milhoes((ativos * peso) / 100)}`);
    linha.querySelector('.vende').disabled = !peso;
    linha.querySelector('.compra').disabled = !estado.pesos[0] || peso >= limite;
  }
  $('[data-acao="vende-tudo"]').disabled = estado.pesos[0] === 100;
  $('#para-aplicar').textContent = milhoes(ativos);

  const testes = testaCrises(estado.partida, resultado, estado, EVENTOS);
  const quebras = testes.filter(teste => teste.quebra).length;
  $('#leds').innerHTML = testes.map(({ evento, quebra }) => `<li class="${quebra ? 'quebra' : ''}" title="${titulo(evento)}"></li>`).join('');
  $('#veredito').innerHTML = quebras
    ? `<b>Teste de estresse:</b> com esta carteira, você quebraria em <strong>${quebras} das ${testes.length} crises</strong> do jogo.`
    : `<b>Teste de estresse:</b> esta carteira aguenta as ${testes.length} crises do jogo.`;
}

/** Leva a classe `i` para o peso pedido, até o limite dela e o que há no CDI. */
function aplica(i, pedido) {
  const teto = Math.min(CLASSES[i].limite ?? 100, estado.pesos[i] + estado.pesos[0]);
  const peso = Math.max(0, Math.min(teto, pedido));
  if (peso === estado.pesos[i]) return;
  estado.pesos[i] = peso;
  completaComCdi();
  som('ordem');
  salva();
  mostraPesos(simula(estado.partida, EVENTOS));
}

// ---------- pregão

/** Posições, dívida e capital em um ponto do trimestre: `mes` vai de 0 a 3, com frações. */
function mostraMes(resultado, mes) {
  const { evento, inicio, meses, capitalAntes, capitalDepois } = nota;
  const fim = mes >= meses.length;
  const k = Math.min(Math.floor(mes), meses.length - 1);
  const parte = mes - k;
  const [de, para] = [k ? meses[k - 1] : { ...inicio, ajuda: 0 }, meses[k]];
  const entre = (a, b) => a + (b - a) * parte;
  const capital = fim ? capitalDepois : entre(de.capital, para.capital);
  const divida = entre(de.divida, para.divida);

  for (const linha of document.querySelectorAll('.posicoes [data-classe], .posicoes [data-divida]')) {
    const i = linha.dataset.classe;
    let rendeu = divida / inicio.divida - 1;
    let valor = inicio.divida - divida;
    if (i) {
      const aplicado = inicio.posicoes[i];
      const retornos = evento.retornos[CLASSES[i].id];
      rendeu = (1 + acumula(retornos.slice(0, k))) * (1 + retornos[k] / 100) ** parte - 1;
      valor = entre(de.posicoes[i], para.posicoes[i]) - aplicado - (i === '0' ? entre(de.ajuda, para.ajuda) : 0);
      if (aplicado) rendeu = valor / aplicado; // com put ou stop, a posição rende diferente da classe
    }
    const [celula, celulaDoGanho] = [linha.cells[2], linha.cells[3]];
    celula.textContent = porcento(rendeu);
    celula.className = i ? cor(rendeu) : '';
    celulaDoGanho.textContent = i && !inicio.posicoes[i] ? '–' : ganho(valor);
    celulaDoGanho.className = i && !inicio.posicoes[i] ? '' : cor(valor);
  }

  const variacao = capital - capitalAntes;
  $('.total td').textContent = ganho(variacao);
  $('.total td').className = cor(variacao);
  $('#mes').textContent = fim ? evento.periodo : mesDoEvento(evento, k);
  $('#rotulo-do-placar').textContent = fim ? 'Resultado do trimestre' : `${k + 1}º mês de pregão`;
  $('#resultado').textContent = capital ? ganhoEmReais(variacao) : 'A mesa quebrou';
  $('#resultado').className = `quantia ${cor(variacao)} ${capital ? '' : 'quebra'}`;
  $('#comparacao').textContent = fim ? `A carteira rendeu ${porcento(nota.carteira)} e a dívida custou ${porcento(nota.passivo)}.` : '\u00a0';
  mostraConta({ ...contaAgora(resultado, 'nota'), capital, divida, variacao });
  mostraGrafico(resultado, capital, 3 * nota.t + mes);

  $('#mesa').classList.toggle('correndo', !fim);
  const depois = resultado.quebrouEm || nota.t === TRIMESTRES - 1 ? 'Ver o resultado final'
    : nota.t % 4 === 3 ? `Fechar o ano ${Math.ceil(nota.t / 4)}` : 'Próximo trimestre';
  const acao = fim ? `<button class="botao principal" data-acao="segue">${depois}</button>` : '<button class="botao" data-acao="pula">Pular</button>';
  if ($('.gatilho').innerHTML !== acao) $('.gatilho').innerHTML = acao;
}

function abrePregao() {
  const { partida } = estado;
  partida.trimestres.push({ pesos: [...estado.pesos], parecer: estado.parecer });
  estado.parecer = false;
  salva();
  const resultado = simula(partida, EVENTOS);
  nota = resultado.historico.at(-1);
  som('sino');

  pregao = { desde: performance.now() };
  mostra();
  mostraMes(resultado, 0);
  sobe();
  let mesTocado = 0;
  pregao.pula = anima(nota.meses.length * MES_NA_TELA, progresso => {
    const mes = progresso * nota.meses.length;
    mostraMes(resultado, mes);
    const tique = Math.floor(mes * 3);
    if (tique > mesTocado && progresso < 1) {
      mesTocado = tique;
      const { capital } = nota.meses[Math.floor(mes)];
      som(capital >= (nota.meses[Math.floor(mes) - 1] ?? nota.inicio).capital ? 'sobe' : 'cai');
    }
  }, fechaPregao);
}

function fechaPregao() {
  pregao = null;
  const { evento, capitalAntes, capitalDepois } = nota;
  const variacao = capitalDepois - capitalAntes;
  mostraTopo(simula(estado.partida, EVENTOS), 'nota');
  som(!capitalDepois ? 'quebra' : variacao >= 0 ? 'ganho' : 'perda');
  $('#mesa').classList.add(variacao >= 0 ? 'ganhou' : 'perdeu');
  setTimeout(() => $('#mesa').classList.remove('ganhou', 'perdeu'), 900);
  $('#aviso').textContent = `${titulo(evento)}. ${capitalDepois
    ? `${ganhoEmReais(variacao)} no trimestre, capital de ${milhoes(capitalDepois)}.` : 'A mesa quebrou.'}`;
  $('[data-acao="segue"]').focus({ preventScroll: true });
}

/** Sai do resultado. No fim do ano, o lucro escorre do capital para o bolso na frente do jogador. */
function segue() {
  const antes = contaAgora(simula(estado.partida, EVENTOS), 'nota');
  nota = null;
  mostra();
  sobe();
  ($('#fim') ?? $('#painel')).focus({ preventScroll: true });
  const resultado = simula(estado.partida, EVENTOS);
  const depois = contaAgora(resultado, fase(estado.partida, resultado));
  if (depois.distribuido - antes.distribuido > 0.05) {
    contagem = anima(900, progresso => {
      const p = desacelera(progresso);
      const entre = campo => antes[campo] + (depois[campo] - antes[campo]) * p;
      mostraConta({ ...depois, capital: entre('capital'), distribuido: entre('distribuido') });
    });
  }
}

/** Em tela estreita, a página rola: cada fase começa com a conta no alto. */
function sobe() {
  const topo = innerWidth < 900 ? $('#mesa').getBoundingClientRect().top + scrollY : 0;
  scrollTo({ top: topo, behavior: semMovimento.matches ? 'auto' : 'smooth' });
}

// ---------- entrar e sair

/** A janela da entrada cresce até virar o terminal, e o caminho de volta. */
function trocaDeTela(depois = () => {}) {
  salva();
  const muda = () => {
    mostra();
    scrollTo(0, 0);
    depois();
  };
  if (document.startViewTransition && !semMovimento.matches) document.startViewTransition(muda);
  else muda();
}

function comeca(dia) {
  const semente = dia ? sementeDoDia(dia) : Math.floor(Math.random() * 2 ** 32);
  estado.partida = { semente, dia, spread: estado.spread, recursos: [], trimestres: [] };
  estado.pesos = [...SO_CDI];
  estado.parecer = false;
  som('ganho');
  trocaDeTela(() => {
    const conta = contaAgora(simula(estado.partida, EVENTOS), 'recurso');
    contagem = anima(1100, progresso => mostraConta({ ...conta, capital: conta.capital * desacelera(progresso), variacao: 0 }));
  });
}

function textoDoResultado() {
  const { partida } = estado;
  const { historico, distribuido, quebrouEm } = simula(partida, EVENTOS);
  const crises = historico.filter(q => q.t % 4 === 3).map(q => `${q.evento.nome} (${q.evento.ano})`);
  const publico = location.hostname.endsWith('.vercel.app');
  return [
    `Bata o CDI, ${nomeDaPartida(partida).toLowerCase()}`,
    `Saí como ${CARGOS[posicaoNaCarreira(distribuido)].nome}, com ${milhoes(distribuido)} no bolso`,
    quebrouEm
      ? `Entrei a CDI + ${partida.spread}% e quebrei no trimestre ${quebrouEm}: ${titulo(historico.at(-1).evento)}`
      : `Entrei a CDI + ${partida.spread}% e sobrevivi a ${TRIMESTRES} trimestres`,
    crises.length && `Crises: ${crises.join(', ')}`,
    publico && location.origin + location.pathname,
  ].filter(Boolean).join('\n');
}

/** Mostra outro texto no botão por um tempo. */
function troca(botao, texto, duracao) {
  const original = botao.textContent;
  botao.textContent = texto;
  setTimeout(() => { botao.textContent = original; }, duracao);
}

/** O botão de sair pede um segundo toque em até 3 segundos. */
let esperaDaSaida;
function pedeConfirmacao(botao, pede) {
  clearTimeout(esperaDaSaida);
  botao.textContent = pede ? 'Sair mesmo?' : 'Sair';
  botao.toggleAttribute('data-confirma', pede);
  if (pede) esperaDaSaida = setTimeout(pedeConfirmacao, 3000, botao, false);
}

const acoes = {
  'rodada-do-dia': () => comeca(diaDeHoje()),
  'rodada-sorteada': () => comeca(0),
  recurso: botao => {
    estado.partida.recursos.push(botao.dataset.recurso);
    som('ordem');
    salva();
    mostra();
    sobe();
  },
  parecer: () => {
    estado.parecer = true;
    som('ordem');
    salva();
    mostra();
    $('#painel').focus({ preventScroll: true });
  },
  'vende-tudo': () => {
    estado.pesos = [...SO_CDI];
    som('ordem');
    salva();
    mostraPesos(simula(estado.partida, EVENTOS));
  },
  fecha: abrePregao,
  pula: () => { if (performance.now() - pregao.desde > 400) pregao.pula(); }, // um clique duplo em "Abrir" não conta
  segue,
  som: () => {
    estado.som = !estado.som;
    som('ordem');
    salva();
    mostraBotaoDeSom();
  },
  abandona: botao => {
    const confirmou = botao.hasAttribute('data-confirma');
    pedeConfirmacao(botao, !confirmou);
    if (confirmou) acoes.nova();
  },
  nova: () => {
    pregao?.pula();
    nota = null;
    estado.partida = null;
    trocaDeTela();
  },
  copia: async botao => {
    try {
      await navigator.clipboard.writeText(textoDoResultado());
      troca(botao, 'Copiado', 2200);
    } catch {
      troca(botao, 'Não deu para copiar', 2200);
    }
  },
};

document.addEventListener('click', evento => {
  const botao = evento.target.closest('[data-acao]');
  if (!botao) return;
  evento.preventDefault();
  acoes[botao.dataset.acao](botao);
});

// Boleta: um toque move um passo; segurar repete
let espera;
let repetiu = false;
const botaoDeOrdem = evento => evento.target.closest('[data-passo]');
const ordena = botao => {
  const i = +botao.closest('.classe').dataset.classe;
  aplica(i, estado.pesos[i] + Number(botao.dataset.passo));
};
document.addEventListener('pointerdown', evento => {
  const botao = botaoDeOrdem(evento);
  if (!botao || evento.button) return;
  repetiu = false;
  espera = setTimeout(function repete() {
    if (botao.disabled) return;
    repetiu = true;
    ordena(botao);
    espera = setTimeout(repete, 90);
  }, 420);
});
for (const tipo of ['pointerup', 'pointercancel']) document.addEventListener(tipo, () => clearTimeout(espera));
document.addEventListener('contextmenu', evento => { if (botaoDeOrdem(evento)) evento.preventDefault(); }); // segurar no celular
document.addEventListener('click', evento => {
  const botao = botaoDeOrdem(evento);
  if (botao && !repetiu) ordena(botao);
  repetiu = false;
});

$('#painel').addEventListener('input', ({ target }) => aplica(+target.closest('.classe').dataset.classe, +target.value));
$('#acesso').addEventListener('input', ({ target }) => {
  if (target.name === 'spread') {
    estado.spread = +target.value;
    $('#custo').textContent = cdiMais(estado.spread);
  } else if (target.name === 'nome') {
    estado.nome = target.value.trim();
  } else {
    estado.som = target.checked;
    som('ganho');
  }
  salva();
});

// ---------- começo

carrega();
const { partida } = estado;
const deOntem = partida?.dia && partida.dia !== diaDeHoje();
if (deOntem && fase(partida, simula(partida, EVENTOS)) === 'fim') estado.partida = null;
montaFita();
mostra();

new ResizeObserver(() => {
  if (pregao) return; // o próximo quadro já desenha no tamanho novo
  if (!estado.partida) return desenhaHistorico($('#historico'), EVENTOS);
  const resultado = simula(estado.partida, EVENTOS);
  mostraGrafico(resultado, contaAgora(resultado, nota ? 'nota' : fase(estado.partida, resultado)).capital);
}).observe($('main'));
