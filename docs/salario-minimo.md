# Salário mínimo e poder de compra

Em **Trabalho e renda → Salário mínimo**, escolha o período e o índice a descontar. O painel mostra o valor atual, o ganho acima dos preços, quanto o salário seria se só seguisse a inflação e a lista de reajustes desde 2000.

## Cálculo

- **Salário:** série 1619 do Banco Central, valor nacional sem descontos.
- **Preços:** INPC (188), IPCA (433) ou Alimentação e bebidas do IPCA (1635, desde 2010).
- Cada valor é corrigido pelos preços do fim do mês anterior ao do salário, quando ele começou a valer.
- **Reajustes:** o aumento é comparado com a inflação desde o reajuste anterior, até o mês antes do novo.
- Ganho real = (1 + aumento) ÷ (1 + inflação) − 1.

O mês final avança quando o Banco Central publica o salário do mês e o IBGE publica a inflação do mês anterior. Em janeiro, o novo salário entra na tela depois do INPC de dezembro, perto do dia 10.

## Conferência

Em janeiro de 2026, o salário passou de R$ 1.518 para R$ 1.621, alta de 6,79%. O INPC de 2025 foi de 3,90%. O ganho real é de 2,78%. O teste está em `web/tests/wage-movers.test.mjs`.

## Limites

Pisos estaduais e de categorias não entram. A inflação é a média do país.
