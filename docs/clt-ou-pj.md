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

## Regras e atualização anual

As regras ficam em `web/src/work-tables.js`, separadas por ano. A tela usa as do ano corrente e avisa quando faltar alguma.

| Regra | Fonte | Situação em 25/12/2026 |
|---|---|---|
| INSS | Portaria Interministerial MPS/MF 13/2026 | 2027 sai em janeiro |
| Imposto de renda | Receita Federal, tributação de 2026, e Lei 15.270/2025 | Sem mudança conhecida para 2027 |
| Salário mínimo | Decreto 13.219/2026 | R$ 1.743 em 2027, já incluído |
| Limite do MEI | LC 238/2026 | R$ 110 mil em 2027, já incluído |
| Simples Nacional | LC 123/2006 | Sem mudança nas faixas usadas |
| Seguro-desemprego | Ministério do Trabalho, tabela de 2026 | 2027 sai em janeiro |

Em janeiro, acrescente as tabelas novas em `2027` e retire os itens de `pending`.

O INSS e o imposto de renda foram conferidos em páginas oficiais, por busca. O limite do MEI, as faixas do Simples e o seguro-desemprego foram conferidos em mais de um site especializado, porque os textos oficiais não abriram no ambiente de desenvolvimento. Há indicação de que a guia do MEI tenha R$ 1,00 a mais em 2027, pela CBS e pelo IBS. As fontes divergem, e o valor não foi incluído.

## Limites

- Ficam fora dependentes, declaração anual, vale-transporte, horas extras, participação nos lucros e rendimento do FGTS.
- Valores de até R$ 50.000 por mês.
- Nem toda atividade pode ser MEI, e o anexo do Simples depende da atividade.
