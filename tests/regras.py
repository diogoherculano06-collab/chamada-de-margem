"""As regras do jogo escritas de novo, em Python, sem olhar para site/motor.js.

Serve de prova real: se as duas versões chegam ao mesmo capital, a conta está certa.
"""
import json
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


def joga(partida):
    """Refaz a partida. Devolve (lucro distribuído, capital no fim de cada trimestre, trimestre da quebra ou 0)."""
    eventos = eventos_da_rodada(partida["semente"])
    recursos = set()
    base, ativos, divida, distribuido = 10.0, 100.0, 90.0, 0.0
    linha_disponivel = False
    capitais = []

    for t, decisao in enumerate(partida["trimestres"]):
        if t % 4 == 0:
            novo = partida["recursos"][t // 4]
            recursos.add(novo)
            linha_disponivel = linha_disponivel or novo == "linha"
            if novo == "socio":
                base += 4
                ativos += 4

        spread = (partida["spread"] + t // 4 - ("renegocia" in recursos)) / 100
        retornos = np.array([eventos[t]["retornos"][c] for c in CLASSES]) / 100
        if decisao["parecer"] and "research" not in recursos:
            ativos -= 0.5

        inicio, capital_inicial = ativos, ativos - divida
        pesos = np.array(decisao["pesos"]) / 100
        fator = np.ones(6)  # quanto virou cada real aplicado na classe
        no_cdi = np.zeros(6, bool)  # classes que o stop mandou para o CDI
        bolsa, ajuda, quebrou = 1.0, 0.0, False

        for mes in range(3):
            cdi = retornos[0, mes]
            fator *= 1 + np.where(no_cdi, cdi, retornos[:, mes])
            bolsa *= 1 + retornos[1, mes]
            if "put" in recursos and not no_cdi[1]:
                fator[1] = max(bolsa - 0.005, 0.915)
            if "stop" in recursos:
                no_cdi[1:] |= retornos[1:, mes] < -0.05
            ajuda *= 1 + cdi
            divida *= (1 + cdi) * (1 + spread) ** (1 / 12)
            ativos = inicio * (pesos @ fator) + ajuda
            if ativos <= divida:
                if not linha_disponivel:
                    quebrou = True
                    break
                linha_disponivel = False
                ajuda += divida - ativos + 5
                ativos = divida + 5

        if quebrou:
            return distribuido, capitais + [0.0], t + 1
        ganho = ativos - divida - capital_inicial
        if "perf" in recursos and ganho > 0:
            ativos += 0.2 * ganho
        capitais.append(ativos - divida)
        if t % 4 == 3:  # fim de ano: o que passa do capital base é distribuído
            distribuido += max(0.0, capitais[-1] - base)
            ativos, divida = 90 + min(base, capitais[-1]), 90.0
    return distribuido, capitais, 0
