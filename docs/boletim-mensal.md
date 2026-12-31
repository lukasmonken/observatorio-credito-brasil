# Boletim mensal

Em **Análises → Boletim mensal**, escolha a edição e baixe o PDF de duas páginas: os principais números, seis gráficos de cinco anos e a inflação por grupo.

## Como é feito

A publicação do site gera os PDFs das 12 últimas edições (`npm run bulletin`). Não há etapa manual nem arquivo guardado no repositório. Se a geração falhar, o site anterior continua no ar e a rotina aparece com erro no GitHub Actions.

- Uma edição nova surge quando o Banco Central publica o IPCA do mês, em geral perto do dia 10 do mês seguinte.
- Alguns indicadores saem depois do IPCA. A edição mostra o último dado disponível, com a referência ao lado, e se completa nas atualizações seguintes.
- Cada edição usa só períodos encerrados até o seu mês. O PIB do 3º trimestre, por exemplo, só entra a partir de setembro.
- As fontes revisam os dados. As edições são refeitas com a base atual, então um PDF baixado antes pode ter valores diferentes.

A coluna **Anterior** traz o mês anterior. No PIB, traz o trimestre anterior. Na PNAD, traz o trimestre móvel de três meses antes, porque trimestres vizinhos se sobrepõem.

Se um texto mais longo fizer um PDF passar do número de páginas previsto, a impressão encolhe um pouco até caber, no máximo 16%. Se nem assim couber, a geração para com o nome do arquivo e o número de páginas, e o site anterior continua no ar.

PIB, IBC-Br, indústria, comércio, serviços e desocupação aparecem com uma casa decimal. O déficit primário vem do Banco Central, em que valor positivo é déficit e negativo é superávit.

## Boletim completo

O botão **Baixar boletim completo**, na mesma aba do resumo, traz um PDF por mês com capa, sumário e os boletins por tema em sequência. O sumário mostra a página, o mês e as duas primeiras frases de cada tema, com links.

- As edições seguem o IPCA, como o resumo. Cada tema entra com a edição do mesmo mês. Se a fonte ainda não publicou o mês, entra a última anterior, com o mês ao lado e um aviso no sumário, e o PDF se completa nas atualizações seguintes.
- Se a base de um tema faltar, só ele fica de fora.
- O conteúdo está em `web/src/complete-pdf.js`. Os capítulos são os mesmos documentos de cada tema.

## Boletim de inflação

A aba **Inflação** do Boletim mensal traz um PDF de quatro páginas:

1. Resumo em frases, cinco índices de preços e o mês a mês do último ano.
2. Seis gráficos de dez anos e o IPCA de cada região pesquisada.
3. Produtos e serviços que mais subiram, que mais caíram e que mais pesaram no índice.
4. Grupos do IPCA, com variação, peso e contribuição.

- As edições são os 12 últimos meses presentes no Banco Central e no IPCA detalhado do IBGE. Se uma das fontes atrasar, a edição nova espera por ela, e a mais antiga continua no ar.
- A contribuição é o peso na cesta vezes a variação do mês. A soma dos grupos fecha com o IPCA, salvo arredondamento.
- Altas e quedas consideram os itens com peso de pelo menos 0,03% na cesta.
- Nos gráficos dos grupos, o acumulado em 12 meses é o publicado pelo IBGE desde dezembro de 2023. Antes disso, é a composição das taxas mensais.
- As frases do resumo seguem regras fixas, como no boletim de contas públicas.
- O conteúdo está em `web/src/inflation-bulletin.js`.

## Boletim de PIB e atividade

A aba **PIB e atividade** do Boletim mensal traz um PDF de quatro páginas:

1. Resumo em frases, PIB dos últimos nove trimestres e atividade do mês.
2. Seis gráficos de dez anos e o mês a mês do último ano.
3. Componentes do PIB, pelo que foi produzido e por como foi usado.
4. Vendas do comércio e PIB dos estados.

- As edições seguem os 12 últimos meses do IBC-Br, que sai depois da indústria, do comércio e dos serviços do mesmo mês, em geral no meio do segundo mês seguinte.
- O PIB é o do último trimestre encerrado e publicado. A edição mostra qual é.
- A indústria e os serviços do mês vêm das pesquisas mensais do IBGE, que não cobrem tudo o que entra no PIB. O comércio é o varejo sem veículos, material de construção e atacado de alimentos. O boletim explica a diferença.
- Série que faltar na base aparece como “—”, sem derrubar os outros números.
- As taxas acumuladas comparam a média do índice de volume no período com a dos mesmos meses ou trimestres do ano anterior.
- As frases do resumo seguem regras fixas, como nos outros boletins.
- O conteúdo está em `web/src/activity-bulletin.js`, e o PDF, em `web/src/activity-pdf.js`.

## Boletim de juros e crédito

A aba **Juros e crédito** do Boletim mensal traz um PDF de quatro páginas:

