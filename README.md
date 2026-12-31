# Chamada de Margem

Um home broker com crises de verdade. Você entra na mesa com R$ 100 milhões, dos quais 90 são dívida a CDI + spread, monta a carteira a cada trimestre e tenta sobreviver a 12 trimestres tirados da história, como a crise imobiliária de 2008, a pandemia e os choques do petróleo. O nome vem do aviso que uma mesa alavancada recebe quando o capital está acabando.

**Jogue em [chamada-de-margem.vercel.app](https://chamada-de-margem.vercel.app)**, no computador ou no celular, sem cadastro.

![Terminal no meio de uma partida: a crise de 2008 aconteceu, o dólar e o ouro subiram e o trimestre fechou com ganho de R$ 22,9 milhões.](docs/pregao.png)

## Como funciona

1. **Veja os cenários.** A cada trimestre aparecem três, com a chance de cada um. O último do ano é sempre de crise.
2. **Monte a carteira.** Bolsa, dólar, inflação e CDI, mais ouro e petróleo para quem contratar as mesas deles. A tela mostra quantas vezes cada classe venceu o CDI e em quantas das 22 crises do jogo a carteira quebraria.
3. **Abra o pregão.** Um dos cenários acontece, os três meses correm na tela e a nota mostra o ganho de cada posição e o custo da dívida.

O resto da mecânica:

- **A dificuldade é o spread.** O dinheiro custa CDI + 2%, 4%, 6% ou 8% ao ano, e sobe 1 ponto por ano. Se o seu capital zerar, a mesa quebra.
- **Os eventos são reais.** Cada um dos 62 é um trimestre da história, com os retornos mensais de seis classes.
- **No fim do ano, o lucro vai para o bolso** e você escolhe um reforço, como put de Ibovespa, linha de liquidez ou mesa de petróleo.
- **O cargo sai do lucro no bolso**, de Estagiário a Lobo, que exige R$ 100 milhões.
- **O desafio do dia é igual para todos.** O sorteio inteiro sai de uma semente.

![Tela de montar a carteira em um trimestre de crise, com cenários, posições e teste de estresse.](docs/carteira.png)

## A conta

O capital é a diferença entre a carteira e a dívida, atualizadas mês a mês:

```
carteira = soma das posições × (1 + retorno da classe)
dívida   = dívida × (1 + CDI) × (1 + spread)^(1/12)
```

A CDI + 4%, só o spread custa R$ 0,9 milhão por trimestre, ou 9% do capital inicial. Quem fica parado no caixa sobrevive a um spread baixo, mas sem lucro, e a CDI + 8% quebra sempre.

A tabela mostra quantas partidas cada tipo de jogador sobrevive, em 10 mil simulações por célula com o mesmo motor do jogo (`node analise/dificuldade.mjs 10000`). Fora o primeiro, todos aplicam 30% da carteira na classe que preferem:

| Jogador | CDI + 2% | CDI + 4% | CDI + 6% | CDI + 8% |
|---|---:|---:|---:|---:|
| Fica só no CDI | 100% | 60% | 8% | 0% |
| Lembra 30% da história | 95% | 88% | 72% | 50% |
| Lembra 70% da história | 96% | 93% | 85% | 71% |
| Segue o histórico que a tela mostra | 81% | 73% | 61% | 47% |
| Compra o relatório sempre | 94% | 89% | 79% | 63% |

## Como os números são conferidos

As regras existem duas vezes: em JavaScript, em `site/motor.js`, e em Python, em `tests/regras.py`, escritas de forma independente. Os testes jogam 24 partidas inteiras no navegador, em três tamanhos de tela, e comparam com a segunda versão o capital de cada trimestre e o teste de estresse de cada carteira. Também conferem se os ganhos da nota somam o resultado.

## Arquivos

| Arquivo | Conteúdo |
|---|---|
| `site/motor.js` | Regras do jogo, sem nada de tela |
| `site/tela.js` | Estado, fases e pregão animado |
| `site/graficos.js`, `site/formatos.js`, `site/som.js` | Velas em SVG, números no padrão brasileiro e sons sintetizados |
| `site/eventos.json` | Os 62 trimestres, com retornos mensais |
| `analise/` | Simulação de dificuldade |
| `clone/` | Clone de multimercado, em construção |

É HTML, CSS e JavaScript sem biblioteca nem etapa de build.

## Dados

| Classe | Fonte |
|---|---|
| CDI, dólar, Ibovespa até agosto de 2019 | Banco Central (SGS 4391, 3696 e 7832) |
| Ibovespa desde setembro de 2019, IMA-B | Mais Retorno |
| Ouro | Banco Mundial, média mensal em dólar convertida para reais |
| Petróleo Brent | EIA, média mensal em dólar convertida para reais |
| S&P 500 de 1929, 1973 e 1987 | Robert Shiller, média mensal |

O IMA-B começa em 2004, então nos eventos anteriores a classe Inflação rende o CDI. Os eventos de 1929, 1973 e 1987 são adaptados: a bolsa é o S&P 500 e o CDI é o de hoje. O jogo ignora impostos e custos de transação.

As fontes Archivo e JetBrains Mono têm licença SIL Open Font.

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

[Diogo Domingos](https://diogo-domingos.vercel.app)
