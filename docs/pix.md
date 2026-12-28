# Pix

**Crescimento e atividade → Pix** mostra, para o mês escolhido, o número e o valor dos Pix no Brasil, as fraudes contestadas, a parte de cada meio de pagamento e os 27 estados.

## Fontes

Todas são do Banco Central:

- [Meios de pagamento](https://dadosabertos.bcb.gov.br/dataset/estatisticas-meios-pagamentos): total mensal do Pix e, por trimestre, os outros meios.
- [Pix](https://dadosabertos.bcb.gov.br/dataset/pix): Pix por município, somados por estado, e contestações por fraude.

## O que cada número inclui

O **total do Brasil** soma os Pix liquidados no sistema do Banco Central (SPI) e os feitos dentro do mesmo banco. Inclui devoluções. Os **dados por estado** só têm os do SPI: em novembro de 2026, 91% do número e 84% do valor do total. A linha Brasil da tabela dos estados é a soma dos 27. Os registros sem município informado ficam fora dela.

- **Pix por pessoa:** Pix enviados por pessoas físicas ÷ pessoas que enviaram pelo menos um no mês.
- **Valor médio nos estados:** valor enviado por pessoas físicas ÷ Pix enviados por elas.
- **Recebidos por empresas:** parte dos Pix recebidos no estado que foi para empresas.
- **Fraudes:** contestações aceitas pelo banco de quem recebeu, no Mecanismo Especial de Devolução. Casos não reclamados ficam fora.
- **Parte dos pagamentos:** número de pagamentos do meio ÷ soma dos meios listados. Dinheiro em papel não entra.

Os valores não descontam a inflação.

## Coleta

`python scripts/update_pix.py` grava `data/extensions/pix.json`. A rotina `update-extensions.yml` consulta as fontes às segundas, quartas e sextas. A coleta relê todo o histórico, porque o Banco Central revisa meses anteriores.

O mês corrente aparece incompleto na base por município e só entra depois que o total nacional é publicado. A publicação é recusada se faltar um estado ou um mês, se a soma por município ficar abaixo de 70% ou acima do total nacional, se o trimestre não bater com os meses (diferença acima de 2%) se o percentual devolvido não conferir com os valores ou se algum histórico, inclusive o de fraudes, vier menor que o publicado.

O código está em `web/src/pix.js` e `observatorio/pix.py`.
