# Governos e períodos

Em [Comparações → Governos e períodos](https://lukasmonken.github.io/observatorio-credito-brasil/#comparison?v=1&comparison-view=periods), escolha um indicador e dois intervalos. Cada intervalo pode ser um governo ou uma seleção de meses. O gráfico alinha os pontos pela ordem de cada observação no período. Passe o cursor sobre os pontos ou abra a tabela para consultar as datas civis.

## Todos os governos e recessões

O campo **Mostrar** troca a comparação de dois períodos por uma lista com todos os governos ou todas as recessões da base. As regras são as mesmas para todos:

- ordem de data, sem classificação, sem destaque e sem cor por governo;
- os mesmos 12 indicadores e só meses inteiros;
- inflação, PIB e IBC-Br: acumulado do período e média equivalente em 12 meses, `(1 + acumulado) ^ (12 ÷ meses) − 1`. Com menos de 12 meses, não há taxa por ano;
- demais indicadores: valor no início, no fim e média simples;
- se faltar um mês, o valor fica vazio e a tela informa quando a série começa. Em um mandato que acabou de começar, a tela informa que o indicador ainda não tem dados suficientes.

O gráfico mostra a série inteira, com linhas nas datas de troca ou faixas nas recessões. As recessões vêm do [CODACE](https://portalibre.fgv.br/codace): 2º trimestre de 2014 ao 4º de 2016, e 1º e 2º trimestres de 2020. Uma recessão nova precisa ser incluída em `web/src/credit-context.js`, porque o comitê divulga as datas em comunicados. As datas de posse estão em `web/src/all-periods.js`.

| Governo | Início | Fim |
| --- | --- | --- |
| Dilma I | 01/01/2011 | 01/01/2015 |
| Dilma II | 01/01/2015 | 12/05/2016, afastamento. [Perda do mandato em 31/08/2016](https://www12.senado.leg.br/noticias/materias/2016/08/31/dilma-rousseff-perde-o-mandato-e-temer-e-confirmado-presidente) |
| Temer | 12/05/2016, interino até 31/08/2016 | 01/01/2019 |
| Bolsonaro | 01/01/2019 | 01/01/2023 |
| Lula III | 01/01/2023 | 05/01/2027 |

## Como ler a comparação

**Mesma duração desde o início** limita ambos os recortes ao número de referências do menor período disponível. Por exemplo, os 16 meses de Dilma II podem ser comparados com os primeiros 16 meses de Temer, de junho de 2016 a setembro de 2017. **Todo o período disponível** preserva as duas durações. Os cartões mostram as datas efetivas. O painel avisa quando faltam divulgações no fim de uma série ou quando os recortes se sobrepõem.

A diferença usa B menos A antes do arredondamento. Para taxas e crescimentos, a unidade é o ponto percentual. Para o dólar, a unidade é R$/US$. O painel omite a diferença se as janelas efetivas tiverem durações distintas ou se os valores de inadimplência PF envolverem os dois lados da [mudança contábil de janeiro de 2025](https://www.bcb.gov.br/content/ri/relatorioinflacao/202509/rpm202509b6p.pdf). Uma referência ausente dentro da janela impede o cálculo.

Os resultados descrevem a economia nos meses selecionados. Políticas anteriores, fatores externos e a sazonalidade também podem afetá-los. A diferença isolada não identifica o impacto de um governo.

## Indicadores do catálogo

| Indicador | Código BCB/SGS | Cálculo do cartão |
| --- | --- | --- |
| IPCA, INPC e IGP-M | 433, 188, 189 | Multiplicação dos fatores mensais (1 + taxa/100), do primeiro mês ao último. Subtrai-se um do produto e multiplica-se por 100. |
| Selic | 432 | Média simples das metas no fechamento de cada mês. |
| Dólar | 3698 | Média simples das cotações médias mensais. |
| PIB | 22109 | Variação do índice de volume com ajuste sazonal desde o trimestre anterior ao primeiro trimestre civil completo. Trimestres incompletos ficam de fora. |
| IBC-Br | 24364 | Variação do índice dessazonalizado desde o mês anterior ao início da janela. |
| Desocupação | 24369 | Taxa do último trimestre móvel inteiramente contido na janela. Os pontos consecutivos compartilham dois meses. |
| Dívida bruta, dívida líquida e crédito em relação ao PIB | 13762, 4513, 20622 | Percentual da última referência da janela. |
| Inadimplência PF | 21084 | Taxa da última referência da janela. |

O PIB e o IBC-Br exigem a base anterior. Cada ponto de crescimento utiliza a mesma base. No gráfico de inflação, cada ponto mostra o acumulado até o mês indicado. Nos demais gráficos, cada ponto mostra a observação original. O CSV preserva os valores originais e comparados, a posição de cada referência, as janelas solicitadas e efetivas, a base quando aplicável, a fonte e a identificação da coleta.

## Critério dos recortes presidenciais

A convenção do Observatório usa meses civis inteiros de exercício. A [Casa Civil](https://www.gov.br/casacivil/pt-br/acesso-a-informacao/receitas-e-despesas/acervos-de-mandatos-presidenciais-encerrados) registra as datas formais dos mandatos encerrados. O [Senado](https://www12.senado.leg.br/noticias/materias/2016/08/31/a-trajetoria-politica-do-novo-presidente) registra o início do exercício interino de Michel Temer em 12 de maio de 2016. Por isso, maio de 2016 fica disponível somente nas datas personalizadas. O recorte de Temer inclui a interinidade a partir de junho.

| Recorte | Meses |
| --- | --- |
| Dilma I | Janeiro de 2011 a dezembro de 2014 |
| [Dilma II](https://www12.senado.leg.br/noticias/materias/2015/01/01/dilma-e-empossada-para-o-segundo-mandato) | Janeiro de 2015 a abril de 2016 |
| Temer | Junho de 2016 a dezembro de 2018 |
| Bolsonaro | Janeiro de 2019 a dezembro de 2022 |
| [Lula III](https://atom-museurepublica.museus.gov.br/index.php/luiz-inacio-lula-da-silva) | Janeiro de 2023 a dezembro de 2026, limitado aos dados disponíveis |
| Mandato iniciado em 2027 | A partir de janeiro de 2027, sem mês final |

O mandato que começa em 5 de janeiro de 2027 conta a partir de janeiro, embora os quatro primeiros dias sejam do mandato anterior. Ele entra na lista quando a base recebe o primeiro mês do ano. Até ter um fim, o recorte vai até o mês mais recente da base. O nome não identifica o governante.

O [artigo 4º da Emenda Constitucional nº 111](https://planalto.gov.br/ccivil_03/constituicao/emendas/emc/emc111.htm) situa a transição seguinte em 5 de janeiro de 2027. Os dados do catálogo são atualizados pelas coletas existentes. Os intervalos de governo estão definidos em [periods.js](../web/src/periods.js). A opção de meses personalizados acompanha novas observações automaticamente.
