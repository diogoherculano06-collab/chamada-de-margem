"""Joga rodadas inteiras no navegador e confere cada trimestre com tests/regras.py."""
import functools
import json
import os
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
import pytest

from .regras import EVENTOS, SITE, joga

sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
TELAS = {"celular": (375, 800), "tablet": (720, 900), "computador": (1280, 860)}


class Servidor(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@pytest.fixture(scope="module")
def endereco():
    servidor = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Servidor, directory=SITE))
    threading.Thread(target=servidor.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{servidor.server_port}/"
    servidor.shutdown()


@pytest.fixture(scope="module")
def navegador():
    with sync_playwright() as p:
        chrome = p.chromium.launch(executable_path=os.environ.get("CHROME"), args=["--no-sandbox"])
        yield chrome
        chrome.close()


def valor(texto):
    """'R$ 13,5 mi' -> 13.5"""
    return float(re.sub(r"[^\d,]", "", texto).replace(",", "."))


def joga_na_tela(pagina, acaso, peso_maximo):
    """Escolhe recursos e pesos ao acaso até a rodada acabar."""
    while True:
        pagina.wait_for_selector("[data-acao=recurso], [data-acao=fecha], [data-acao=copia]")
        if pagina.locator("[data-acao=copia]").count():
            return
        recursos = pagina.locator("[data-acao=recurso]")
        if recursos.count():
            recursos.nth(acaso.integers(recursos.count())).click()
            continue
        parecer = pagina.locator("[data-acao=parecer]")
        if acaso.random() < 0.4 and parecer.count() and parecer.is_enabled():
            parecer.click()
        controles = pagina.locator("#classes input")
        for i in range(controles.count()):
            controles.nth(i).fill("0")
        for i in range(controles.count()):
            controles.nth(i).fill(str(5 * acaso.integers(0, peso_maximo // 5 + 1)))
        pagina.click("[data-acao=fecha]")


@pytest.mark.parametrize("tela", TELAS)
@pytest.mark.parametrize("spread", [2, 4, 6, 8])
def test_tela_e_prova_real_chegam_ao_mesmo_capital(navegador, endereco, tela, spread):
    largura, altura = TELAS[tela]
    contexto = navegador.new_context(viewport={"width": largura, "height": altura}, reduced_motion="reduce")
    pagina = contexto.new_page()
    erros = []
    pagina.on("pageerror", lambda e: erros.append(str(e)))
    pagina.goto(endereco)
    acaso = np.random.default_rng(100 * spread + largura)

    for peso_maximo in (10, 20):
        pagina.locator(f"input[name=spread][value='{spread}']").check(force=True)
        pagina.click("[data-acao=rodada-sorteada]")
        joga_na_tela(pagina, acaso, peso_maximo)

        partida = json.loads(pagina.evaluate("localStorage.getItem('bata-o-cdi:v4')"))["partida"]
        assert partida["spread"] == spread
        lucro, capitais, quebrou = joga(partida)
        na_tela = [valor(x) for x in pagina.locator("#linhas td[data-rotulo=Capital]").all_inner_texts()]
        assert na_tela == pytest.approx(capitais, abs=0.051)
        assert valor(pagina.locator(".metricas dd").first.inner_text()) == pytest.approx(lucro, abs=0.051)
        assert ("quebrou" in pagina.inner_text("#fim")) == bool(quebrou)
        assert pagina.evaluate("document.documentElement.scrollWidth") == largura  # nada vaza para o lado
        pagina.click("[data-acao=nova]")

    assert not erros
    contexto.close()


def test_rodada_continua_depois_de_recarregar(navegador, endereco):
    contexto = navegador.new_context(reduced_motion="reduce")
    pagina = contexto.new_page()
    pagina.goto(endereco)
    pagina.click("[data-acao=rodada-do-dia]")
    pagina.locator("[data-acao=recurso]").first.click()
    pagina.click("[data-acao=fecha]")
    pagina.reload()
    assert "Trimestre 2 de 12" in pagina.inner_text("#painel")
    contexto.close()


def test_baralho():
    inicios = [e["inicio"] for e in EVENTOS]
    assert inicios == sorted(set(inicios))
    crises = sum(e["crise"] for e in EVENTOS)
    assert crises >= 18  # nove nos fins de ano e até uma em cada um dos outros nove trimestres
    assert len(EVENTOS) - crises >= 27  # até três em cada um dos outros nove
    for e in EVENTOS:
        assert set(e["retornos"]) == {"cdi", "bolsa", "dolar", "inflacao", "ouro", "petroleo"}
        assert all(len(meses) == 3 and min(meses) > -100 for meses in e["retornos"].values()), e["nome"]
