"""Joga rodadas inteiras no navegador e confere cada trimestre com tests/regras.py."""
import functools
import json
import os
import re
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import numpy as np
import pytest

from .regras import EVENTOS, SITE, crises_que_quebram, joga

playwright = pytest.importorskip("playwright.sync_api")
expect, sync_playwright = playwright.expect, playwright.sync_playwright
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
    """'−R$ 13,5 mi' -> -13.5"""
    numero = float(re.sub(r"[^\d,]", "", texto).replace(",", "."))
    return -numero if "−" in texto else numero


def estado_salvo(pagina):
    return json.loads(pagina.evaluate("localStorage.getItem('chamada-de-margem:v1')"))


def monta_carteira(pagina, acaso, peso_maximo):
    """Vende tudo e compra um peso ao acaso de cada classe, pela barra ou, no celular, pelo botão de mais."""
    if pagina.locator("[data-acao=vende-tudo]").is_enabled():
        pagina.click("[data-acao=vende-tudo]")
    linhas = pagina.locator(".classe:has(.compra)")
    for i in range(linhas.count()):
        ordens = int(acaso.integers(0, peso_maximo // 5 + 1))
        barra, mais = linhas.nth(i).locator("input"), linhas.nth(i).locator(".compra")
        if barra.is_visible():
            barra.fill(str(5 * ordens))
            continue
        for _ in range(ordens):
            if mais.is_enabled():
                mais.click()


def confere_estresse(pagina):
    """As luzes do teste de estresse contra as regras em Python."""
    na_tela = pagina.locator("#leds li").evaluate_all("luzes => luzes.map(luz => luz.classList.contains('quebra'))")
    assert na_tela == crises_que_quebram(estado_salvo(pagina))


def confere_nota(pagina):
    """Os ganhos de cada linha somam o resultado do trimestre, a menos do arredondamento."""
    ganhos = pagina.locator(".posicoes tbody tr:not(.total) td:last-child").all_inner_texts()
    soma = sum(valor(x) for x in ganhos if x != "–")
    assert soma == pytest.approx(valor(pagina.inner_text(".total td")), abs=0.005 * (len(ganhos) + 1))


def joga_na_tela(pagina, acaso, peso_maximo):
    """Escolhe reforços e carteiras ao acaso até a partida acabar."""
    while True:
        pagina.wait_for_selector("[data-acao=recurso], [data-acao=fecha], [data-acao=segue], [data-acao=copia]")
        assert pagina.evaluate("document.documentElement.scrollWidth <= innerWidth")  # nada vaza para o lado
        if pagina.locator("[data-acao=copia]").count():
            return
        if pagina.locator("[data-acao=segue]").count():
            confere_nota(pagina)
            pagina.click("[data-acao=segue]")
            continue
        recursos = pagina.locator("[data-acao=recurso]")
        if recursos.count():
            recursos.nth(int(acaso.integers(recursos.count()))).click()
            continue
        relatorio = pagina.locator("[data-acao=parecer]")
        if acaso.random() < 0.4 and relatorio.count() and relatorio.is_enabled():
            relatorio.click()
        monta_carteira(pagina, acaso, peso_maximo)
        confere_estresse(pagina)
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

        partida = estado_salvo(pagina)["partida"]
        assert partida["spread"] == spread
        mesa, capitais, quebrou = joga(partida)
        na_tela = [valor(x) for x in pagina.locator("#linhas td[data-rotulo=Capital]").all_inner_texts()]
        assert na_tela == pytest.approx(capitais, abs=0.051)
        assert valor(pagina.locator(".metricas dd").first.inner_text()) == pytest.approx(mesa.distribuido, abs=0.051)
        assert ("quebrou" in pagina.inner_text("#fim")) == bool(quebrou)
        pagina.click("[data-acao=nova]")

    assert not erros
    contexto.close()


def test_pregao_animado_para_no_capital_certo(navegador, endereco):
    """No celular, com animação: o resultado fica à vista e o contador para no valor da prova real."""
    contexto = navegador.new_context(viewport={"width": 390, "height": 720})
    pagina = contexto.new_page()
    pagina.goto(endereco)
    pagina.click("[data-acao=rodada-do-dia]")
    pagina.locator("[data-acao=recurso]").first.click()
    for _ in range(6):
        pagina.click("[aria-label='Comprar Bolsa']")
    pagina.click("[data-acao=fecha]")
    pagina.wait_for_selector("[data-acao=pula]")
    expect(pagina.locator("#resultado")).to_be_in_viewport()
    pagina.wait_for_selector("[data-acao=segue]", timeout=8000)
    capital = joga(estado_salvo(pagina)["partida"])[1][-1]
    assert int(re.sub(r"\D", "", pagina.inner_text("#capital"))) == pytest.approx(capital * 1e6, abs=1)
    contexto.close()


def test_partida_continua_depois_de_recarregar(navegador, endereco):
    contexto = navegador.new_context(reduced_motion="reduce")
    pagina = contexto.new_page()
    pagina.goto(endereco)
    pagina.click("[data-acao=rodada-do-dia]")
    pagina.locator("[data-acao=recurso]").first.click()
    pagina.click("[data-acao=fecha]")
    pagina.reload()
    assert pagina.inner_text("#trimestre") == "Trimestre 2 de 12"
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
