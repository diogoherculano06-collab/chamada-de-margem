"""Roda o clone mês a mês, sem olhar o futuro."""
import numpy as np

from .estimador import pesos_do_clone


def clone_fora_da_amostra(y, X, janela=24, estima=pesos_do_clone):
    """No mês t, estima os pesos com os `janela` meses anteriores e aplica no próprio t.

    Devolve (copia, pesos). Os primeiros `janela` meses de `copia` são NaN, e `pesos` tem
    uma linha por mês.
    """
    y = np.asarray(y, dtype=float)
    X = np.asarray(X, dtype=float)
    meses, blocos = X.shape
    copia = np.full(meses, np.nan)
    pesos = np.full((meses, blocos), np.nan)
    for t in range(janela, meses):
        pesos[t] = estima(y[t - janela:t], X[t - janela:t])
        copia[t] = X[t] @ pesos[t]
    return copia, pesos
