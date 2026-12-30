// Gráficos em SVG: as velas do capital, no terminal, e o histórico da bolsa, na entrada.
import { CAPITAL, TRIMESTRES, acumula } from './motor.js';
import { numero } from './formatos.js';

const EIXO = 50; // largura do eixo de preços, à direita

function texto(x, y, conteudo, { cor = '--apagado', ancora = 'middle', peso = 500 } = {}) {
  return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${ancora}" font-weight="${peso}" fill="var(${cor})">${conteudo}</text>`;
}

function vela(centro, corpo, y, pontos) {
  const [abre, fecha] = [pontos[0], pontos.at(-1)];
  const cor = fecha >= abre ? 'var(--verde)' : 'var(--vermelho)';
  const topo = y(Math.max(abre, fecha));
  return `<path d="M${centro.toFixed(1)} ${y(Math.max(...pontos)).toFixed(1)}V${y(Math.min(...pontos)).toFixed(1)}" stroke="${cor}" stroke-width="1.5"/>
    <rect x="${(centro - corpo / 2).toFixed(1)}" y="${topo.toFixed(1)}" width="${corpo.toFixed(1)}"
      height="${Math.max(2, y(Math.min(abre, fecha)) - topo).toFixed(1)}" fill="${cor}"/>`;
}

/**
 * Velas do capital: uma por trimestre, com a etiqueta do valor atual no eixo.
 * `ate` corta o desenho em um mês da partida (0 a 36), para a última vela se mexer durante o pregão.
 * `aberto` diz que o último trimestre ainda está na tela, antes de o lucro do ano ir para o bolso.
 */
export function desenhaVelas(svg, { curvas, historico, capital, ate = Infinity, aberto = false }) {
  const { clientWidth: largura, clientHeight: altura } = svg;
  if (!largura || !altura) return;
  const direita = largura - EIXO;
  const base = altura - 26;
  const passo = direita / TRIMESTRES;
  const centro = t => (t + 0.5) * passo;

  const velas = historico.map((q, t) => {
    const pontos = curvas[Math.floor(t / 4)].slice(3 * (t % 4), 3 * (t % 4) + 4);
    const meses = ate - 3 * t;
    if (meses >= pontos.length - 1) return pontos;
    const inteiro = Math.floor(meses);
    const agora = pontos[inteiro] + (pontos[inteiro + 1] - pontos[inteiro]) * (meses - inteiro);
    return [...pontos.slice(0, inteiro + 1), agora];
  });
  const teto = Math.max(1.3 * CAPITAL, capital, ...velas.flat()) * 1.12;
  const y = valor => base - (valor / teto) * (base - 8);
  const intervalo = [2, 5, 10, 20, 50].find(p => teto / p <= 5) ?? 100;
  const etiqueta = Math.min(base - 11, Math.max(11, y(capital)));

  let desenho = [3, 7, 11].map(t =>
    `<rect x="${(t * passo).toFixed(1)}" width="${passo.toFixed(1)}" height="${base}" fill="var(--vermelho)" opacity=".09"/>`).join('');
  desenho += [4, 8].map(t => `<path d="M${(t * passo).toFixed(1)} 0V${base}" stroke="var(--linha)"/>`).join('');
  for (let valor = intervalo; valor < teto; valor += intervalo) {
    desenho += `<path d="M0 ${y(valor).toFixed(1)}H${direita}" stroke="var(--linha)"/>`;
    if (Math.abs(y(valor) - etiqueta) > 18) desenho += texto(direita + 9, y(valor) + 4.5, valor, { ancora: 'start' });
  }
  desenho += `<path d="M0 ${base}H${direita}" stroke="var(--vermelho)"/>`;
  if (base - etiqueta > 18) desenho += texto(direita + 9, base + 4.5, '0', { ancora: 'start', cor: '--vermelho' });
  if (!velas.length) desenho += texto(direita / 2, y(CAPITAL) - 14, 'Cada trimestre vira uma vela. No zero, a mesa quebra.');

  velas.forEach((pontos, t) => {
    desenho += vela(centro(t), Math.min(30, passo * 0.62), y, pontos);
    const { distribuido } = historico[t];
    if (distribuido > 0.05 && !(aberto && t === velas.length - 1)) {
      const alto = Math.max(14, y(Math.max(...pontos)) - 8);
      desenho += texto(centro(t) + passo / 2 - 2, alto, `+${numero(distribuido)}`, { cor: '--amarelo', ancora: 'end', peso: 800 });
    }
  });

  for (let t = 0; t < TRIMESTRES; t++) {
    const crise = t % 4 === 3;
    const ano = historico[t]?.evento.ano;
    const rotulo = ano ? (passo < 34 ? `’${ano.slice(2)}` : ano) : crise ? 'crise' : t + 1;
    desenho += texto(centro(t), altura - 7, rotulo, { cor: crise ? '--vermelho' : ano ? '--tinta' : '--apagado', peso: ano ? 700 : 500 });
  }

  desenho += `<path d="M0 ${y(capital).toFixed(1)}H${direita}" stroke="var(--amarelo)" stroke-dasharray="3 4"/>
    <rect x="${direita + 2}" y="${(etiqueta - 11).toFixed(1)}" width="${EIXO - 4}" height="22" rx="3" fill="var(--amarelo)"/>`;
  desenho += texto(direita + EIXO / 2, etiqueta + 5, numero(capital), { cor: '--fundo', peso: 800 });
  svg.innerHTML = desenho;
}

/** Quanto a bolsa ganhou ou perdeu do CDI em cada trimestre do baralho. */
export function desenhaHistorico(svg, eventos) {
  const { clientWidth: largura, clientHeight: altura } = svg;
  if (!largura || !altura) return;
  const excesso = eventos.map(e => acumula(e.retornos.bolsa) - acumula(e.retornos.cdi));
  const [maior, menor] = [Math.max(...excesso), Math.min(...excesso)];
  const passo = largura / eventos.length;
  const y = valor => 18 + ((maior - valor) / (maior - menor)) * (altura - 36);

  let desenho = `<path d="M0 ${y(0).toFixed(1)}H${largura}" stroke="#48606c"/>`;
  excesso.forEach((valor, i) => {
    desenho += `<rect x="${((i + 0.16) * passo).toFixed(1)}" y="${Math.min(y(0), y(valor)).toFixed(1)}" width="${(passo * 0.68).toFixed(1)}"
      height="${Math.max(1, Math.abs(y(valor) - y(0))).toFixed(1)}" fill="var(${valor > 0 ? '--verde' : '--vermelho'})"/>`;
  });
  for (const inicio of ['1929-10', '1999-01', '2008-09', '2009-03', '2020-02', '2026-03']) {
    const i = eventos.findIndex(e => e.inicio === inicio);
    const x = Math.min(largura - 16, Math.max(16, (i + 0.5) * passo));
    desenho += texto(x, y(excesso[i]) + (excesso[i] > 0 ? -5 : 14), eventos[i].ano, { cor: '--tinta', peso: 700 });
  }
  svg.innerHTML = desenho;
}
