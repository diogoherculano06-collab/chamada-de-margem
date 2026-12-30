# Bata o CDI

Um roguelike de mercado financeiro. Você capta dinheiro pagando CDI + spread, monta a carteira a cada trimestre e tenta sobreviver a 12 trimestres tirados da história, como a crise imobiliária de 2008, a pandemia e cinco choques do petróleo.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/tela-escura.png">
  <img src="docs/tela-clara.png" alt="Rodada no trimestre 10: o capital quase zera na crise do petróleo de 1973 e termina o ano com R$ 13,4 milhões de lucro distribuído.">
</picture>

## Como funciona

- **A dificuldade é o spread.** Você entra com R$ 10 milhões, capta R$ 90 milhões a CDI + 2%, 4%, 6% ou 8% e investe tudo. Se o capital zerar, a rodada acaba.
- **Os eventos são reais.** Cada um dos 62 eventos do baralho é um trimestre da história, com os retornos mensais de CDI, bolsa, dólar, inflação, ouro e petróleo. Destes, 22 são crises.
- **A decisão vem antes da notícia.** A cada trimestre aparecem três cenários com probabilidades, e só um acontece. O último do ano é sempre uma crise.
- **O jogo aperta a cada ano.** O lucro é distribuído, o spread sobe 1 ponto e você escolhe um recurso, como put de Ibovespa, linha de liquidez ou mesa de petróleo.
- **A rodada do dia é igual para todos.** O sorteio inteiro sai de uma semente.

## A conta

O capital é a diferença entre a carteira e a dívida, atualizadas mês a mês:

```
carteira = soma das posições × (1 + retorno da classe)
dívida   = dívida × (1 + CDI) × (1 + spread)^(1/12)
```

A CDI + 4%, só o spread custa R$ 0,9 milhão por trimestre, ou 9% do capital inicial. Quem fica parado no caixa sobrevive a um spread baixo, mas sem lucro, e a CDI + 8% quebra sempre.

A tabela mostra quantas rodadas cada tipo de jogador sobrevive, em 10 mil simulações por célula com o mesmo motor do jogo (`node analise/dificuldade.mjs 10000`):

| Jogador | CDI + 2% | CDI + 4% | CDI + 6% | CDI + 8% |
|---|---:|---:|---:|---:|
| Fica só no CDI | 100% | 59% | 8% | 0% |
| Lembra 30% da história | 95% | 88% | 72% | 49% |
| Lembra 70% da história | 96% | 92% | 85% | 71% |
| Compra o parecer sempre | 94% | 89% | 79% | 62% |

## Como os números são conferidos

As regras existem duas vezes: em JavaScript, em `site/motor.js`, e em Python, em `tests/regras.py`, escritas de forma independente. Os testes jogam 24 rodadas inteiras no navegador, em três tamanhos de tela, e comparam o capital de cada trimestre com a segunda versão.

## Dados

| Classe | Fonte |
|---|---|
| CDI, dólar, Ibovespa até agosto de 2019 | Banco Central (SGS 4391, 3696 e 7832) |
| Ibovespa desde setembro de 2019, IMA-B | Mais Retorno |
| Ouro | Banco Mundial, média mensal em dólar convertida para reais |
| Petróleo Brent | EIA, média mensal em dólar convertida para reais |
| S&P 500 de 1929, 1973 e 1987 | Robert Shiller, média mensal |

O IMA-B começa em 2004, então nos eventos anteriores a classe Inflação rende o CDI. Os eventos de 1929, 1973 e 1987 são adaptados: a bolsa é o S&P 500 e o CDI é o de hoje. O jogo ignora impostos e custos de transação.

## Clone de multimercado (em construção)

A segunda parte do projeto pergunta se dá para copiar um multimercado com cinco fundos de índice baratos: CDI, Ibovespa, dólar, S&P 500 e IMA-B. Os pesos vêm de uma regressão com restrições (não negativos e somando 1), em janelas móveis de 24 meses, e a cópia só é avaliada fora da amostra. As janelas e os testes estão prontos em `clone/` e `tests/`. Faltam o estimador, as medidas de qualidade e as cotas dos fundos.

## Como rodar

```bash
python -m http.server -d site 8000   # abra http://localhost:8000

pip install -r requirements.txt
playwright install chromium
pytest
```

## Autor

Diogo Domingos
