# Tarifas dos bancos

**Instituições financeiras → Tarifas dos bancos** compara duas instituições nos serviços mais comuns e lista quem cobra mais e menos em cada serviço, para pessoas físicas.

## Fonte

[Tarifas por segmento e por instituição](https://dadosabertos.bcb.gov.br/dataset/tarifas-bancarias-por-segmento-e-por-instituicao), do Banco Central. As próprias instituições declaram os valores. Entram os segmentos 03 (bancos e Caixa) e 07 (financeiras). As instituições de pagamento, como o Nubank, quase não declaram tarifas. A base não tem histórico.

## Leitura

- **Tarifa:** valor máximo declarado. O cliente pode pagar menos.
- **Tarifa do meio e faixa:** mediana e quartis só de quem cobra. A média não é usada, porque há valores extremos, como anuidade de R$ 18.000.
- **Zero:** pode ser serviço gratuito ou não oferecido.
- **Porcentagens:** tarifas declaradas em porcentagem ficam fora.
- **Serviços gratuitos:** lista da Resolução CMN 3.919/2010, explicada pelo [Idec](https://idec.org.br/consultas/dicas-e-direitos/conheca-os-servicos-bancarios-gratuitos).

## Coleta

`python scripts/update_bank_fees.py` faz uma consulta por instituição e grava `data/extensions/bank_fees.json`. A rotina `update-extensions.yml` executa a coleta às segundas, quartas e sextas. Quem não responde mantém os valores anteriores. A coleta é recusada se mais de 5% das instituições falharem ou se o total de tarifas cair mais de 30%. Sem mudanças, a data da consulta é renovada a cada seis dias.

O código está em `web/src/bank-fees.js` e `observatorio/bank_fees.py`.
