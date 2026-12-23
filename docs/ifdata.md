# Instituições financeiras

Em [Instituições financeiras](https://lukasmonken.github.io/observatorio-credito-brasil/#ifdata), escolha a data-base e o tipo de consolidação. Busque a entidade por nome ou código IFData. **Comparar com** oferece apenas outras entidades do mesmo tipo presentes naquele trimestre.

Um conglomerado prudencial representa o grupo consolidado. Atribuir seus valores a cada instituição do grupo duplicaria os dados. O histórico segue o mesmo código e tipo até a data-base escolhida. A tabela e o CSV conservam o nome de cada época. Uma mudança na composição do grupo pode afetar a comparação ao longo do tempo.

Na tela, os conglomerados aparecem sem o sufixo “PRUDENCIAL”, que se repetia em todos os nomes. A busca, a tabela do histórico e o CSV usam o nome oficial.

## Capital desde março de 2015

O Banco Central passou a divulgar o capital de conglomerados prudenciais e instituições independentes nesse trimestre. O Observatório inicia a série aí para evitar misturá-la com a consolidação financeira anterior. [Metodologia do IFData](https://www.bcb.gov.br/conteudo/dadosabertos/BCBDesig/IFData%20-%20Esclarecimentos%20e%20Metodologia.pdf#page=1)

Os três índices relacionam diferentes medidas de capital aos ativos ponderados pelo risco (RWA). Por exemplo, um Índice de Basileia de 15% representa R$ 15 de Patrimônio de Referência (PR) por R$ 100 de RWA. A comparação é descritiva. O painel não avalia o cumprimento de mínimos regulatórios nem classifica a segurança das instituições.

| Indicador | Conta do relatório 5 do IFData | Unidade no CSV |
| --- | --- | --- |
| Índice de Basileia | 79664 | % |
| Índice de Capital Principal | 79659 | % |
| Índice de Capital Nível I | 79660 | % |
| Patrimônio de Referência para comparação com o RWA | 79649 | R$ |
| Ativos ponderados pelo risco | 79665 | R$ |

## Dados contábeis desde março de 2025

O módulo usa as contas do relatório **Resumo** (1) a partir do primeiro trimestre do novo padrão contábil Cosif. São elas o ativo total (140220), o patrimônio líquido (140246), a carteira de crédito (141873) e o lucro líquido (141870). As três primeiras mostram saldos na data-base. [Relatórios do Banco Central](https://www3.bcb.gov.br/ifdata/)

**O lucro líquido acumula o resultado desde o início do semestre.** Março cobre janeiro a março e junho cobre janeiro a junho. Setembro cobre julho a setembro e dezembro cobre julho a dezembro. Somar março a junho contaria o primeiro trimestre duas vezes. A tabela e o CSV indicam o período do lucro. [Nota 1 do relatório Resumo](https://www3.bcb.gov.br/ifdata/rest/relatorios2025a2030)

## Origem, unidades e atualização

- O coletor consulta `IfDataValores` na [API Olinda do BCB](https://olinda.bcb.gov.br/olinda/servico/IFDATA/versao/v1/documentacao) com `TipoInstituicao=1`. O nome e o tipo vêm do cadastro do trimestre, identificado por 1004 até junho de 2023 e 1009 desde setembro de 2023. O prefixo do código da entidade não determina o tipo. [Arquivo até 2024](https://www3.bcb.gov.br/ifdata/index2024.html) · [Portal desde 2025](https://www3.bcb.gov.br/ifdata/)
- O painel multiplica as razões da API por 100 para apresentar os índices em porcentagem. Exibe os valores monetários em milhões de reais e mantém os reais no CSV. As lacunas indicam ausência de dados. Zeros publicados permanecem zeros.
- O coletor elimina apenas repetições idênticas. Valores conflitantes para a mesma conta, entidade, relatório e data-base interrompem a atualização. Quando a divisão do PR pelo RWA diverge do índice de Basileia divulgado, o painel preserva o índice oficial e sinaliza a diferença.
- Os saldos de capital e os índices vêm do relatório 5. Se o PR ou a Basileia também informados no Resumo divergirem, o histórico e o CSV indicam a ressalva. Na conferência de setembro de 2026, os dois relatórios coincidiram para Itaú (`C0080099`) e Banco do Brasil (`C0080329`).
- Na primeira coleta, quatro registros de capital não tinham correspondência no cadastro prudencial da mesma data-base. Ficaram de fora `C0085692` em março de 2021, `03618104` em junho de 2021 e `08652872` e `04899135` em setembro de 2022. Novas divergências de cadastro interrompem a publicação para conferência.
- A atualização semanal revisita os cinco últimos trimestres publicados e inclui as novas referências com prazo vencido. Em abril, revalida a série completa. O comando `python scripts/update_ifdata.py --full` refaz a leitura integral sob demanda. Uma coleta sem mudanças mantém a data de obtenção da versão publicada.
- A data-base identifica o trimestre de referência. A coleta identifica quando o Observatório obteve a versão publicada. O [BCB](https://dadosabertos.bcb.gov.br/dataset/ifdata---dados-selecionados-de-instituies-financeiras) informa prazos de divulgação de 60 dias após março, junho e setembro e 90 dias após dezembro. Os dados podem ser revistos.
- O [fluxo de atualização do IFData](../.github/workflows/update-ifdata.yml) roda no GitHub Actions às quartas-feiras, com agendamento para 14h37 de Brasília, e também aceita execução manual na `main`. Mudanças passam pelos testes antes da publicação.

O [catálogo do Banco Central do Brasil](https://dadosabertos.bcb.gov.br/dataset/ifdata---dados-selecionados-de-instituies-financeiras) identifica a [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/) para os dados do IFData. Ao redistribuí-los, mantenha a atribuição ao BCB e consulte os termos da licença. O [aviso de direitos do código](../LICENSE) permanece separado.
