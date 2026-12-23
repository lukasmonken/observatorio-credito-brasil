"""Nomes e fórmulas das transformações, usados no site e nos arquivos exportados."""

METRIC_LABELS = {
    "business_days": "Dias úteis financeiros",
    "daily_average": "Média por dia útil",
    "qoq_pct": "Variação trimestral (%)",
    "sum12": "Acumulado em 12 meses",
    "sum_ytd": "Acumulado no ano",
    "original": "Valor original",
    "ma3": "Média móvel de 3 meses",
    "mom_pct": "Variação mensal (%)",
    "yoy_pct": "Variação em 12 meses (%)",
    "diff_pp": "Mudança mensal (p.p.)",
    "diff12_pp": "Mudança em 12 meses (p.p.)",
    "base100": "Índice base 100",
    "real": "Valor real (R$ milhões)",
    "real_yoy_pct": "Crescimento real em 12 meses (%)",
    "inflation_ytd": "Inflação acumulada no ano (%)",
    "inflation12": "Inflação acumulada em 12 meses (%)",
}

METRIC_FORMULAS = {
    "business_days": "Dias de segunda a sexta, excluídos os feriados nacionais do calendário financeiro da ANBIMA.",
    "daily_average": "Concessões do mês sem ajuste sazonal divididas pelos dias úteis financeiros da ANBIMA. O cálculo preserva outros efeitos sazonais.",
    "qoq_pct": "(xₜ / xₜ₋₁ trimestre − 1) × 100, com ajuste sazonal; denominador zero ou ausente gera ausência.",
    "sum12": "Soma dos 12 meses até a referência; exige todos os meses presentes.",
    "sum_ytd": "Soma de janeiro até a referência; exige todos os meses desde janeiro.",
            "original": "Valor da série após organização no calendário mensal.",
            "ma3": "(xₜ + xₜ₋₁ + xₜ₋₂) / 3; exige os três meses presentes.",
            "mom_pct": "(xₜ / xₜ₋₁ − 1) × 100; denominador zero ou ausente gera ausência.",
            "yoy_pct": "(xₜ / xₜ₋₁₂ − 1) × 100; compara com o mesmo mês ou trimestre do ano anterior, conforme a frequência.",
            "diff_pp": "xₜ − xₜ₋₁, em pontos percentuais.",
            "diff12_pp": "xₜ − xₜ₋₁₂, em pontos percentuais.",
            "base100": "100 × xₜ / primeiro valor válido. No explorador, a base é recalculada no intervalo selecionado; base zero gera ausência.",
            "real": "Nominalₜ × P_base / Pₜ, com índice de preços encadeado pelo IPCA.",
            "real_yoy_pct": "(realₜ / realₜ₋₁₂ − 1) × 100; crescimento descontada a inflação pelo IPCA.",
            "inflation_ytd": "[Produto dos fatores (1 + taxaₘ / 100), de janeiro ao mês de referência − 1] × 100; exige todos os meses desde janeiro.",
            "inflation12": "[Produto dos 12 fatores (1 + taxaₘ / 100) − 1] × 100; exige 12 meses presentes.",
        }
