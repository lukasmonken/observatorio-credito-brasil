import { finite, monthDate, monthNumber } from "./model.js";

export const measures = {
  ipca: { title: "IPCA acumulado", code: 433, unit: "%" },
  selic: { title: "Meta Selic no fim do mês", code: 432, unit: "% a.a." },
};
export const horizons = [1, 3, 6, 12];

function compound(values) {
  if (values.some(v => !finite(v) || v <= -100)) return null;
  if (values.length === 1) return values[0];
  return 100 * Math.expm1(values.reduce((total, v) => total + Math.log1p(v / 100), 0));
}

// Cada mês no eixo é o mês do resultado. A única pesquisa admissível está
// exatamente N meses antes. Um dado ausente não pode deslocar a comparação.
export function focusResults(surveys, observations, indicator, horizon) {
  if (!Object.hasOwn(measures, indicator) || !horizons.includes(horizon)) return [];
  const { code } = measures[indicator];
  const observed = new Map(observations.filter(r => r.code === code).map(r => [r.date, r.original]));
  const rows = [];
  for (const survey of surveys) {
    const start = monthNumber(survey.survey_date) + 1;
    if (survey.window_start !== monthDate(start)) continue;
    const end = start + horizon - 1;
    const date = monthDate(end);
    let forecast, actual, estimated_calendar;
    if (indicator === "ipca") {
      const months = Array.from({ length: horizon }, (_, i) => monthDate(start + i));
      const prices = months.map((_, i) => survey.prices?.[i]);
      forecast = compound(prices);
      actual = compound(months.map(m => observed.get(m)));
    } else {
      // A taxa anualizada no fechamento não é o rendimento acumulado no período.
      [forecast, estimated_calendar] = survey.closing_targets?.[horizon - 1] || [];
      actual = observed.get(date);
    }
    if (!finite(forecast) || !finite(actual)) continue;
    rows.push({
      date, survey_date: survey.survey_date, window_start: survey.window_start,
      window_end: new Date(Date.parse(monthDate(end + 1)) - 86400000).toISOString().slice(0, 10),
      forecast, actual, surprise_pp: actual - forecast, estimated_calendar,
    });
  }
  return rows;
}

export function forecastErrors(rows) {
  if (!rows.length) return null;
  return {
    mean: rows.reduce((sum, r) => sum + r.surprise_pp, 0) / rows.length,
    absolute: rows.reduce((sum, r) => sum + Math.abs(r.surprise_pp), 0) / rows.length,
  };
}
