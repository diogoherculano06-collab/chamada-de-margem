import numpy as np
import pytest

from clone.avaliacao import erro_de_acompanhamento, r2_fora_da_amostra

y = np.array([0.01, 0.03, -0.02, 0.015, 0.0, 0.025])


def test_copia_perfeita():
    assert r2_fora_da_amostra(y, y) == pytest.approx(1)
    assert erro_de_acompanhamento(y, y) == pytest.approx(0)


def test_prever_sempre_a_media_vale_zero():
    assert r2_fora_da_amostra(y, np.full(6, y.mean())) == pytest.approx(0)


def test_copia_ruim_tem_r2_negativo():
    assert r2_fora_da_amostra(y, -y) < 0


def test_tracking_error_e_anualizado():
    diferenca = np.array([0.01, -0.01, 0.01, -0.01, 0.01, -0.01])
    esperado = np.std(diferenca, ddof=1) * np.sqrt(12)
    assert erro_de_acompanhamento(y + diferenca, y) == pytest.approx(esperado)
