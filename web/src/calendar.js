import { allReleases, dataText, referenceText } from "./releases.js";
import { monthDate, monthNumber } from "./model.js";

const topics = [["", "Todos"], ["inflation", "Inflação"], ["copom", "Juros · Copom"], ["activity", "PIB e atividade"],
  ["labor", "Trabalho e renda"], ["credit", "Crédito"], ["external", "Setor externo"], ["fiscal", "Contas públicas"]];
const day = date => date.split("-").reverse().join("/");
const weekday = date => new Date(date + "T12:00:00Z").toLocaleDateString("pt-BR", { weekday: "long", timeZone: "UTC" });
const heading = date => {
  const text = new Date(date + "T12:00:00Z").toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
  return text[0].toUpperCase() + text.slice(1);
};

// Arquivo de agenda (RFC 5545), com eventos de dia inteiro. Linhas longas são quebradas em até 75 bytes.
export function toICS(items, stamp, about) {
  const clean = text => text.replace(/[\\;,]/g, "\\$&").replace(/\n/g, "\\n");
  const fold = line => {
    const parts = [""];
    let size = 0;
    for (const char of line) {
      const bytes = new TextEncoder().encode(char).length;
      if (size + bytes > 74) { parts.push(" "); size = 1; }
      parts[parts.length - 1] += char;
      size += bytes;
    }
    return parts.join("\r\n");
  };
  const compact = date => date.replaceAll("-", "");
  const after = date => new Date(Date.parse(date) + 864e5).toISOString().slice(0, 10);
  const events = items.flatMap(item => ["BEGIN:VEVENT",
    "UID:" + compact(item.date) + "-" + item.name.normalize("NFD").replace(/[^a-zA-Z0-9]/g, "").toLowerCase() + "@observatorio-credito-brasil",
    "DTSTAMP:" + stamp, "DTSTART;VALUE=DATE:" + compact(item.date), "DTEND;VALUE=DATE:" + compact(after(item.date)),
    "SUMMARY:" + clean(item.name), "DESCRIPTION:" + clean([item.text, about(item), item.source].filter(Boolean).join(" · ")),
    "TRANSP:TRANSPARENT", "END:VEVENT"]);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Observatorio Economico do Brasil//Calendario//PT", "CALSCALE:GREGORIAN",
    ...events, "END:VCALENDAR", ""].map(fold).join("\r\n");
}

export function renderCalendar(main, data, { el, select, state, note, message, download, save, details, month, shareHash, today }) {
  main.append(el("div", { class: "filters" }, select("calendar-topic", "Assunto", topics, ""),
    select("calendar-window", "Período", [["3", "Próximos 3 meses"], ["6", "Próximos 6 meses"], ["12", "Próximos 12 meses"]], "3")));
  const topic = state["calendar-topic"], end = monthDate(monthNumber(today) + Number(state["calendar-window"])).slice(0, 8) + today.slice(8);
  const items = allReleases(data, today).filter(item => (!topic || item.topic === topic) && item.date <= end);
  const reference = item => referenceText(item, month), about = item => dataText(item, month);
  if (!items.length) main.append(message("As fontes ainda não informaram datas para esta seleção. Escolha outro assunto ou um período maior."));
  for (const start of new Set(items.map(item => item.date.slice(0, 7)))) {
    main.append(el("h3", {}, heading(start + "-01")), el("ul", { class: "release-list calendar-list" },
      items.filter(item => item.date.startsWith(start)).map(item => el("li", {},
        el("time", { datetime: item.date }, item.date === today ? "Hoje" : day(item.date), el("span", {}, weekday(item.date))),
        el("div", {}, el("a", { href: shareHash(item.page, {}) }, item.name),
          el("p", {}, [item.text, about(item), item.source].filter(Boolean).join(" · ")))))));
  }
  main.append(note("As datas vêm das agendas oficiais e podem mudar. O IBGE costuma informar só os próximos meses. O site incorpora os números na coleta diária, prevista para as 19h17 de Brasília."));
  const headers = { date: "Data", release: "Divulgação", description: "Descrição", reference: "Período do dado", source: "Fonte" };
  const panel = details("Detalhes técnicos",
    note("Uma divulgação sai da lista quando o dado entra na base do site ou quando a data passa."),
    note("A agenda do Banco Central informa só o dia. O mês do dado segue o intervalo usual: um mês antes da divulgação para crédito, contas públicas e setor externo, e dois para o IBC-Br. O IBGE informa o período do dado."),
    note("A decisão do Copom sai no segundo dia da reunião. Reuniões sem data oficial não aparecem."),
    note("O calendário cobre só divulgações do Banco Central e do IBGE. Novo Caged, Tesouro Nacional e FGV ficam fora."),
    el("div", { class: "actions" },
      el("a", { href: "https://www.bcb.gov.br/estatisticas/notas_calendario", target: "_blank", rel: "noopener" }, "Agenda do Banco Central"),
      el("a", { href: "https://www.ibge.gov.br/agendaibge", target: "_blank", rel: "noopener" }, "Agenda do IBGE")));
  panel.className = "technical-details";
  if (items.length) main.append(el("div", { class: "actions" },
    el("button", { type: "button", onclick: () => save(toICS(items, new Date().toISOString().replace(/[-:]|\.\d+/g, ""), about),
      "calendario-economico.ics", "text/calendar;charset=utf-8") }, "Adicionar à minha agenda · ICS"),
    download("Baixar calendário · CSV", items.map(item => ({ date: item.date, release: item.name, description: item.text,
      reference: reference(item), source: item.source })), "calendario-economico.csv", undefined, key => headers[key])));
  main.append(panel);
}
