# Metodologia econômica

O catálogo principal reúne estatísticas agregadas oficiais do BCB/SGS. O IPCA é produzido pelo IBGE e redistribuído pelo SGS. Em módulos próprios, o painel consulta também a pesquisa Focus do BCB, o IBGE e o Tesouro Nacional. Não há dados de clientes nem estimativas de risco individual.

## Calendário e unidades do catálogo principal

- O primeiro dia identifica o mês ou trimestre na base. A idade da última observação numérica conta os dias desde o encerramento do período, com mínimo de zero. A data original fica preservada em `observations` e nos arquivos brutos.
- Em Fontes e qualidade, a data limite indica até quando aguardar a próxima referência. As agendas do BCB informam a data da divulgação do grupo. A referência esperada para cada série é uma estimativa do Observatório. O alerta começa no dia seguinte ao limite, pelo horário de Brasília.
- Comprometimento de renda e endividamento das famílias têm janela de oito semanas a partir do fim do próximo mês de referência esperado. Se a divulgação de crédito estiver prevista para depois, o painel aguarda a data do grupo. Nas séries sem agenda aplicável, o painel usa o limite de dias do catálogo contado do fechamento.
- Selic 432: meta anual diária, agregada pelo último valor observado de cada mês concluído. O mês corrente fica fora da base mensal, mesmo se houver dados diários.
- Os valores mensais originais preservam a apuração da fonte. Estoques são saldos de fim de período. Concessões são fluxos do mês. Taxas e spreads mantêm a ponderação oficial.
- Valores monetários em R$ milhões. A ficha genérica da série 20539 foi confrontada com a ficha detalhada SGS, que confirma a escala. Nenhuma conversão monetária implícita.
- Juros são % a.a.; inadimplência, endividamento e comprometimento são percentuais; spread é p.p. A diferença entre duas taxas percentuais é expressa em p.p., não em variação percentual.
- O comprometimento 29034 já é média móvel trimestral com ajuste sazonal. Endividamento 29037 usa renda acumulada em 12 meses (RNDBF). Não se compara diretamente o nível dos dois indicadores.
- IBC-Br 24364 é um índice com ajuste sazonal, não uma medida do PIB em reais. A base numérica original é mantida; a transformação base 100 explicita seu mês inicial.

## Transformações

Para estoques, fluxos e índices: variação mensal = `(x_t/x_(t−1)−1)*100`; variação em 12 meses = `(x_t/x_(t−12)−1)*100`. Não há preenchimento de ausências antes do cálculo. Denominador zero resulta em ausência.

Para taxas: diferença mensal ou em 12 meses, em p.p. A média móvel exige três meses presentes. Para o IPCA, acumulado em 12 meses = `(produto(1+IPCA_m/100)−1)*100`; percentuais não são somados.

Índice de preços `P_t = produto(1+IPCA_m/100)` a partir do início da coleta. Valor real = `valor nominal_t * P_base/P_t`. Mês-base é o último IPCA válido do snapshot, informado em cada exportação. Uma ausência intermediária invalida a cadeia a partir dela, evitando encadear sobre inflação desconhecida. Valores monetários depois do último IPCA não recebem estimativa de inflação. O deflator IPCA mede poder de compra do consumidor; não é índice específico de preços do crédito.

Base 100 no snapshot usa o primeiro valor válido de cada série; portanto bases iniciais podem diferir. No explorador, recalcula-se no primeiro valor válido do intervalo selecionado e informa-se a referência. Não se utiliza base 100 para comparar o nível de taxas.

## Concessões de crédito

