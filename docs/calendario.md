# Calendário de divulgações

Em **Economia → Calendário**, a lista mostra quando saem os próximos dados que o site acompanha. É possível filtrar por assunto e período, baixar um CSV ou adicionar as datas à agenda do celular ou do computador (arquivo ICS). A Visão geral mostra as seis próximas divulgações.

O arquivo ICS é uma cópia das datas no momento do download. Ele não se atualiza sozinho.

## Fontes

- **Banco Central:** crédito, contas públicas, setor externo e IBC-Br, pela agenda oficial lida na coleta diária. A agenda informa só o dia. O mês do dado segue o intervalo usual: um mês antes para os três primeiros e dois para o IBC-Br.
- **Copom:** segundo dia de cada reunião, pela coleta do Focus. Reuniões com data estimada não aparecem.
- **IBGE:** IPCA e INPC, IPCA-15, PNAD Contínua mensal e trimestral, PIB, indústria, comércio e serviços, pela [API de calendário](https://servicodados.ibge.gov.br/api/docs/calendario). O IBGE informa o período do dado. A agenda costuma cobrir só os próximos meses.

Novo Caged, Tesouro Nacional e FGV ficam fora, porque não fazem parte dessas agendas.

Uma divulgação sai da lista quando o dado entra na base ou quando a data passa. As datas podem mudar na fonte.

## Atualização

`python scripts/update_ibge_calendar.py` grava `data/extensions/ibge_calendar.json`, do início do mês anterior até 13 meses à frente. A rotina `update-extensions.yml` executa a coleta às segundas, quartas e sextas. A coleta exige as seis pesquisas mensais e recusa datas incompatíveis com o período do dado. Em caso de falha, o site mantém a última versão válida. A vigilância avisa se a data mais distante ficar mais de 10 dias no passado.
