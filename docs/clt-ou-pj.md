# CLT ou PJ

Em **Trabalho e renda → CLT ou PJ**, informe o salário com carteira, os benefícios e o valor oferecido como PJ. O painel mostra quanto sobra por mês em cada um, o valor de PJ que empata com o CLT e o que a pessoa receberia em uma demissão sem justa causa. É uma simulação, não uma orientação jurídica ou contábil.

## Cálculo

- **CLT:** um ano com 11 salários, um mês de férias com adicional de um terço e o 13º, dividido por 12. Soma FGTS de 8% e benefícios, e desconta INSS e imposto de renda de cada pagamento.
- **MEI:** 5% do salário mínimo mais R$ 5,00 de imposto sobre serviços.
- **Simples a partir de 6%:** Anexo III, com retirada de 28% da receita ou um salário mínimo, o que for maior.
- **Simples a partir de 15,5%:** Anexo V, com retirada de um salário mínimo.
- A retirada paga 11% de INSS e imposto de renda. O resto sai como lucro.
- **Descanso:** os dias parados não são pagos ao PJ.
- **Demissão:** multa de 40% do FGTS, aviso prévio de 30 dias mais 3 por ano (até 90) e seguro-desemprego no primeiro pedido.

## Atualização

A tela muda de ano sem intervenção.

| Regra | Como se atualiza |
|---|---|
| Salário mínimo e guia do MEI | Coleta da série 1619 do Banco Central, três vezes por semana |
| INSS e seguro-desemprego | Faixas e teto corrigidos pelo INPC do ano anterior, já coletado pelo site |
| Limite do MEI | R$ 110 mil em 2027 e R$ 140 mil em 2028, já definidos pela LC 238/2026 |
| Imposto de renda e Simples | Só mudam por lei. Precisam de alteração no código |

A correção pelo INPC foi comparada com as tabelas oficiais do INSS de 2022 a 2026 e do seguro-desemprego de 2024 a 2026. Os 24 valores foram iguais, em centavos. Se o governo adotar outro índice, o cálculo deixará de coincidir com a portaria.

O INPC de dezembro sai perto do dia 10 de janeiro. Até lá, a tela usa as faixas do ano anterior e avisa. A partir de 2028, ela também avisa que imposto de renda, Simples e MEI foram conferidos até 2027 (`lawsChecked`).

`python scripts/update_minimum_wage.py` grava `data/extensions/minimum_wage.json`. A coleta recusa queda do salário mínimo ou aumento de 25% ou mais em um mês. As regras ficam em `web/src/work-tables.js`.

## Conferência

O INSS e o imposto de renda foram conferidos em páginas oficiais, por busca. O limite do MEI, as faixas do Simples e o seguro-desemprego foram conferidos em mais de um site especializado, porque os textos oficiais não abriram no ambiente de desenvolvimento. Há indicação de que a guia do MEI tenha R$ 1,00 a mais em 2027, pela CBS e pelo IBS. As fontes divergem, e o valor não foi incluído.

## Limites

- Ficam fora dependentes, declaração anual, vale-transporte, horas extras, participação nos lucros e rendimento do FGTS.
- Valores de até R$ 50.000 por mês.
- Nem toda atividade pode ser MEI, e o anexo do Simples depende da atividade.
