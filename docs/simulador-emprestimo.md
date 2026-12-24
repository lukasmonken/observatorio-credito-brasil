# Simulador de empréstimo

Em **Instituições financeiras → Simulador de empréstimo**, informe o valor, o tipo e o número de parcelas. A tabela mostra a parcela, o total pago e os juros com a taxa média de cada instituição. Se houver uma proposta, informe a taxa mensal para comparar. O cálculo roda no navegador.

## Cálculo

As parcelas são iguais, e a primeira vence um mês depois da contratação (tabela Price):

parcela = valor × taxa ÷ (1 − (1 + taxa)^−parcelas)

A taxa é a mensal publicada pelo Banco Central, com duas casas decimais. A taxa do meio é a mediana entre as instituições. Em 24 de dezembro de 2026, quatro casos foram comparados com a [Calculadora do Cidadão](https://www3.bcb.gov.br/CALCIDADAO/publico/exibirFormFinanciamentoPrestacoesFixas.do?method=exibirFormFinanciamentoPrestacoesFixas), com o mesmo resultado em centavos.

## Tipos incluídos

Nove modalidades prefixadas: crédito pessoal, três tipos de consignado, veículos, outros bens, cartão parcelado e capital de giro até e acima de 365 dias. O capital de giro só mostra prazos compatíveis com cada tipo.

Imóveis ficam fora porque são corrigidos pela TR e costumam ter parcelas que diminuem. Cartão rotativo, cheque especial, conta garantida e antecipações não têm parcelas fixas.

## Limites

- É uma simulação, não uma oferta. A taxa de cada cliente depende do perfil, do prazo e da garantia.
- A taxa média vale para todos os prazos. A fonte não separa as taxas por prazo.
- A taxa inclui impostos e encargos, segundo o Banco Central. Seguros, tarifas e serviços podem aumentar o custo. Para comparar uma proposta, use o Custo Efetivo Total (CET) mensal.
- Taxas muito baixas ou muito altas podem vir de poucas operações ou de promoções.

As taxas vêm da base de [juros por banco](juros-por-banco.md), sem rotina própria. O código está em `web/src/loan.js`.
