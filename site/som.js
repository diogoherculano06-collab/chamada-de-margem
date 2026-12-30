// Sons do pregão, sintetizados na hora com Web Audio: nenhum arquivo para baixar.

let contexto;

/** Uma nota curta que nasce no volume pedido e some até o fim. */
function nota(frequencia, { quando = 0, dura = 0.12, volume = 0.08, onda = 'sine', ate = frequencia } = {}) {
  const inicio = contexto.currentTime + quando;
  const oscilador = contexto.createOscillator();
  const saida = contexto.createGain();
  oscilador.type = onda;
  oscilador.frequency.setValueAtTime(frequencia, inicio);
  oscilador.frequency.exponentialRampToValueAtTime(ate, inicio + dura);
  saida.gain.setValueAtTime(0.0001, inicio);
  saida.gain.exponentialRampToValueAtTime(volume, inicio + 0.006);
  saida.gain.exponentialRampToValueAtTime(0.0001, inicio + dura);
  oscilador.connect(saida).connect(contexto.destination);
  oscilador.start(inicio);
  oscilador.stop(inicio + dura + 0.02);
}

const SONS = {
  // Sino de abertura: três batidas, cada uma com os parciais desafinados de um sino de metal
  sino() {
    for (const quando of [0, 0.16, 0.32]) {
      [[784, 0.07], [1568, 0.04], [2163, 0.03], [4234, 0.012]].forEach(([frequencia, volume]) =>
        nota(frequencia, { quando, volume, dura: quando === 0.32 ? 1.4 : 0.5 }));
    }
  },
  ordem: () => nota(1320, { dura: 0.03, volume: 0.03, onda: 'triangle' }),
  sobe: () => nota(990, { dura: 0.05, volume: 0.03, onda: 'triangle' }),
  cai: () => nota(330, { dura: 0.07, volume: 0.04, onda: 'triangle' }),
  ganho: () => [659, 880, 1319].forEach((f, i) => nota(f, { quando: i * 0.09, dura: 0.32, volume: 0.06 })),
  perda: () => nota(196, { dura: 0.45, volume: 0.09, ate: 131, onda: 'triangle' }),
  quebra: () => [294, 220, 147].forEach((f, i) => nota(f, { quando: i * 0.24, dura: 0.6, volume: 0.09, ate: f * 0.75, onda: 'sawtooth' })),
};

/** Toca um som pelo nome. Só faz sentido depois de um clique, que é quando o navegador libera o áudio. */
export function toca(nome) {
  try {
    contexto ??= new AudioContext();
    if (contexto.state === 'suspended') contexto.resume();
    SONS[nome]();
  } catch { /* sem áudio, o jogo segue mudo */ }
}
