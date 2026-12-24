# Pressão financeira das famílias

Em **Famílias e inadimplência → Pressão financeira**, o painel resume três medidas do Banco Central em um número de 0 a 100. É um cálculo do Observatório, não uma estatística oficial.

## Cálculo

| Medida | Série |
|---|---|
| Endividamento das famílias, em % da renda de 12 meses | SGS 29037 |
| Renda comprometida com dívidas, em % da renda mensal, com ajuste sazonal | SGS 29034 |
| Inadimplência do crédito às pessoas físicas, em %, sem ajuste sazonal | SGS 21084 |

1. Entram só os meses com as três medidas. O primeiro é março de 2011.
2. Cada medida vira uma posição: (valor − menor nível) ÷ (maior nível − menor nível) × 100.
3. O indicador é a média simples das três posições. Os pesos iguais são uma escolha, sem estimativa estatística por trás.

O menor e o maior nível vêm de toda a amostra. Um novo recorde ou uma revisão da fonte muda também os resultados passados.

## Mudança contábil de 2025

Desde janeiro de 2025, parte dos créditos em atraso fica mais tempo na carteira antes da baixa. Isso pode elevar a inadimplência sem novos atrasos. O site não corrige a série. O gráfico mostra uma segunda linha, sem a inadimplência, para comparação.

## Limites

- O valor 100 indica o maior nível do período nas três medidas. Não é um limite nem uma previsão de calotes.
- As medidas são médias do país. Não mostram diferenças por renda ou região.
- A inadimplência mede a parte do crédito em atraso, não a parte das pessoas.

O cálculo usa a coleta diária e não precisa de rotina própria. O código está em `web/src/pressure.js`.