1. Resumo em frases, juros, spread e inadimplência, saldo de crédito e novas operações.
2. Seis gráficos de dez anos, dívida e renda das famílias e o mês a mês recente.
3. Modalidades com recursos livres, com juros, saldo e inadimplência, e o crédito direcionado das famílias.
4. Crédito por estado, por setor e nas dez atividades com maior saldo.

- As edições seguem os 12 últimos meses do saldo total de crédito do Banco Central (SGS 20539), publicado perto do fim do mês seguinte.
- Diferenças entre taxas estão em pontos percentuais. A comparação de um ano usa o mesmo mês do ano anterior ao da referência de cada dado.
- Endividamento, renda comprometida e crédito por estado podem sair um mês depois. A edição mostra até quando vão.
- A Selic é a meta do último dia do mês. O mês em curso fica de fora.
- O saldo aparece com a variação nominal e com a descontada a inflação pelo IPCA. Nas modalidades e nos estados, a variação é só nominal, e o texto avisa.
- Nas novas operações, a variação de um ano compara a soma de 12 meses com a dos 12 anteriores. A comparação com o mês anterior usa a série com ajuste sazonal do Banco Central.
- A regra contábil dos atrasos mudou em janeiro de 2025. O gráfico marca a data, e o texto avisa quando a comparação de um ano passa por ela.
- Cada página do PDF guarda ao menos 12 mm livres, mesmo com os textos mais longos. `web/tests/credit-pdf-room.spec.mjs` confere.
- O conteúdo está em `web/src/credit-bulletin.js`, e o PDF, em `web/src/credit-pdf.js`.

## Boletim de trabalho e renda

A aba **Trabalho e renda** do Boletim mensal traz um PDF de quatro páginas:

1. Resumo em frases, desocupação, pessoas ocupadas, rendimento, informalidade e emprego com carteira.
2. Seis gráficos de dez anos e o emprego com carteira mês a mês.
3. Saldo de vagas por setor e por atividade dos serviços.
4. Desocupação, informalidade e renda dos estados, e salário mínimo.

- As edições seguem os 12 últimos meses da desocupação do IBGE, que sai em geral no fim do mês seguinte.
- Os números do IBGE são de trimestres móveis. A comparação é com três meses antes, sem mês repetido, e com 12 meses antes. Se uma fonte atrasar, o nome do indicador informa até quando ele vai.
- O rendimento já vem corrigido pelo IBGE, a preços do mês central do último trimestre divulgado, em todas as edições. O do país é o do trabalho principal, e o dos estados soma todos os trabalhos. Os dois valores não se comparam.
- O emprego com carteira é o do Novo Caged, que começa em 2020. O saldo é a diferença entre dois totais de empregos, como na [página do emprego formal](emprego-formal.md). Os gráficos mostram só o período que existe.
- Os estados usam o último trimestre do ano encerrado até a edição e presente nas três bases. A desocupação dos estados cobre oito trimestres. Quando o trimestre de um ano antes já saiu da base, a coluna fica com “—”, e o PDF explica o motivo.
- O ganho real do salário mínimo usa o INPC, com a conta da [página do salário mínimo](salario-minimo.md).
- As frases do resumo seguem regras fixas, como nos outros boletins.
- O conteúdo está em `web/src/labor-bulletin.js`, e o PDF, em `web/src/labor-pdf.js`.

## Boletim de setor externo

A aba **Setor externo** do Boletim mensal traz um PDF de quatro páginas:

1. Resumo em frases, comércio de bens, transações correntes, dólar, reservas e outras seis moedas em reais.
2. Seis gráficos de dez anos e o mês a mês do último ano.
3. Parceiros comerciais, em 12 meses e no mês.
4. Produtos mais exportados e mais importados.

- As edições seguem os 12 últimos meses do saldo comercial do Banco Central, que sai perto do fim do mês seguinte.
- Totais e gráficos do comércio usam o balanço de pagamentos do Banco Central. Parceiros e produtos usam os registros aduaneiros do MDIC. Os totais das duas fontes são diferentes, e cada quadro diz qual é a sua.
- A base do [Comex Stat](comex.md) tem 24 meses. Ela cobre os 12 meses das edições, mas não os 12 meses anteriores. Por isso, parceiros e produtos comparam só o mês com o mesmo mês do ano anterior. Quando o MDIC publica um mês antes do Banco Central, a edição mais antiga perde essa comparação. O valor que faltar aparece como “—”, com aviso.
- Os valores em dólares são os da época, sem correção pela inflação. Saldos não têm variação percentual.
- O dólar é a média do mês publicada pelo Banco Central. As outras moedas usam a média dos fechamentos diários da PTAX.
- As frases do resumo seguem regras fixas, como nos outros boletins.
- O conteúdo está em `web/src/external-bulletin.js`, e o PDF, em `web/src/external-pdf.js`.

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

O conteúdo está em `web/src/bulletin-data.js`, usado pela página (`bulletin.js`) e pelo PDF (`bulletin-pdf.js`). Gráficos, estilos e a moldura comum dos PDFs ficam em `web/src/bulletin-layout.js`.
