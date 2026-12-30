"""As regras do jogo escritas de novo, em Python, sem olhar para site/motor.js.

Serve de prova real: se as duas versões chegam ao mesmo capital, a conta está certa.
"""
import json
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

SITE = Path(__file__).resolve().parents[1] / "site"
EVENTOS = json.loads((SITE / "eventos.json").read_text(encoding="utf-8"))
CLASSES = ["cdi", "bolsa", "dolar", "inflacao", "ouro", "petroleo"]


def _int32(x):
    """Inteiro de 32 bits com sinal, como o JavaScript faz nas operações de bits."""
    return ((x & 0xFFFFFFFF) ^ 0x80000000) - 0x80000000


def _sem_sinal(x):
    return x & 0xFFFFFFFF


def sorteador(semente):
    """mulberry32, o mesmo gerador do jogo."""
    estado = semente

    def proximo():
        nonlocal estado
        estado = _int32(estado + 0x6D2B79F5)
        t = _int32((estado ^ (_sem_sinal(estado) >> 15)) * (1 | estado))
        t = _int32(_int32(t + _int32((t ^ (_sem_sinal(t) >> 7)) * (61 | t))) ^ t)
        return _sem_sinal(t ^ (_sem_sinal(t) >> 14)) / 2**32

    return proximo


def eventos_da_rodada(semente):
    """O evento que acontece em cada um dos 12 trimestres."""
    acaso = sorteador(semente)
    crises = [i for i, e in enumerate(EVENTOS) if e["crise"]]
    comuns = [i for i, e in enumerate(EVENTOS) if not e["crise"]]
    usados, saida = set(), []

    def tira(baralho):
        livres = [i for i in baralho if i not in usados]
        carta = livres[int(acaso() * len(livres))]
        usados.add(carta)
        return carta

    for t in range(12):
        fim_de_ano = t % 4 == 3
        cenarios = [tira(crises if fim_de_ano or (i == 2 and acaso() < 0.5) else comuns) for i in range(3)]
        chances = [40, 35, 25] if fim_de_ano else [50, 35, 15]
        saiu = int(np.searchsorted(np.cumsum(chances), acaso() * 100, side="right"))
        acaso()  # sorteio do cenário descartado, que não muda o resultado
        saida.append(EVENTOS[cenarios[saiu]])
    return saida


@dataclass
class Mesa:
    """Como a mesa está entre um trimestre e outro, em R$ milhões."""

    ativos: float = 100.0
    divida: float = 90.0
    base: float = 10.0
    distribuido: float = 0.0
    recursos: set = field(default_factory=set)
    linha: bool = False


def _spread(partida, mesa, t):
    return (partida["spread"] + t // 4 - ("renegocia" in mesa.recursos)) / 100


def _trimestre(mesa, decisao, evento, spread):
    """Três meses de mercado. Devolve (ativos, dívida, usou a linha de liquidez, quebrou)."""
    retornos = np.array([evento["retornos"][c] for c in CLASSES]) / 100
    pesos = np.array(decisao["pesos"]) / 100
    inicio = mesa.ativos - (0.5 if decisao["parecer"] and "research" not in mesa.recursos else 0)
    capital_inicial = inicio - mesa.divida
    divida, bolsa, ajuda = mesa.divida, 1.0, 0.0
    fator = np.ones(6)  # quanto virou cada real aplicado na classe
    no_cdi = np.zeros(6, bool)  # classes que o stop mandou para o CDI

    for mes in range(3):
        cdi = retornos[0, mes]
        fator *= 1 + np.where(no_cdi, cdi, retornos[:, mes])
        bolsa *= 1 + retornos[1, mes]
        if "put" in mesa.recursos and not no_cdi[1]:
            fator[1] = max(bolsa - 0.005, 0.915)
        if "stop" in mesa.recursos:
            no_cdi[1:] |= retornos[1:, mes] < -0.05
        ajuda *= 1 + cdi
        divida *= (1 + cdi) * (1 + spread) ** (1 / 12)
        ativos = inicio * (pesos @ fator) + ajuda
        if ativos <= divida:
            if not mesa.linha or ajuda:
                return ativos, divida, bool(ajuda), True
            ajuda += divida - ativos + 5
            ativos = divida + 5

    ganho = ativos - divida - capital_inicial
    if "perf" in mesa.recursos and ganho > 0:
        ativos += 0.2 * ganho
    return ativos, divida, bool(ajuda), False


def joga(partida):
    """Refaz a partida. Devolve (mesa, capital no fim de cada trimestre, trimestre da quebra ou 0)."""
    eventos = eventos_da_rodada(partida["semente"])
    mesa, capitais = Mesa(), []

    for t in range(len(partida["trimestres"]) + 1):
        if t % 4 == 0 and t // 4 < len(partida["recursos"]):
            novo = partida["recursos"][t // 4]
            mesa.recursos.add(novo)
            mesa.linha = mesa.linha or novo == "linha"
            if novo == "socio":
                mesa.base += 4
                mesa.ativos += 4
        if t == len(partida["trimestres"]):
            break

        ativos, divida, usou, quebrou = _trimestre(mesa, partida["trimestres"][t], eventos[t], _spread(partida, mesa, t))
        if quebrou:
            return mesa, capitais + [0.0], t + 1
        mesa.linha = mesa.linha and not usou
        capitais.append(ativos - divida)
        if t % 4 == 3:  # fim de ano: o que passa do capital base vai para o bolso
            mesa.distribuido += max(0.0, capitais[-1] - mesa.base)
            ativos, divida = 90 + min(mesa.base, capitais[-1]), 90.0
        mesa.ativos, mesa.divida = ativos, divida
    return mesa, capitais, 0


def crises_que_quebram(estado):
    """Para cada crise do baralho: a mesa quebraria no próximo trimestre com a carteira do estado?"""
    mesa = joga(estado["partida"])[0]
    spread = _spread(estado["partida"], mesa, len(estado["partida"]["trimestres"]))
    return [_trimestre(mesa, estado, e, spread)[3] for e in EVENTOS if e["crise"]]
