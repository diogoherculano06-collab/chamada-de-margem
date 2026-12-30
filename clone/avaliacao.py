"""Medidas de qualidade da cópia, sempre calculadas fora da amostra."""
import numpy as np


def r2_fora_da_amostra(y: np.ndarray, copia: np.ndarray) -> float:
    """1 - SQE/SQT, com SQT em torno da média de y no período avaliado. Pode ser negativo."""
    raise NotImplementedError


def erro_de_acompanhamento(y: np.ndarray, copia: np.ndarray) -> float:
    """Tracking error anualizado: desvio-padrão amostral da diferença mensal vezes raiz de 12."""
    raise NotImplementedError
