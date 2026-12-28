# Tesouro Direto

**Inflação → Tesouro Direto** mostra as taxas e os preços dos títulos à venda, com a taxa do mês anterior e de 12 meses antes. O histórico traz a taxa de compra ou o preço de venda no último dia de cada mês. **Calculadoras → Tesouro Direto até o vencimento** estima quanto cada título paga no fim.

## Fontes

- [Taxas e preços](https://www.tesourotransparente.gov.br/ckan/dataset/taxas-dos-titulos-ofertados-pelo-tesouro-direto): valores da manhã de cada dia útil.
- [Vendas](https://www.tesourotransparente.gov.br/ckan/dataset/vendas-do-tesouro-direto): indicam quais títulos estão à venda. Entram os vendidos em pelo menos um dos últimos cinco dias com registro.

O arquivo de preços inclui títulos que saíram de venda. Eles aparecem em **Todos**. O Tesouro Reserva é vendido, mas não tinha preço no arquivo em 28/12/2026. A tela cita títulos nessa situação.

## Simulação

Para um valor V e um prazo de t anos (dias corridos ÷ 365,25):

- **Prefixado:** V × 1.000 ÷ preço do título.
- **IPCA+:** V × (1 + taxa)^t × (1 + inflação informada)^t.
- **Selic:** V × (1 + taxa)^t × (1 + Selic informada)^t.
- **Imposto:** 22,5% do rendimento até 180 dias, 20% de 181 a 360, 17,5% de 361 a 720 e 15% acima de 720.
- **Custódia da B3:** 0,20% ao ano sobre o valor do título, somada mês a mês. No Tesouro Selic, os primeiros R$ 10 mil são isentos.

A Selic sugerida é a meta mais recente, e a inflação, o IPCA de 12 meses. As duas podem ser trocadas. Títulos com juros semestrais, Renda+ e Educa+ pagam em parcelas e ficam fora. A conta não inclui taxas da corretora nem venda antecipada.

O mercado conta dias úteis. Nos prefixados à venda em 23/12/2026, a contagem em dias corridos difere em até 1,5% do prazo. O prefixado não depende dela, porque usa o preço.

## Coleta

`python scripts/update_treasury_direct.py` baixa os dois arquivos, cerca de 22 MB, e grava `data/extensions/treasury_direct.json`. A rotina `update-extensions.yml` executa a coleta todo dia útil. A publicação é recusada se faltar um dos três tipos principais, se o preço do prefixado não for compatível com a taxa (diferença acima de 3%), se os dois arquivos tiverem datas distantes ou se a data for anterior à publicada.

O código está em `web/src/treasury-direct.js`, `web/src/bonds.js` e `observatorio/treasury_direct.py`.
