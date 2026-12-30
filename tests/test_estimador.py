import numpy as np
import pytest

from clone.estimador import pesos_do_clone

MESES = 36


@pytest.fixture
def acaso():
    return np.random.default_rng(1)


@pytest.fixture
def X(acaso):
    """CDI constante e quatro blocos com média e volatilidade parecidas com as de verdade."""
    cdi = np.full(MESES, 0.01)
    bolsa = acaso.normal(0.008, 0.06, MESES)
    dolar = acaso.normal(0.004, 0.045, MESES)
    sp500 = acaso.normal(0.010, 0.05, MESES)
    inflacao = acaso.normal(0.009, 0.02, MESES)
    return np.column_stack([cdi, bolsa, dolar, sp500, inflacao])


def test_sem_ruido_acha_os_pesos_verdadeiros(X):
    w = np.array([0.50, 0.20, 0.10, 0.15, 0.05])
    assert pesos_do_clone(X @ w, X) == pytest.approx(w, abs=1e-3)


def test_soma_um_e_nunca_fica_vendido(X, acaso):
    vendido_em_bolsa = X @ np.array([1.4, -0.4, 0, 0, 0]) + acaso.normal(0, 0.005, MESES)
    w = pesos_do_clone(vendido_em_bolsa, X)
    assert w.sum() == pytest.approx(1, abs=1e-4)
    assert w.min() >= -1e-8
    assert w[1] < 1e-3


def test_fundo_que_so_rende_cdi(X):
    assert pesos_do_clone(np.full(MESES, 0.01), X)[0] > 0.99


def test_com_ruido_chega_perto(X, acaso):
    w = np.array([0.6, 0.3, 0.1, 0, 0])
    y = X @ w + acaso.normal(0, 0.003, MESES)
    assert pesos_do_clone(y, X) == pytest.approx(w, abs=0.08)


def test_nenhuma_carteira_sorteada_erra_menos(X, acaso):
    y = X @ np.array([0.4, 0.4, 0.2, 0, 0]) + acaso.normal(0, 0.01, MESES)

    def erro(w):
        return ((y - X @ w) ** 2).sum()

    sorteadas = acaso.dirichlet(np.full(5, 0.5), size=20_000)
    assert erro(pesos_do_clone(y, X)) <= min(erro(w) for w in sorteadas) * 1.0005
