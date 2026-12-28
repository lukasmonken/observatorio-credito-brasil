# Tesouro Direto

**Inflação → Tesouro Direto** mostra as taxas e os preços dos títulos à venda, com a taxa do mês anterior e de 12 meses antes. O histórico traz a taxa de compra ou o preço de venda no último dia de cada mês. **Calculadoras → Tesouro Direto até o vencimento** estima quanto cada título paga no fim.

## Fontes

- [Taxas e preços](https://www.tesourotransparente.gov.br/ckan/dataset/taxas-dos-titulos-ofertados-pelo-tesouro-direto): valores da manhã de cada dia útil.
- [Vendas](https://www.tesourotransparente.gov.br/ckan/dataset/vendas-do-tesouro-direto): indicam quais títulos estão à venda. Entram os vendidos em pelo menos um dos últimos cinco dias com registro.

O arquivo de preços inclui títulos que saíram de venda. Eles aparecem em **Todos**. O Tesouro Reserva é vendido, mas não tinha preço no arquivo em 28/12/2026. A tela cita títulos nessa situação.

## Simulação

Para um valor V e um prazo de t anos (dias corridos ÷ 365,25):

- **Prefixado:** V × 1.000 ÷ preço do título.
- **IPCA+:** V × (1 + taxa)^t × (1 + inflação informada)^t.
- **Selic:** V × (1 + taxa)^t × (1 + Selic informada)^t.
- **Imposto:** 22,5% do rendimento até 180 dias, 20% de 181 a 360, 17,5% de 361 a 720 e 15% acima de 720.
- **Custódia da B3:** 0,20% ao ano sobre o valor do título, somada mês a mês. No Tesouro Selic, os primeiros R$ 10 mil são isentos.

A Selic sugerida é a meta mais recente, e a inflação, o IPCA de 12 meses. As duas podem ser trocadas. Títulos com juros semestrais, Renda+ e Educa+ pagam em parcelas e ficam fora. A conta não inclui taxas da corretora nem venda antecipada.

O mercado conta dias úteis. Nos prefixados à venda em 23/12/2026, a contagem em dias corridos difere em até 1,5% do prazo. O prefixado não depende dela, porque usa o preço.

## Inflação implícita

É a inflação média que faria o prefixado render o mesmo que o IPCA+ de prazo parecido: (1 + taxa do prefixado) ÷ (1 + taxa do IPCA+) − 1. A comparação usa o título do mesmo tipo, com ou sem juros semestrais, e o vencimento mais próximo, com até um ano e meio de diferença. O IPCA+ usado pode já ter saído de venda. O número não é uma previsão, porque a taxa do prefixado também embute um prêmio de risco.

O gráfico mês a mês começa em janeiro de 2011. Em cada fim de mês, usa o prefixado sem juros semestrais de prazo mais próximo do escolhido (3 ou 5 anos) e o IPCA+ sem juros semestrais de vencimento mais próximo. Os dois precisam ter mais de um ano até o vencimento, porque perto do fim a taxa reflete poucos meses. O título usado muda com o tempo, e a tabela mostra qual foi. O arquivo guarda esses pares no campo `implied`, com os títulos que já venceram.

## Curva de juros

Mostra a taxa de compra de cada vencimento em três datas: a mais recente, o fim do mês anterior e o fim do mesmo mês do ano anterior. A curva usa um tipo de título por vez, inclusive os que já saíram de venda.

Só entram taxas com mais de um ano até o vencimento. Como o arquivo guarda apenas títulos que ainda não venceram, essa regra garante que a curva de 12 meses antes esteja completa.

**Juros embutidos em cada período** é a taxa por ano entre um vencimento e o seguinte: ((1 + taxa longa)^prazo longo ÷ (1 + taxa curta)^prazo curto)^(1 ÷ diferença de prazos) − 1, com prazos em dias corridos ÷ 365,25. Só vale para prefixados sem juros semestrais, que pagam tudo no fim. Em 23/12/2026, a conta com preços e dias úteis deu o mesmo resultado entre vencimentos: 13,40%, 13,91% e 14,19%.

A curva não é uma previsão, porque as taxas embutem prêmio de risco. Ela não pode ser incorporada em outros sites e fica fora da numeração dos gráficos incorporados, que identifica cada um pela posição.

## Renda mensal

**Inflação → Renda mensal**, também em **Calculadoras**, combina Educa+ (60 parcelas mensais) e Renda+ (240) para cobrir todos os anos escolhidos. Calcula quanto investir para uma renda ou a renda que um valor paga.

- **Parcela:** valor de referência ÷ número de parcelas. O valor de referência é R$ 1.000 em julho de 2000, corrigido pelo IPCA até o último mês publicado.
- **Imposto:** alíquota do prazo sobre o rendimento de cada parcela. O preço pago é dividido em partes iguais entre as parcelas, em valores da época. A inflação informada só entra aqui. É uma estimativa: a instituição financeira calcula o valor exato.
- **Quantidade:** renda desejada ÷ menor parcela líquida do título. Assim, nenhum mês fica abaixo do valor pedido.
- **Combinação mais barata:** menor valor investido entre todas as que cobrem o período. **Menos anos em dobro:** primeiro reduz os anos com mais de um título e os pagos depois do fim escolhido, e depois o valor.
- **Custódia:** quem não resgata antes é isento até 4 salários mínimos por mês no Educa+ e 6 no Renda+ ([Tesouro Direto](https://www.tesourodireto.com.br/como-investir/duvidas-frequentes/todas-as-duvidas)). Acima disso, a tela avisa, mas não desconta.

### Guardar por mês

Simula um depósito por mês, do mês da coleta até novembro do ano escolhido, com valor constante em dinheiro de hoje.

- **Preço de cada compra:** preço de hoje corrigido pela taxa do título, além da inflação. A conta supõe que as taxas não mudem.
- **Imposto:** cada depósito tem seu preço, seu prazo e sua alíquota.
- **Valor:** renda desejada ÷ menor parcela líquida que R$ 1 por mês compra.

Não é uma renda vitalícia: termina no último pagamento dos títulos à venda.

## Coleta

`python scripts/update_treasury_direct.py` baixa os dois arquivos, cerca de 22 MB, e grava `data/extensions/treasury_direct.json`. A coleta ocorre todo dia útil: `update-extensions.yml` às segundas, quartas e sextas e `update-quotes.yml` às terças e quintas. A publicação é recusada se faltar um dos três tipos principais, se o preço do prefixado não for compatível com a taxa (diferença acima de 3%), se os dois arquivos tiverem datas distantes ou se a data for anterior à publicada.

O código está em `web/src/treasury-direct.js`, `web/src/yield-curve.js`, `web/src/bonds.js`, `web/src/income.js` e `observatorio/treasury_direct.py`.
