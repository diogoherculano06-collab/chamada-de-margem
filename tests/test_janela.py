import numpy as np
import pytest

from clone.janela import clone_fora_da_amostra

acaso = np.random.default_rng(3)
X = acaso.normal(0.01, 0.03, (60, 5))
y = X @ np.array([0.5, 0.2, 0.1, 0.1, 0.1]) + acaso.normal(0, 0.004, 60)


def mqo(y, X):
    """Estimador simples: aqui só importa o recorte das janelas."""
    return np.linalg.lstsq(X, y, rcond=None)[0]


def test_nao_olha_o_futuro():
    outro_futuro = y.copy()
    outro_futuro[40:] += 0.5
    antes, _ = clone_fora_da_amostra(y, X, estima=mqo)
    depois, _ = clone_fora_da_amostra(outro_futuro, X, estima=mqo)
    assert depois[24:41] == pytest.approx(antes[24:41])  # o mês 40 só usa dados até o 39


def test_primeiros_meses_ficam_vazios():
    copia, pesos = clone_fora_da_amostra(y, X, estima=mqo)
    assert np.isnan(copia[:24]).all()
    assert not np.isnan(copia[24:]).any()
    assert pesos.shape == (60, 5)
