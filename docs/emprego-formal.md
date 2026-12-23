# Emprego com carteira

Em **Trabalho e renda → Emprego com carteira**, escolha o mês de referência. O painel mostra o saldo de vagas no mês, no ano e em 12 meses, e o total de empregos por setor. O CSV traz todos os setores desde janeiro de 2020.

## Fonte e cálculo

O Novo Caged é do Ministério do Trabalho e Emprego. O site usa o total de empregos no fim de cada mês, distribuído pelo Banco Central nas séries SGS 28763 a 28783, sem ajuste sazonal. As séries 28768 e 28769 ficam fora porque já compõem a 28767.

O saldo é a diferença entre os totais de dois meses. Em 23 de dezembro de 2026, o cálculo reproduziu a divulgação de outubro de 2026: 3.271 vagas no mês, 1.263.935 no ano e 48.374.598 empregos. Os cinco grandes setores também conferiram.

A fonte não separa admissões e desligamentos.

## Como interpretar

- Os meses têm padrão próprio. Dezembro costuma ter saldo negativo. Compare com o mesmo mês do ano anterior ou use 12 meses.
- Os meses anteriores são revisados quando as empresas enviam informações fora do prazo. O saldo pode diferir do valor anunciado na divulgação.
- O histórico começa em janeiro de 2020, com o Novo Caged. Os dados anteriores usam outra forma de coleta.
- O Novo Caged cobre só o emprego com carteira. A desocupação e a renda vêm da PNAD Contínua do IBGE, que inclui o trabalho informal.
- As atividades de serviços da fonte não somam o setor inteiro. Alguns empregos também não têm setor identificado.

## Atualização

`python scripts/update_jobs.py` grava `data/extensions/jobs.json`. A rotina `update-extensions.yml` executa a coleta às segundas, quartas e sextas. A coleta exige os mesmos meses em todas as séries e confere se os setores somam o total. Em caso de falha, o site mantém a última versão válida.
