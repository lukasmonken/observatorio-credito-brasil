# Conversor de moedas

Em **Setor externo e câmbio → Conversor de moedas** ou em **Calculadoras**, informe o valor, as duas moedas e a data. A tela mostra o valor convertido, a cotação, a mudança em 12 meses, o gráfico e o mesmo valor em outras datas.

## Dados

Cotação PTAX de fechamento, venda, de dez moedas, pelo SGS do Banco Central, desde 04/01/1999: dólar dos EUA (1), euro (21619), libra (21623), iene (21621), franco suíço (21625), dólar canadense (21635), dólar australiano (21633) e coroas dinamarquesa (21627), norueguesa (21629) e sueca (21631).

## Cálculo

- Valor convertido = valor × cotação da moeda de origem ÷ cotação da moeda de destino. O real vale 1.
- Fim de semana e feriado usam o dia útil anterior com dados, com aviso na tela.
- Moedas de valor baixo aparecem no gráfico por 100 unidades.

## Atualização

`python scripts/update_exchange_rates.py` grava `data/extensions/exchange_rates.json`. A coleta ocorre de segunda a sexta, às 13h51 de Brasília: `update-extensions.yml` às segundas, quartas e sextas e `update-quotes.yml` às terças e quintas. Cada coleta relê os últimos 45 dias. Se algum valor mudou na fonte, baixa todo o histórico de novo.

Só entram dias com as dez moedas. Em cinco dias desde 1999 a fonte traz só o dólar, ou o dólar e parte das outras: 12/12/2012, 05/05/2014, 01/03/2017, 26/12/2018 e 10/12/2020. Nesses dias, a tela diz que o site não tem a cotação e usa o dia útil anterior com dados. A coleta recusa datas repetidas, cotações em fim de semana e variações de 25% ou mais em um dia.

## Conferência

Em 28/12/2026, as cotações foram comparadas com a consulta oficial [PTAX](https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/documentacao) em quatro anos (1999, 2008, 2016 e 2026). Os dias são os mesmos. As diferenças se limitam ao arredondamento na sexta casa decimal, até 2008. Quatro das 40 consultas não responderam: euro em 2008 e 2016, libra e iene em 2026.

## Limites

A PTAX é uma referência. Bancos, cartões e casas de câmbio cobram mais do que ela e somam o IOF. O conversor não estima esses custos.
