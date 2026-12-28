// Peças comuns das calculadoras: campos, gráfico, painel técnico e CSV.
import { parseMoney } from "./calculator.js";
import { colors } from "./model.js";

export const terms = n => n + (n === 1 ? " mês" : " meses");
export const span = n => n < 24 ? terms(n) : Math.floor(n / 12) + " anos" + (n % 12 ? " e " + terms(n % 12) : "");
// Campo vazio ou zero vale zero. Texto que não é valor continua recusado.
export const amount = text => /^0*([.,]0*)?$/.test(String(text ?? "").trim()) ? 0 : parseMoney(text);

// Paga uma dívida mês a mês. `rate` recebe o número do mês. `cap` limita a soma dos juros.
export function payOff(value, rate, payment, { cap = Infinity, limit = 600 } = {}) {
  let balance = value, interest = 0;
  const rows = [{ n: 0, balance, interest, paid: 0 }];
  let paid = 0;
  for (let n = 1; n <= limit && balance > 0.005; n++) {
    const charge = Math.min(balance * rate(n) / 100, cap - interest), part = Math.min(payment, balance + charge);
    interest += charge;
    paid += part;
    balance += charge - part;
    rows.push({ n, balance: Math.max(0, balance), interest, paid });
  }
  return { rows, interest, paid, months: balance > 0.005 ? null : rows.length - 1 };
}

export function toolKit({ main, el, note, textInput, details, download, message, charts, number }) {
  return {
    money: v => "R$\u00a0" + number(v),
    typed(key, label, initial) {
      const field = textInput(key, label, initial);
      Object.assign(field.querySelector("input"), { inputMode: "decimal", autocomplete: "off", maxLength: 20 });
      return field;
    },
    stop: text => void main.append(message(text, "alert")),
    // `lines` são [nome, campo]; `rows` traz `date` e, fora do calendário, `reference_period`.
    plot({ title, period, caption, lines, rows, unit = "R$", source, more, ...options }) {
      const box = el("div", { class: "chart", role: "group", "aria-label": title + " · " + period });
      main.append(el("section", { class: "chart-wrap" }, el("h3", {}, title), box, note(caption), more));
      charts().then(c => c.drawLines(box, lines.map(([name, metric], i) => ({ name, color: colors[i], unit, metric, rows })), [unit], {
        title, source, period, ...options,
      })).catch(() => {
        if (box.isConnected) box.replaceChildren(message("O gráfico não carregou. Consulte os números em tabela.", "error"));
      });
    },
    finish(file, headers, rows, ...notes) {
      const panel = details("Detalhes técnicos", ...notes.map(item => typeof item === "string" ? note(item) : item));
      panel.className = "technical-details";
      main.append(download("Baixar simulação · CSV", rows, file + ".csv", undefined, key => headers[key]), panel);
    },
    links: (...items) => el("div", { class: "actions" }, items.map(([text, href]) => el("a", { href, target: "_blank", rel: "noopener" }, text))),
  };
}