A média por dia útil divide o volume mensal original pelos dias úteis financeiros do calendário da ANBIMA. A série com ajuste sazonal vem diretamente do BCB. Para total, PF e PJ, os pares de códigos SGS original e ajustado são 20631/24439, 20633/24441 e 20632/24440. O total ajustado pode divergir da soma de PF e PJ. Os acumulados no ano e em 12 meses somam apenas os volumes originais e exigem todos os meses da janela. [Calendário, fontes e exemplos](https://github.com/lukasmonken/observatorio-credito-brasil/blob/main/docs/concessoes.md)

## Juro real ex-ante

Para cada mês desde janeiro de 2010, o Observatório usa a última data comum às pesquisas de Selic e IPCA do Focus (`baseCalculo=0`). A observação do mês em curso é preliminar. A janela cobre os 12 meses completos seguintes.

O cenário capitaliza a meta Selic projetada por reunião em dias úteis, na base de 252 dias, e acumula as medianas mensais do IPCA no mesmo período. Com taxas em forma decimal, o juro real é `(1 + juro nominal) / (1 + inflação) − 1`. O resultado é uma estimativa do Observatório. [Fontes, regras de calendário, limitações e exemplo](juro-real-focus.md)

## Comparabilidade e revisões

PF/PJ totais incluem recursos livres e direcionados. Juros PF de recursos livres 20740 não equivalem ao total PF 20716. Cheque especial, crédito pessoal não consignado e renegociação têm estruturas de prazo e risco distintas. A série 20743 é subconjunto de 20742; não somar ambas.

Inadimplência mede parcela da carteira com ao menos uma prestação em atraso superior a 90 dias, excluindo operações baixadas a prejuízo. Não equivale à porcentagem de pessoas negativadas.

Nos gráficos de inadimplência total (SGS 21082), de empresas (21083) e de pessoas físicas (21084), a linha tracejada marca janeiro de 2025 quando há valores antes e a partir dessa data. As novas regras contábeis prolongaram a permanência de parte dos créditos em atraso na carteira antes da baixa a prejuízo. Isso limita a comparação entre os dois períodos. O Observatório mantém os dados originais e não estima o tamanho do efeito. Consulte o [estudo do Banco Central de setembro de 2025](https://www.bcb.gov.br/content/ri/relatorioinflacao/202509/rpm202509b6p.pdf).

As faixas cinza da Visão geral representam recessões na [cronologia trimestral do CODACE/FGV](https://portalibre.fgv.br/codace). Elas cobrem o segundo trimestre de 2014 até o quarto de 2016 e os dois primeiros trimestres de 2020. A coincidência de datas não estabelece causalidade.

Na Visão geral, cada cartão traz o período a que o valor se refere. As setas indicam o sentido da mudança mensal. O vermelho indica aumento da inadimplência ou do peso das dívidas sobre a renda. O verde indica redução. A Selic e as variações estáveis usam cor neutra.

Siga o link **Detalhes técnicos**, que abre **Sobre → Fontes e qualidade**, para conferir os valores nas unidades originais, os códigos das séries, as fontes e as definições. A diferença em meses compara a data de cada indicador com a referência mais recente entre os nove cartões. As fontes têm calendários de divulgação próprios.

As estatísticas sofrem revisões históricas. A ficha SGS da 20539 registra revisão em fevereiro de 2017. O BCB descreve revisão anual ordinária em junho e, em 2026, alterações em financiamentos imobiliários, prazos do cartão na apuração do comprometimento e captura de inadimplência de instituições não bancárias.

Fontes de contexto: [estatísticas monetárias e de crédito](https://www.bcb.gov.br/estatisticas/estatisticasmonetariascredito) e metadados detalhados preservados em `data/metadata`. A extensão quantitativa das quebras permanece uma limitação, e exige documentação adicional para inferência econométrica.

## Correlações

O filtro delimita os meses de Y. Uma defasagem de k meses combina X(t−k) com
Y(t) pelo mês exato no calendário. Com k igual a 6, por exemplo, o valor de
janeiro de X acompanha o de julho de Y. X pode anteceder o início do filtro.
As transformações são calculadas sobre o histórico da série antes do filtro.
O PIB trimestral fica fora dessa comparação mensal.

O coeficiente de Pearson para o período inteiro usa os pares válidos, exige
ao menos 12 pares e só é calculado se as duas séries variarem. A tabela de
defasagens repete o cálculo de zero a 24 meses. O número de pares pode mudar.

A **correlação móvel** usa janelas de 12, 24, 36 ou 60 meses, com 36 meses
por padrão. Cada ponto representa o último mês da janela de Y. A primeira
janela começa dentro do filtro. Se um par faltar ou uma série ficar constante,
o gráfico mostra uma lacuna e o CSV deixa o coeficiente vazio. A tabela informa
o motivo e os intervalos de X e Y. O valor zero é preservado.

Ao selecionar um indicador, o painel prioriza diferenças em pontos percentuais
para taxas e crescimento real em 12 meses para crédito quando disponíveis.
Séries em nível com tendência podem gerar associações espúrias. A sazonalidade
e a autocorrelação também podem influenciar o resultado. Janelas móveis
consecutivas de 36 meses compartilham 35 pares. O número n conta pares
observados. A associação observada não comprova causalidade.

### Faixa provável

A correlação no período vem com uma faixa aproximada de 95%. Meses vizinhos
parecidos trazem menos informação, então a conta usa uma amostra efetiva:

- n efetivo = n ÷ [1 + 2 Σ (1 − k/n) · a(k) · b(k)], com k de 1 a n/3, em que
  a(k) e b(k) são as autocorrelações de X e Y. O resultado não passa de n.
- Faixa = tanh(atanh(r) ± 1,96 ÷ √(n efetivo − 3)).

A faixa só aparece com ao menos 36 pares seguidos e n efetivo de 12 ou mais. Em
42 cenários simulados, com 4.000 repetições cada, ela conteve o valor verdadeiro
em 88% a 96% das vezes. Nas séries sem tendência de retorno à média, ficou entre
84% e 88%. A conta que ignora a dependência ficou entre 16% e 95%. A faixa supõe
relação linear estável, sem valores extremos, e não corrige a escolha entre várias
defasagens.

A tela avisa quando a autocorrelação de um mês chega a 0,9 em X ou Y e quando a
medida é de 12 meses. Uma série é constante se a diferença entre o maior e o menor
valor não passa de um bilionésimo do maior valor absoluto.

### Auditoria de 28/12/2026

Um recálculo independente cobriu 792.100 correlações no período, com defasagens de
0 a 24 meses, e cerca de 130 milhões de janelas móveis, em seis defasagens. A maior
diferença absoluta foi de 2 × 10⁻¹³. Os arquivos exportados não entraram na auditoria.

## Dicionário no painel

A página **Dicionário e metodologia** permite buscar as séries por nome ou código
SGS. A explicação curta acompanha o indicador selecionado. O conceito original fica
em **Conceito no catálogo**. A ficha e a aba **Indicador** da planilha distinguem
quem produz o indicador de quem distribui os dados. Por exemplo, o IBGE produz
o IPCA e o Banco Central distribui a série pelo SGS. A unidade usada no painel
aparece separada do rótulo da fonte. O saldo de crédito total (20539) permanece
em R$ milhões.

O período com valores considera as observações originais disponíveis. O PIB
tem referências trimestrais. Na PNAD Contínua, o mês de referência encerra um
trimestre móvel. A base de preços do rendimento real acompanha a publicação do
IBGE. Para os valores de crédito corrigidos pelo IPCA, vale o mês-base do deflator
calculado pelo Observatório. A data de conferência dos metadados e a data de
atualização dos valores podem ser diferentes.

A coleta diária consulta todo o período configurado, sempre com data inicial e
final. Sem as datas, o Banco Central pode devolver por horas uma edição antiga da
série, como ocorreu com a 20740 em 28/12/2026. O modo incremental usa por
padrão uma janela de 18 meses para reconsultar o histórico, exceto nas séries
configuradas para atualização integral. O histórico de revisões compara snapshots
publicados e registra a data de detecção, não a data em que a fonte realizou a
revisão. Valores anteriores ao início desse registro não são reconstruídos.

A média móvel adicional oferecida para o comprometimento de renda é uma nova
suavização de uma série que já é média móvel trimestral dessazonalizada na fonte.
Não deve ser interpretada como o valor original publicado. Para a inflação,
acumulado de 12 meses exige todos os meses da janela; para crescimento em 12 meses,
o cálculo exige os valores nos dois extremos, sem imputação dos meses intermediários.

## Exportação Excel do explorador

Em **Explorador de indicadores → Baixar dados filtrados · Excel**, o arquivo
respeita o indicador, o período e a transformação selecionados no painel.
A aba **Dados** contém os valores originais e, quando selecionada, a transformação.
A aba **Indicador** registra a fonte oficial, o conceito, unidades, periodicidade,
segmento e limitações do catálogo da base publicada. **Metodologia** inclui a
fórmula selecionada, o mês-base e esta documentação. **Coleta** identifica o
snapshot, datas de coleta/exportação, filtro solicitado e referências exportadas.

O Excel recebe os resultados calculados pelo painel, sem recalcular indicadores
nem inserir fórmulas executáveis. A base 100 acompanha a primeira observação
válida do recorte; médias e variações preservam os cálculos feitos sobre o
histórico antes do filtro. Datas de referência são células de data, formatadas
como mês/ano. Números permanecem numéricos; células vazias significam ausência e
zero permanece zero. Percentuais mantêm sua escala original: 15 representa 15%,
não 0,15. Valores seguem a precisão numérica do Excel (aproximadamente 15 dígitos
significativos), sem arredondamento prévio adicional pelo exportador.

Cabeçalhos congelados, filtros e unidades facilitam o uso fora do painel. Textos
e URLs são gravados como conteúdo, sem conversão automática em fórmulas ou links
ativos. O arquivo é gerado em memória, não grava dados no servidor e não realiza
chamadas externas. A exportação CSV existente continua disponível.


## Contas públicas

As séries fiscais do BCB usam % do PIB. Necessidade de financiamento positiva indica déficit. No Resultado do Tesouro Nacional, o saldo primário do Governo Central equivale à receita líquida menos a despesa total, sem juros. Saldo positivo indica superávit. A tabela 1.1 traz fluxos mensais desde janeiro de 1997, em milhões de reais correntes. O painel mostra esses valores em bilhões e mantém milhões no CSV. As somas no ano e em 12 meses exigem todos os meses da janela e precedem o filtro de datas. Ver [Contas públicas](contas-publicas.md).

## Inflação

Cinco índices gerais (IPCA, IPCA-15, INPC, IGP-M e INCC-M) e nove grupos do IPCA. Acumulados por composição das taxas mensais, com calendário completo e sem preencher lacunas. Fontes primárias: IBGE e FGV IBRE; distribuição: BCB/SGS. Consulte [séries, cálculos e limites](inflacao.md).

## Trabalho e renda — PNAD Contínua

As séries nacionais SGS 24369, 24379, 24380 e 24382 têm divulgação mensal e referência em trimestres móveis, identificados pelo mês final. Referências consecutivas compartilham dois meses de pesquisa. A taxa de desocupação usa a força de trabalho como denominador e sua comparação anual é expressa em pontos percentuais. Ocupados e desocupados estão em milhares de pessoas; seu crescimento anual e o do rendimento usam variação percentual frente ao mesmo trimestre móvel do ano anterior. As séries não têm ajuste sazonal nesta entrega.

O rendimento habitual real é publicado já deflacionado, na base de preços do mês central do trimestre mais recente divulgado. Não aplicar novamente a deflação do crédito a essa série. O histórico é reconsultado integralmente para incorporar mudanças da base de preços e revisões. Estimativas amostrais não são registros do Caged; diferenças descritivas não representam testes de significância. Ver [Trabalho e renda](trabalho-renda.md) para conceitos, fontes, cobertura e limitações.
