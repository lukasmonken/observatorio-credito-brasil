import { rollingWindows } from "./model.js";
import { defaultOverviewCode, overviewIndicators } from "./panorama.js";
// Only public, supported controls are serialized. No arbitrary application state.
const periods = (prefix) => [prefix + "start", prefix + "end"];
// Campos de cada calculadora. Valem na página do assunto e na página Calculadoras.
export const toolKeys = {
  loan: ["loan-value", "loan-type", "loan-months", "loan-rate", "loan-bank"],
  prepay: ["prepay-payment", "prepay-rate", "prepay-left", "prepay-count"],
  home: ["home-price", "home-down", "home-rent", "home-city", "home-years", "home-system", "home-product", "home-rate", "home-horizon", "home-inflation", "home-growth", "home-invest", "home-tr", "home-costs", "home-upkeep", "home-fees"],
  work: ["work-salary", "work-benefits", "work-value", "work-type", "work-days", "work-costs", "work-tenure"],
  calculator: ["calculator-value", "calculator-index", ...periods("calculator")],
  savings: ["savings-value", "savings-share", ...periods("savings")],
  goal: ["goal-value", "goal-months", "goal-initial", "goal-share", "goal-prices"],
  debt: ["debt-type", "debt-value", "debt-payment", "debt-rate"],
  switch: ["switch-payment", "switch-left", "switch-rate", "switch-type", "switch-offer", "switch-costs"],
  exchange: ["fx-value", "fx-from", "fx-to", "fx-date", "fx-window"],
  rent: ["rent-value", "rent-index", "rent-month", "rent-asked"],
  salary: ["salary-before", "salary-now", "salary-index", ...periods("salary")],
  basket: ["basket-food", "basket-housing", "basket-goods", "basket-clothes", "basket-transport", "basket-health", "basket-personal", "basket-school", "basket-phone", "basket-window"],
  cash: ["cash-price", "cash-total", "cash-count", "cash-first", "cash-share"],
  income: ["income-mode", "income-value", "income-stop", "income-from", "income-until", "income-plan", "income-age", "income-ipca"],
  bonds: ["bonds-value", "bonds-title", "bonds-selic", "bonds-ipca"],
  reserve: ["reserve-spend", "reserve-cover", "reserve-initial", "reserve-deposit", "reserve-share"],
};
export const pageKeys = {
  overview: ["panorama-code", "overview-window"],
  ifdata: ["ifdata-view", "fees-bank", "fees-other", "fees-service", "fees-kind", "rates-segment", "rates-product", "rates-bank", "rates-period", "rates-month", ...toolKeys.loan, ...toolKeys.debt, ...toolKeys.switch, ...toolKeys.prepay, "ifdata-date", "ifdata-kind", "ifdata-code", "ifdata-compare", "ifdata-metric"],
  fiscal: ["fiscal-view", "fiscal-code", "fiscal-metric", "fiscal-reference", ...periods("fiscal"),
    "accounts-date", "accounts-period", "accounts-price", "accounts-open", "treasury-period", "treasury-reference", "treasury-chart", ...periods("treasury")],
  activity: ["activity-view", "housing-topic", "housing-segment", "housing-city", "housing-region", "housing-metric", "housing-window", "pix-date", "pix-metric", "pix-state", "pix-other", "pix-local", ...toolKeys.home, ...toolKeys.rent, "activity-code", "activity-metric", "activity-quarter", ...periods("activity")],
  external: ["external-view", ...toolKeys.exchange, "comex-country", "comex-product", "comex-reference", "comex-rank", "external-code", "external-metric", "external-reference", ...periods("external")],
  labor: ["labor-view", "wage-index", ...periods("wage"), ...toolKeys.work, ...toolKeys.salary, "jobs-date", "jobs-sector", "jobs-metric", "informal-date", "informal-metric", "informal-quarter", "informal-place", "regional-quarter", "regional-level", "labor-reference", "labor-code", "labor-metric", ...periods("labor")],
  composition: ["composition-view", "detail-segment", "detail-metric", "detail-date", "detail-modality", "states-segment", "states-date", "states-place", "states-metric", "sector-date", "sector-group", "sector-item", "sector-metric", "composition-segment", "composition-month", "composition-metric", "composition-PF", "composition-PJ", ...periods("composition")],
  inflation: ["inflation-view", "movers-scope", "movers-metric", "movers-index", "movers-date", "movers-common", "movers-item", "direct-scope", "direct-group", "direct-title", "direct-metric", "direct-term", "direct-curve", ...toolKeys.income, ...toolKeys.calculator, ...toolKeys.savings, ...toolKeys.goal, ...toolKeys.basket, "ibge-index", "ibge-location", "ibge-level", "ibge-category", "ibge-month", "ibge-metric", "inflation-codes", "inflation-groups", "inflation-metric", "inflation-group-month", ...periods("inflation")],
  credit: ["segment", "credit-view", "credit-Total", "credit-PF", "credit-PJ", ...periods("credit"),
    "concessions-reference", "concessions-chart", ...periods("concessions"),
    "focus-reference", "focus-baseline", "focus-chart", ...periods("focus"),
    "actual-indicator", "actual-horizon", ...periods("actual")],
  comparison: ["comparison-view", "portrait-state", "portrait-metric", "compare-a", "compare-b", "compare-quarter", "gdp-state", "gdp-year", "gdp-metric", "gdp-other", "retail-state", "retail-date", "retail-metric", "retail-other", "world-indicator", "world-date", "world-group", "world-a", "world-b", "comparison-codes", ...periods("comparison"),
    "period-a", "period-b", ...periods("period-a-"), ...periods("period-b-"), "period-view", "period-code", "period-window",
    "money-code", "money-metric", ...periods("money")],
  family: ["family-view", "pressure-date", ...periods("family")],
  explorer: ["explorer-code", "explorer-metric", "explorer-window", ...periods("explorer")],
  relations: ["relation-x", "relation-y", "relation-xm", "relation-ym", "lag", "relation-window", ...periods("relations")],
  revisions: ["revision-codes", "revision-types", "revision-start", "revision-end", "compare-initial", "compare-final"],
  dictionary: ["dictionary-search", "dictionary-code"],
  quality: ["quality-view"],
  calendar: ["calendar-topic", "calendar-window"],
  calculators: ["calculators-view", ...Object.values(toolKeys).flat()],
  bulletin: ["bulletin-view", "bulletin-month", "bulletin-inflation", "bulletin-activity", "bulletin-credit", "bulletin-labor", "bulletin-external", "bulletin-fiscal"],
};
const arrays = new Set(["composition-PF", "composition-PJ", "inflation-codes", "inflation-groups", "credit-Total", "credit-PF", "credit-PJ", "comparison-codes", "revision-codes", "revision-types"]);
function valid(key, value) {
  if (arrays.has(key)) {
    if (!Array.isArray(value) || value.length > 100) return undefined;
    if (!value.every((v) => typeof v === "string" && /^[a-z0-9_]{1,40}$/.test(v))) return undefined;
    return [...new Set(value)];
  }
  if (key === "lag") return Number.isInteger(value) && value >= 0 && value <= 24 ? value : undefined;
  if (key === "panorama-code") return overviewIndicators.some(item => String(item.code) === value) ? value : undefined;
  if (key === "overview-window" || key === "explorer-window")
    return ["1", "5", "10", "all"].includes(value) ? value : undefined;
  if (key === "comparison-view") return ["base", "periods", "money", "states", "portrait", "gdp", "retail", "world"].includes(value) ? value : undefined;
  if (key === "period-view") return ["pair", "governments", "crises"].includes(value) ? value : undefined;
  if (key === "relation-window") return rollingWindows.some(m => String(m) === value) ? value : undefined;
  if (key === "quality-view") return value === "indicators" ? value : undefined;
  if (typeof value !== "string" || value.length > 200) return undefined;
  if (key === "accounts-open") return /^\d{1,2}(\.\d{1,2}){0,6}$/.test(value) ? value : undefined;
  if (key === "calculators-view") return Object.hasOwn(toolKeys, value) ? value : undefined;
  if (["loan-rate", "prepay-rate", "home-rate", "home-inflation", "home-invest", "home-tr", "home-costs", "home-upkeep", "debt-rate", "switch-rate", "switch-offer", "bonds-selic", "bonds-ipca", "income-ipca"].includes(key)) return /^[\d.,%\s]{0,8}$/.test(value) ? value : undefined;
  if (["calculator-value", "loan-value", "savings-value", "prepay-payment", "goal-value", "goal-initial", "home-price", "home-down", "home-rent", "home-fees", "work-salary", "work-benefits", "work-value", "work-costs",
    "debt-value", "debt-payment", "switch-payment", "switch-costs", "rent-value", "rent-asked", "fx-value", "salary-before", "salary-now",
    "cash-price", "cash-total", "bonds-value", "income-value", "reserve-spend", "reserve-initial", "reserve-deposit"].includes(key)) return /^[\d.,]{1,20}$/.test(value) ? value : undefined;
  if (key === "rates-period") return ["week", "current", "1", "2", "3", "6", "12", "month"].includes(value) ? value : undefined;
  if (key === "rates-month") return /^20\d{2}-(0[1-9]|1[0-2])-01$/.test(value) ? value : undefined;
  if (key === "movers-item") return /^[\p{L}\d\s()/,.-]{1,60}$/u.test(value) ? value : undefined;
  // Um grupo sem gasto fica em branco, e o link precisa manter isso.
  if (key.startsWith("basket-")) return /^[\d.,]{0,20}$/.test(value) ? value : undefined;
  if (key === "income-age") return /^\d{0,3}$/.test(value) ? value : undefined;
  if (["prepay-left", "prepay-count", "switch-left", "cash-count"].includes(key)) return /^\d{1,3}$/.test(value) ? value : undefined;
  if (key === "ifdata-date") return /^20\d{2}-(03|06|09|12)-01$/.test(value) ? value : undefined;
  if (key === "ifdata-kind") return ["group", "independent"].includes(value) ? value : undefined;
  if (key === "ifdata-code" || key === "ifdata-compare") return /^(C\d{7}|\d{8})$/.test(value) ? value : undefined;
  if (key === "ifdata-metric")
    return ["basel", "cet1", "tier1", "pr", "rwa", "assets", "equity", "loans"].includes(value) ? value : undefined;
  if (key === "fx-date" || key.endsWith("start") || key.endsWith("end")) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
    const date = new Date(value);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return undefined;
  }
  return value;
}
function canonicalPage(route) {
  // Links antigos do Panorama preservam a seleção no resumo unificado.
  if (route === "panorama") return "overview";
  return Object.hasOwn(pageKeys, route) ? route : null;
}
export function readShare(hash) {
  const [route, query = ""] = hash.replace(/^#/, "").split("?");
  const page = canonicalPage(route);
  const state = {};
  if (!page) return { page: "overview", state };
  if (query.length > 16000) return { page, state };
  const params = new URLSearchParams(query);
  if (params.get("v") !== "1") return { page, state };
  for (const key of pageKeys[page]) {
    if (!params.has(key)) continue;
    try {
      const raw = params.get(key);
      const value = valid(key, arrays.has(key) || key === "lag" ? JSON.parse(raw) : raw);
      if (value !== undefined) state[key] = value;
    } catch { /* Invalid individual parameters fall back to the control default. */ }
  }
  return { page, state };
}
export function shareHash(route, state) {
  const page = canonicalPage(route);
  if (!page) return "#overview";
  const params = new URLSearchParams({ v: "1" });
  // O link de uma calculadora leva só os campos dela.
  const tool = page === "calculators" ? valid("calculators-view", state["calculators-view"]) : undefined;
  const keys = page !== "calculators" ? pageKeys[page] : tool ? ["calculators-view", ...toolKeys[tool]] : [];
  for (const key of keys) {
    const value = valid(key, state[key]);
    if (key === "panorama-code" && value === String(defaultOverviewCode)) continue;
    if ((key === "overview-window" || key === "explorer-window") && value === "10") continue;
    if (value !== undefined) params.set(key, arrays.has(key) ? JSON.stringify(value) : String(value));
  }
  return "#" + page + (params.size > 1 ? "?" + params.toString() : "");
}
