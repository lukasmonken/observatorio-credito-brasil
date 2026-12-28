# Incorporar gráfico em outro site

Ao lado de **Baixar gráfico**, o botão **Incorporar** gera um código para colar em outro site. O gráfico aparece com a fonte, o período e um link para o Observatório.

## Como usar

1. Escolha os filtros e clique em **Incorporar**.
2. Escolha o período (o da tela, últimos 5 anos ou últimos 10 anos) e o fundo.
3. Copie o código e cole em um bloco de HTML.

O gráfico usa sempre a base publicada mais recente. Se o período da tela termina antes do último dado, ele fica parado nesse intervalo. Alguns serviços de blog e redes sociais não aceitam `iframe`. Nesses casos, use **Baixar gráfico**.

## Onde aparece

Nos gráficos das séries do Banco Central (SGS): visão geral, crédito, famílias, inflação, atividade, trabalho, contas públicas, comparação em base 100 e explorador. Gráficos de bases complementares, como juros por banco, estados, imóveis e países, ainda não têm o botão.

## Funcionamento

A publicação cria `embed.html` e um arquivo por série em `embed/<código>.json`, com nomes fixos. A página lê só as séries pedidas, não tem conta nem formulário e não guarda dados de quem visita.

O endereço aceita apenas:

| Parâmetro | Exemplo | Uso |
|---|---|---|
| `series` | `433.189` | Códigos do SGS, até 12 |
| `medida` | `inflation12` | Transformação |
| `inicio`, `fim` | `2015-01` | Período fixo |
| `anos` | `5` | Janela que acompanha o último dado |
| `tema` | `escuro` | Fundo |

O título vem da base, nunca do endereço, para que ninguém publique um texto próprio com o nome do Observatório. Esses nomes não devem mudar: códigos já colados em outros sites dependem deles.

O código está em `web/src/embed.js`, `embed-dialog.js`, `embed-options.js` e `web/build.mjs`.
