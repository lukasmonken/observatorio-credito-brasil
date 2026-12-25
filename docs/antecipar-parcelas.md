# Antecipar parcelas

Em **Instituições financeiras → Antecipar parcelas**, informe a parcela, os juros do contrato, quantas parcelas faltam e quantas quer antecipar. O painel mostra quanto se paga hoje e quanto se economiza. O cálculo roda no navegador e não usa dados de outras fontes.

## Cálculo

Cada parcela antecipada é trazida para hoje pela taxa do contrato:

valor hoje = parcela ÷ (1 + taxa)^meses até o vencimento

A conta adianta as últimas parcelas e supõe que a próxima vence daqui a um mês.

## Base legal

- O [Código de Defesa do Consumidor](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm), art. 52, § 2º, garante a redução proporcional dos juros na antecipação total ou parcial.
- A Resolução CMN 5.004/2022, art. 7º, manda usar a taxa do contrato nas operações prefixadas de pessoas físicas, microempresas e empresas de pequeno porte. A regra anterior, da Resolução 3.516/2007, usava outra taxa em contratos com mais de 12 meses a vencer.

Em 25/12/2026, o texto integral das duas normas não pôde ser aberto no ambiente de desenvolvimento. A regra foi confirmada por trechos em mais de uma fonte.

## Conferência

Em 25/12/2026, a quitação foi comparada com a [Calculadora do Cidadão](https://www3.bcb.gov.br/CALCIDADAO/publico/exibirFormFinanciamentoPrestacoesFixas.do?method=exibirFormFinanciamentoPrestacoesFixas):

| Parcela | Juros ao mês | Faltam | Site | Calculadora do Cidadão |
|---:|---:|---:|---:|---:|
| 500,00 | 2,00% | 24 | 9.456,96 | 9.456,95 |
| 500,00 | 2,00% | 18 | 7.496,02 | 7.496,00 |
| 1.580,74 | 1,85% | 48 | 50.000,07 | 50.000,13 |
| 350,00 | 6,50% | 10 | 2.516,09 | 2.516,09 |

A diferença de centavos vem do arredondamento interno da calculadora oficial.

## Limites

- O valor do banco pode diferir por causa dos dias até o próximo vencimento, de seguros e de impostos.
- Não vale para contratos corrigidos pela TR, pela Selic ou pela inflação, para parcelas em atraso nem para compras sem juros.
- A taxa é a de juros do contrato, e não o Custo Efetivo Total (CET).
