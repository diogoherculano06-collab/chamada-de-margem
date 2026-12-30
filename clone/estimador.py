"""Pesos do clone: a carteira de fundos de índice que melhor imita um multimercado.

Em uma janela de T meses, com y os retornos do fundo e X os retornos dos K blocos:

    min_w  soma_t (y_t - X_t w)^2    sujeito a  w >= 0  e  soma(w) = 1

As restrições separam o problema do MQO comum: o clone só compra (w >= 0) e aplica todo o
dinheiro (soma = 1), como uma pessoa física faria com fundos de índice.
"""
import numpy as np


def pesos_do_clone(y: np.ndarray, X: np.ndarray) -> np.ndarray:
    """Vetor de tamanho K, não negativo e somando 1, que minimiza o erro quadrático."""
    raise NotImplementedError
