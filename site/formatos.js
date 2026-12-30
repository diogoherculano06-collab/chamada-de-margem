// Números no padrão brasileiro. Valores em dinheiro chegam em R$ milhões; retornos, em fração (0,05 = 5%).

const casas = n => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: n, maximumFractionDigits: n });
const [inteiro, uma, duas] = [0, 1, 2].map(casas);

export const numero = x => uma.format(x);
export const cdiMais = spread => `CDI\u00a0+\u00a0${spread}%`;

/** Não deixa o cifrão sozinho no fim da linha. */
export const junto = texto => texto.replaceAll('R$ ', 'R$\u00a0');
export const milhoes = x => `R$\u00a0${uma.format(x)}\u00a0mi`;

/** Saldo por extenso, até o real: 12,384512 vira "12.384.512". */
export const reais = x => inteiro.format(Math.round(x * 1e6));

function comSinal(formato, x) {
  const texto = formato.format(Math.abs(x));
  if (!/[1-9]/.test(texto)) return texto; // zero não leva sinal
  return (x < 0 ? '−' : '+') + texto;
}
export const porcento = fracao => `${comSinal(uma, fracao * 100)}%`;
export const ganho = x => comSinal(duas, x);
export const ganhoEmReais = x => comSinal(inteiro, Math.round(x * 1e6)).replace(/^([+−]?)/, '$1R$\u00a0');

/** Classe de cor para alta e queda. */
export const cor = x => (x > 1e-9 ? 'sobe' : x < -1e-9 ? 'cai' : '');

export const titulo = evento => (evento.nome.includes(evento.ano) ? evento.nome : `${evento.nome}, ${evento.ano}`);

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Nome do mês `n` (0, 1 ou 2) do trimestre: "2008-09" e 1 viram "out/2008". */
export function mesDoEvento(evento, n) {
  const [ano, mes] = evento.inicio.split('-').map(Number);
  const m = mes - 1 + n;
  return `${MESES[m % 12]}/${ano + Math.floor(m / 12)}`;
}

/** Período curto para a fita: "set–nov/08". */
export function periodoCurto(evento) {
  const [de, ate] = [mesDoEvento(evento, 0), mesDoEvento(evento, 2)];
  return `${de.slice(0, 3)}–${ate.slice(0, 4)}${ate.slice(-2)}`;
}
