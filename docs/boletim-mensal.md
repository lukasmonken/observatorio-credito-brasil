# Boletim mensal

Em **Análises → Boletim mensal**, escolha a edição e baixe o PDF de duas páginas: os principais números, seis gráficos de cinco anos e a inflação por grupo.

## Como é feito

A publicação do site gera os PDFs das 12 últimas edições (`npm run bulletin`). Não há etapa manual nem arquivo guardado no repositório. Se a geração falhar, o site anterior continua no ar e a rotina aparece com erro no GitHub Actions.

- Uma edição nova surge quando o Banco Central publica o IPCA do mês, em geral perto do dia 10 do mês seguinte.
- Alguns indicadores saem depois do IPCA. A edição mostra o último dado disponível, com a referência ao lado, e se completa nas atualizações seguintes.
- Cada edição usa só períodos encerrados até o seu mês. O PIB do 3º trimestre, por exemplo, só entra a partir de setembro.
- As fontes revisam os dados. As edições são refeitas com a base atual, então um PDF baixado antes pode ter valores diferentes.

A coluna **Anterior** traz o mês anterior. No PIB, traz o trimestre anterior. Na PNAD, traz o trimestre móvel de três meses antes, porque trimestres vizinhos se sobrepõem.

O boletim da coleta, em **Visão geral → Detalhes técnicos**, é outro documento: lista o que mudou em cada atualização.

O conteúdo está em `web/src/bulletin-data.js`, usado pela página (`bulletin.js`) e pelo PDF (`bulletin-pdf.js`).
