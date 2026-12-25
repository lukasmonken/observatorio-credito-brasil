# Crédito por atividade

Em **Composição do crédito → Crédito por atividade**, escolha o mês e o setor a abrir. A primeira tabela mostra os sete setores. A segunda mostra as atividades do setor escolhido. O histórico aceita qualquer setor ou atividade. O CSV traz tudo desde fevereiro de 2012.

## Como interpretar

- **Saldo** é o total que falta pagar no fim do mês, em reais correntes, de empresas e governos.
- **Produtores rurais pessoas físicas ficam fora.** O crédito deles está na carteira de pessoas físicas (SGS 20609). Por isso, a agropecuária desta página é pequena.
- **Construção** e **energia, gás, água e esgoto** fazem parte da indústria na classificação da fonte.
- A variação descontada a inflação usa o IPCA de 12 meses.
- Uma mudança brusca pode vir de reclassificação de empresas, e não de crédito novo. Um exemplo é informação e comunicação, que passou de R$ 33 bilhões para R$ 55 bilhões em outubro de 2025. A fonte não explica o salto.

## Séries

| Setor | Total | Atividades |
|---|---|---|
| Agropecuária | 22027 | |
| Indústria | 22043 | 22030, 22034, 27722 a 27728 e 27743 a 27749 |
| Comércio | 22036 | 27732 a 27737 |
| Transportes | 22037 | 27729 a 27731 |
| Administração pública | 22039 | |
| Demais serviços | soma do site | 27738 a 27742 e 22041 |
| Outros | 22042 | |

**Demais serviços** é o total de serviços (22044) menos comércio, transportes e administração pública. As séries 22028 e 22029 ficam fora porque terminam em fevereiro de 2018.

O total da página é a soma dos setores. Ele difere em até cerca de 1% do saldo de pessoas jurídicas (20540). A fonte não explica a diferença.

O histórico começa em fevereiro de 2012 porque, em janeiro, faltam duas atividades da indústria.

## Atualização

`python scripts/update_sector_credit.py` grava `data/extensions/sector_credit.json`. A rotina `update-extensions.yml` executa a coleta às segundas, quartas e sextas. Em todos os meses, a coleta exige que as atividades somem o setor, com diferença de até R$ 10 milhões por arredondamento. Em caso de falha, o site mantém a última versão válida.
