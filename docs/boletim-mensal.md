# Boletim mensal

Em **Análises → Boletim mensal**, escolha a edição e baixe o PDF de duas páginas: os principais números, seis gráficos de cinco anos e a inflação por grupo.

## Como é feito

A publicação do site gera os PDFs das 12 últimas edições (`npm run bulletin`). Não há etapa manual nem arquivo guardado no repositório. Se a geração falhar, o site anterior continua no ar e a rotina aparece com erro no GitHub Actions.

- Uma edição nova surge quando o Banco Central publica o IPCA do mês, em geral perto do dia 10 do mês seguinte.
- Alguns indicadores saem depois do IPCA. A edição mostra o último dado disponível, com a referência ao lado, e se completa nas atualizações seguintes.
- Cada edição usa só períodos encerrados até o seu mês. O PIB do 3º trimestre, por exemplo, só entra a partir de setembro.
- As fontes revisam os dados. As edições são refeitas com a base atual, então um PDF baixado antes pode ter valores diferentes.

A coluna **Anterior** traz o mês anterior. No PIB, traz o trimestre anterior. Na PNAD, traz o trimestre móvel de três meses antes, porque trimestres vizinhos se sobrepõem.

## Boletim de contas públicas

A aba **Contas públicas** do Boletim mensal traz um PDF de quatro páginas:

1. Resumo em frases, receitas, despesas e resultado do governo federal, dívida e déficit do setor público.
2. Seis gráficos de dez anos e as contas que mais mudaram em um ano.
3. De onde vem o dinheiro, por imposto e por outras receitas.
4. Para onde vai o dinheiro, por conta e por área.

- As edições seguem os 12 últimos meses publicados pelo Tesouro, que divulga os dados perto do fim do mês seguinte.
- Os valores ficam em reais do mês da edição, corrigidos pelo IPCA. As variações já descontam a inflação.
- As frases do resumo são montadas com os próprios números, por regras fixas. Não há texto escrito à mão nem opinião.
- Em reais, valor negativo é déficit. Em % do PIB, o Banco Central publica o déficit com sinal positivo, e o boletim diz isso no nome do indicador.
- Os juros saem um mês depois na fonte. A edição mais nova informa até quando eles vão.
- O conteúdo está em `web/src/fiscal-bulletin.js` e usa as [contas em detalhe](contas-publicas.md#contas-em-detalhe).

## Boletim da coleta

O boletim da coleta, em **Sobre → Fontes e qualidade → Indicadores da Visão geral**, é outro documento: lista o que mudou em cada atualização.

O conteúdo está em `web/src/bulletin-data.js`, usado pela página (`bulletin.js`) e pelo PDF (`bulletin-pdf.js`).
