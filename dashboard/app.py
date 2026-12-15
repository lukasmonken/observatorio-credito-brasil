from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import json
import logging
from datetime import datetime
from zoneinfo import ZoneInfo
import pandas as pd
import plotly.express as px
import plotly.graph_objects as go
from plotly.subplots import make_subplots
from html import escape
import streamlit as st
from observatorio.csv_export import build_csv
from observatorio.chart_export import exportable_chart
from observatorio.composition import composition_rows
from observatorio.labor import labor_period, labor_export
from observatorio.config import ROOT
from observatorio.inflation_detail import TABLES as INFLATION_TABLES, load_detail, location_label
from observatorio.bulletin import build_bulletin
from observatorio.excel import METRIC_FORMULAS as formulas, METRIC_LABELS as labels, build_excel
from observatorio.monitoring import collection_health, read_status, source_freshness
from observatorio.revisions import EVENT_LABELS, compare_collections, latest_changes, read_history
from observatorio.snapshot import load_snapshot
from observatorio.transform import lag_pairs, compare_base100

st.set_page_config(page_title="Observatório Econômico | Brasil", layout="wide")
st.markdown(
    "<style>" + (Path(__file__).with_name("styles.css")).read_text() + "</style>",
    unsafe_allow_html=True,
)
st.title("Observatório Econômico do Brasil")
st.caption("Dados oficiais para acompanhar a economia brasileira")

ACCENT = "#285c50"
SERIES_COLORS = [ACCENT, "#526f9d", "#a16b36", "#805b83", "#637445", "#9b5555"]


@st.cache_data(ttl=3600, max_entries=6)
def cached_inflation_detail(table, modified):
    return load_detail(ROOT, table)


def number(value, decimals=2, signed=False):
    return (
        format(value, f"{'+' if signed else ''},.{decimals}f")
        .replace(",", "_")
        .replace(".", ",")
        .replace("_", ".")
    )


def style_chart(fig, height=340):
    fig.update_layout(
        template="plotly_white",
        height=height,
        font=dict(family="-apple-system, BlinkMacSystemFont, system-ui, Segoe UI, Roboto, Helvetica Neue, Arial, sans-serif", size=14, color="#24292e"),
        margin=dict(l=12, r=20, t=16, b=28),
        paper_bgcolor="#ffffff",
        plot_bgcolor="#ffffff",
        colorway=[ACCENT, "#66788a", "#8a7155"],
        separators=",.",
        legend=dict(orientation="h", y=-0.18, font=dict(size=11)),
        hoverlabel=dict(bgcolor="#ffffff", font_size=12, font_color="#202428"),
    )
    fig.update_xaxes(
        showgrid=False,
        zeroline=False,
        showline=True,
        linecolor="#dfe3e6",
        tickfont=dict(size=11, color="#626970"),
        automargin=True,
    )
    fig.update_yaxes(
        gridcolor="#edf0f2",
        zerolinecolor="#dfe3e6",
        zerolinewidth=1,
        tickfont=dict(size=11, color="#626970"),
        automargin=True,
    )
    return fig


@st.cache_data(show_spinner=False)
def cached_snapshot(pointer, root):
    snapshot = load_snapshot(root, pointer=pointer)
    directory = root / json.loads(pointer)["path"]
    history, history_meta = read_history(directory, snapshot[3])
    return (*snapshot, history, history_meta)


try:
    with st.spinner("Carregando base tratada…"):
        pointer = (ROOT / "data/processed/latest.json").read_text()
        df, specs, quality, manifest, history, history_meta = cached_snapshot(pointer, ROOT)
except FileNotFoundError:
    st.info(
        "Ainda não há base coletada. Execute `python -m observatorio collect --full` na pasta do projeto."
    )
    st.stop()
except Exception:
    st.error(
        "Não foi possível carregar o snapshot. Reexecute o pipeline e confira o relatório de execução."
    )
    logging.getLogger(__name__).exception("Falha ao carregar snapshot")
    st.stop()

by_code = {s["code"]: s for s in specs}
names = {s["code"]: s["name"] for s in specs}
pages = [
    "Panorama Brasil",
    "Visão geral",
    "Juros e crédito",
    "Composição do crédito",
    "Inflação detalhada",
    "Trabalho e renda",
    "Setor externo e câmbio",
    "Crescimento e atividade",
    "Comparação em base 100",
    "Famílias e inadimplência",
    "Explorador de indicadores",
    "Relações e defasagens",
    "Histórico de revisões",
    "Dicionário e metodologia",
    "Fontes e qualidade",
]
st.sidebar.markdown("**OBSERVATÓRIO / BRASIL**")
if "panorama_destination" in st.session_state:
    st.session_state["navigation"] = st.session_state.pop("panorama_destination")
page = st.sidebar.radio("Navegação", pages, key="navigation")
st.sidebar.divider()
st.sidebar.caption("FONTES OFICIAIS · BCB / SGS")
st.sidebar.write(
    f"{manifest['series']} séries · {number(manifest['rows'], 0)} observações"
)
st.sidebar.caption(
    f"Coleta: {pd.Timestamp(manifest['as_of']):%d/%m/%Y}\n\nSnapshot: {manifest['snapshot_id'][:8]}"
)
if manifest["summary"]["status"] != "success":
    st.warning(
        "Atualização parcial: consulte Fontes e qualidade. Algumas séries podem conter dados de execuções anteriores."
    )
attempt_path = ROOT / "data/processed/last_attempt.json"
if attempt_path.exists():
    try:
        attempt = json.loads(attempt_path.read_text())
        if not isinstance(attempt, dict):
            raise ValueError("Estado de execução inválido")
    except (OSError, ValueError):
        logging.getLogger(__name__).exception("Falha ao ler estado da última coleta")
        st.warning(
            "O estado da última coleta está indisponível. Os dados abaixo pertencem ao snapshot validado."
        )
        attempt = {}
    if (
        attempt.get("status") == "failed"
        and attempt.get("run_id") != manifest["snapshot_id"]
    ):
        st.error(
            "A última tentativa de atualização falhou. Esta tela mantém o último snapshot válido; confira reports/runs."
        )
try:
    operational = read_status(ROOT)
    health, health_message = collection_health(operational, manifest)
except (OSError, ValueError, TypeError, KeyError):
    logging.getLogger(__name__).exception("Falha ao ler monitoramento operacional")
    operational = None
    health, health_message = (
        "unknown",
        "Monitoramento indisponível. Os dados exibidos pertencem ao snapshot validado.",
    )
if health in ("stale", "failed"):
    st.warning(health_message)
    st.caption(
        "Consulte Fontes e qualidade para separar falhas de coleta de defasagens da fonte."
    )

st.caption(
    f"Fonte: Banco Central do Brasil · Coleta: {pd.Timestamp(manifest['as_of']):%d/%m/%Y} · Histórico: {df.date.min():%m/%Y}–{df.date.max():%m/%Y}"
)
st.divider()
st.subheader(page)
st.caption(
    "As referências variam por indicador. A Selic considera apenas meses concluídos."
)


with st.expander("Opções de exportação"):
    csv_profile = st.segmented_control("Formato dos arquivos CSV", ["excel", "analysis"], default="excel", format_func=lambda value: "Excel em português" if value == "excel" else "CSV para análise", selection_mode="single", key="csv_profile") or "excel"
    st.caption("Excel em português: ponto e vírgula entre colunas, vírgula decimal e cabeçalhos em português. CSV para análise: vírgula entre colunas, ponto decimal e nomes de campos estáveis. Ambos preservam acentos, datas ISO e a precisão dos valores; células vazias indicam ausência.")
    st.caption("CSV não guarda cores nem larguras de coluna. Para uma planilha formatada e identificadores como texto, baixe Excel no Explorador. Ao importar CSV, defina códigos e identificadores como texto para preservar zeros à esquerda.")


def unit_for(code, metric):
    if metric == "business_days":
        return "dias úteis"
    if metric == "daily_average":
        return "R$ milhões por dia útil"
    if metric in ("qoq_pct", "mom_pct", "yoy_pct", "real_yoy_pct", "inflation12", "inflation_ytd"):
        return "%"
    if metric in ("diff_pp", "diff12_pp"):
        return "p.p."
    if metric == "base100":
        return "índice base 100"
    if metric == "real":
        return (
            f"R$ milhões de {manifest['price_base_month'][:7]}"
            if manifest.get("price_base_month")
            else "R$ milhões (base indisponível)"
        )
    return by_code[code]["unit"]


def chart(codes, metric="original", data=None, title=None, color=ACCENT):
    data = df if data is None else data
    for code in codes:
        if code not in by_code:
            st.info(f"SGS {code}: série indisponível nesta execução.")
            continue
        d = data[data.code == code].sort_values("date")
        if metric not in d or d[metric].dropna().empty:
            st.info(f"{names[code]}: sem valores disponíveis para essa transformação.")
            continue
        st.markdown("#### " + (title or names[code]))
        fig = px.line(
            d,
            x="date",
            y=metric,
            labels={"date": "Referência mensal", metric: unit_for(code, metric)},
            color_discrete_sequence=[color],
        )
        fig.update_traces(
            connectgaps=False,
            line_width=2,
            hovertemplate="%{x|%m/%Y}<br>%{y:,.2f} "
            + unit_for(code, metric)
            + "<extra></extra>",
        )
        style_chart(fig)
        fig.update_layout(hovermode="x unified")
        exportable_chart(
            fig,
            export_title=title or names[code],
            export_source=f"Fonte: BCB/SGS {code} · {labels[metric]} · {d.date.min():%m/%Y}–{d.date.max():%m/%Y} · Coleta: {manifest['as_of']}",
            width="stretch",
            theme=None,
            config={"displaylogo": False, "scrollZoom": False},
            key=f"{page}-{code}-{metric}-{title}",
        )
        st.caption(
            f"Fonte: BCB/SGS {code} · {d.date.min():%m/%Y}–{d.date.max():%m/%Y} · {unit_for(code, metric)}"
        )


def date_filter(data, key):
    a = data.date.min().date()
    b = data.date.max().date()
    selected = st.date_input(
        "Período de análise",
        value=(a, b),
        min_value=a,
        max_value=b,
        key=key,
        format="DD/MM/YYYY",
        width=280,
    )
    if len(selected) != 2:
        st.info("Selecione as duas datas do intervalo.")
        st.stop()
    filtered = data[
        (data.date.dt.date >= selected[0]) & (data.date.dt.date <= selected[1])
    ]
    if filtered.empty:
        st.info("Não há observações no intervalo selecionado. Amplie o período.")
        st.stop()
    return filtered


if page == "Panorama Brasil":
    from observatorio.panorama import panorama_rows, reference_label

    st.caption("Um retrato da economia brasileira com a última referência de cada indicador. As datas diferem e os valores estão sujeitos a revisões.")
    summary = panorama_rows(df, specs)
    for offset in range(0, len(summary), 3):
        for col, item in zip(st.columns(3), summary[offset:offset + 3]):
            with col, st.container(border=True):
                value = item["value"]
                st.metric(item["label"], f"{number(value, 4 if item['code'] == 3698 else 2)} {item['unit']}" if value is not None else "Indisponível")
                st.caption(reference_label(item["date"], item["period"]))
                st.caption(item["description"])
                st.caption(f"{item['source']} · SGS {item['code']}")
                if item["source_url"]:
                    st.link_button("Consultar fonte", item["source_url"])
                if st.button(f"Abrir {item['module']}", key=f"panorama_module_{item['code']}"):
                    st.session_state["panorama_destination"] = item["module"]
                    st.rerun()
    st.caption(f"Coleta validada: {pd.Timestamp(manifest['as_of']):%d/%m/%Y}. Data de coleta e período de referência são informações diferentes.")
    code = st.selectbox("Indicador do panorama", [r["code"] for r in summary], index=1, format_func=lambda c: next(r["label"] for r in summary if r["code"] == c), key="panorama_code")
    selected = next(r for r in summary if r["code"] == code)
    st.caption(selected["description"])
    chart([code], selected["metric"], title=selected["label"])
    exported = pd.DataFrame([{"code":r["code"], "indicator":r["label"], "reference":r["date"], "reference_period":reference_label(r["date"], r["period"]), "value":r["value"], "unit":r["unit"], "measure":r["metric"], "description":r["description"], "source":r["source"], "source_url":r["source_url"], "snapshot_id":manifest["snapshot_id"]} for r in summary])
    st.download_button("Baixar resumo do Panorama Brasil · CSV", build_csv(exported, csv_profile), "panorama-brasil.csv", "text/csv", key="panorama_csv")
    with st.expander("Como ler o panorama"):
        st.write("Cada cartão usa a última observação original disponível da série. Se o cálculo dessa referência estiver indisponível, o cartão não recua silenciosamente para um valor antigo. Ausências não são zeros. As unidades e os períodos não devem ser somados ou comparados diretamente.")
        st.write("O histórico mantém a medida do cartão. Para filtros, outras medidas e Excel, abra o módulo correspondente ou o Explorador de indicadores.")
elif page == "Visão geral":
    with st.expander("Boletim da coleta"):
        bulletin = build_bulletin(df, specs, manifest, history, history_meta)
        st.markdown(bulletin["markdown"])
        st.download_button("Baixar boletim · Markdown", bulletin["markdown"], f"boletim-{manifest['snapshot_id']}.md", "text/markdown", key="bulletin_md")
        st.download_button("Baixar boletim completo · JSON", json.dumps(bulletin, ensure_ascii=False, indent=2), f"boletim-{manifest['snapshot_id']}.json", "application/json", key="bulletin_json")
    cols = st.columns(4)
    for col, code, label in zip(
        cols,
        [432, 21084, 29037, 29034],
        ["Meta Selic", "Inadimplência PF", "Endividamento", "Comprometimento de renda"],
    ):
        d = df[(df.code == code) & df.original.notna()]
        if d.empty:
            continue
        r = d.iloc[-1]
        delta = r.get("diff_pp")
        with col:
            st.metric(
                label,
                f"{number(r.original)} {by_code[code]['unit']}",
                delta=f"{number(delta, signed=True)} p.p. no mês"
                if pd.notna(delta)
                else None,
                delta_color="off",
            )
            st.caption(f"Referência: {r.date:%m/%Y} · SGS {code}")
    changes = latest_changes(history, history_meta)
    with st.expander("O que mudou na última atualização", expanded=False):
        if changes is None:
            st.info("Resumo indisponível: esta base ainda não tem comparação com uma coleta anterior.")
        else:
            detected = pd.Timestamp(changes["detected_at"]).tz_convert("America/Sao_Paulo")
            st.caption(f"Comparação detectada em {detected:%d/%m/%Y %H:%M} · Brasília · {changes['series_count']} indicadores com mudanças")
            counts = changes["counts"]
            cols = st.columns(4)
            for col, kind, label in zip(cols, EVENT_LABELS, ["Valores revisados", "Novas referências", "Preenchimentos históricos", "Observações de séries incluídas"]):
                col.metric(label, counts[kind])
            if changes["events"].empty:
                st.info("Nenhuma mudança nos valores originais em relação à coleta anterior. A atualização foi verificada; não houve novos dados nem revisões detectadas.")
            else:
                st.dataframe(
                    changes["by_series"].rename(columns={
                        "code": "SGS", "name": "Indicador", "revision": "Valores revisados",
                        "new_observation": "Novas referências", "historical_fill": "Preenchimentos históricos",
                        "new_series": "Observações de séries incluídas",
                    }),
                    hide_index=True, width="stretch",
                )
                st.download_button(
                    "Baixar mudanças da última coleta · CSV",
                    build_csv(changes["events"], csv_profile),
                    file_name=f"mudancas-{changes['snapshot_id']}.csv",
                    mime="text/csv", key="latest_changes_csv",
                )
            st.caption("Contagens de observações (série × mês), não de meses únicos. Novas referências avançam a série; preenchimentos completam lacunas antigas. Valores derivados não entram na comparação.")
            st.caption(f"Coleta anterior: {changes['previous_snapshot_id']} · Coleta atual: {changes['snapshot_id']}")
            st.caption("A data de detecção não é a data oficial de divulgação do Bacen. Consulte Histórico de revisões para filtrar eventos de todas as coletas.")
    st.divider()
    left, right = st.columns(2)
    with left:
        chart(
            [20539],
            "real_yoy_pct",
            title="Estoque de crédito · crescimento real em 12 meses",
        )
    with right:
        chart([21084], title="Inadimplência · pessoas físicas")
    st.caption(
        "Leitura conjunta: crescimento real do crédito, custo e atrasos. As séries mostram associações históricas; não estabelecem causalidade."
    )
elif page == "Inflação detalhada":
    view = st.selectbox('Visão da inflação', ['Índices e grupos nacionais', 'Regiões e subitens · IBGE'], key='inflation_view')
    if view == 'Regiões e subitens · IBGE':
        st.subheader('Regiões e subitens · IBGE')
        st.caption('Últimas 24 referências publicadas. Brasil: índice geral, grupos, subgrupos, itens e subitens. Localidades pesquisadas: índice geral e grupos. A cobertura não representa todos os municípios ou estados.')
        available_tables = [t for t in INFLATION_TABLES if (ROOT / 'data/inflation' / f'{t}.json').exists()]
        if not available_tables:
            st.info('Detalhamento aguardando uma coleta validada do IBGE.')
        else:
            selected_table = st.selectbox('Índice detalhado', available_tables, format_func=lambda t: INFLATION_TABLES[t]['name'])
            detail_path = ROOT / 'data/inflation' / f'{selected_table}.json'
            try:
                detail = cached_inflation_detail(selected_table, detail_path.stat().st_mtime_ns)
            except (ValueError, OSError, KeyError):
                st.error('Não foi possível validar o detalhamento da inflação.')
                st.stop()
            records = pd.DataFrame(detail['rows'], columns=detail['columns'])
            records['Categoria'] = records.category.map(lambda c: detail['categories'][c]['name'])
            records['Nível'] = records.category.map(lambda c: detail['categories'][c]['level'])
            records['Localidade'] = records.location.map(lambda c: location_label(detail['locations'][c]))
            records['Índice'] = detail['name']
            records['Tabela IBGE'] = detail['table']
            records['Unidade'] = '%'
            records['Fonte'] = detail['source_url']
            records['Coleta'] = detail['created_at']
            st.caption(f"IBGE/SIDRA · tabela {selected_table} · Coleta: {detail['created_at']}. Acumulados publicados pelo IBGE; podem diferir dos cálculos da visão geral.")
            location = st.selectbox('Localidade pesquisada', list(detail['locations']), format_func=lambda l: location_label(detail['locations'][l]))
            local = records[records.location == location]
            level_names = ['Índice geral', 'Grupos', 'Subgrupos', 'Itens', 'Subitens']
            levels = sorted(local['Nível'].unique())
            level = st.selectbox('Nível de detalhe', levels, index=levels.index(1) if 1 in levels else 0, format_func=lambda l: level_names[l])
            selected_rows = local[local['Nível'] == level]
            category = st.selectbox('Categoria no histórico', list(selected_rows.category.unique()), format_func=lambda c: detail['categories'][c]['name'])
            months = sorted(selected_rows.date.unique(), reverse=True)
            reference = st.selectbox('Referência do detalhamento', months, format_func=lambda d: d[5:7] + '/' + d[:4])
            metric_labels = {'monthly': 'No mês (%)', 'ytd': 'No ano (%)', 'annual': 'Em 12 meses (%)', 'weight': 'Peso na cesta (%)'}
            metric_key = st.selectbox('Medida do histórico', list(metric_labels), format_func=metric_labels.get)
            selected_rows = selected_rows[selected_rows.date == reference]
            st.dataframe(selected_rows[['Categoria', *metric_labels]].rename(columns=metric_labels), hide_index=True)
            st.download_button('Baixar detalhamento · CSV', build_csv(selected_rows, csv_profile), 'inflacao_detalhamento.csv', 'text/csv')
            st.caption('Peso é a participação na cesta do índice e da localidade, não contribuição em pontos percentuais. Não some níveis hierárquicos nem taxas. Valores ausentes não são zeros.')
            history = local[local.category == category].copy()
            history['date'] = pd.to_datetime(history.date)
            title = f"{detail['name']} · {detail['categories'][category]['name']} · {detail['locations'][location]['name']}"
            st.subheader(title)
            fig = px.line(history, x='date', y=metric_key, labels={'date':'Referência', metric_key:metric_labels[metric_key]}, color_discrete_sequence=SERIES_COLORS)
            fig.update_traces(connectgaps=False)
            exportable_chart(style_chart(fig), export_title=title, export_source=f"IBGE/SIDRA {selected_table} · {metric_labels[metric_key]} · Coleta: {detail['created_at']}", width='stretch', key='ibge_detail_chart')
            st.download_button('Baixar histórico detalhado · CSV', build_csv(history, csv_profile), 'inflacao_historico_detalhado.csv', 'text/csv')
            if level <= 1:
                comparison = records[(records.category == category) & (records.date == reference)]
                st.subheader('Comparação entre localidades')
                st.dataframe(comparison[['Localidade', *metric_labels]].rename(columns=metric_labels), hide_index=True)
                st.download_button('Baixar comparação regional · CSV', build_csv(comparison, csv_profile), 'inflacao_regional.csv', 'text/csv')
            st.caption('IPCA, INPC e IPCA-15 têm populações, cestas e janelas de coleta distintas. Esta visão preserva as medidas oficiais de cada tabela.')
            st.link_button('Consultar tabela oficial no SIDRA', detail['source_url'])
    else:
        inflation_specs = [s for s in specs if s['classification'] == 'Inflação']
        general = [s for s in inflation_specs if s.get('inflation_group') != 'Grupos do IPCA']
        groups = [s for s in inflation_specs if s.get('inflation_group') == 'Grupos do IPCA']
        st.caption('Compare índices e acompanhe os nove grupos do IPCA. Cada indicador mantém sua própria referência.')
        inflation_data = date_filter(df[df.code.isin([s['code'] for s in inflation_specs])], 'inflation_period')
        measures = [m for m in ['original', 'inflation_ytd', 'inflation12'] if any(m in s['allowed_transforms'] for s in general)]
        measure = st.selectbox('Medida', measures, format_func=lambda m: 'Variação mensal (%)' if m == 'original' else labels[m])
        for col, spec in zip(st.columns(len(general)), general):
            available = inflation_data[(inflation_data.code == spec['code']) & inflation_data.original.notna()]
            last = available.iloc[-1] if len(available) else None
            value = last.get(measure) if last is not None else None
            col.metric(spec.get('short_name', spec['name']), f'{number(value)} %' if pd.notna(value) else '—')
            col.caption(last.date.strftime('%m/%Y') if last is not None else 'Sem referência no recorte')
        st.caption('Última referência de cada índice no período. Acumulados ausentes aparecem como —, não como zero.')
        selected = st.multiselect('Índices para comparar', [s['code'] for s in general], default=[s['code'] for s in general], format_func=lambda c: by_code[c].get('short_name', names[c]))

        def inflation_plot(codes, title):
            rows = inflation_data[inflation_data.code.isin(codes)]
            if rows.empty:
                st.info('Selecione ao menos um indicador com dados no período.')
                return
            fig = px.line(rows, x='date', y=measure, color='name', labels={'date': 'Referência', measure: '%', 'name': 'Indicador'}, color_discrete_sequence=SERIES_COLORS)
            fig.update_traces(connectgaps=False)
            st.markdown('#### ' + title)
            exportable_chart(style_chart(fig), export_title=title, export_source=f"Fonte: BCB/SGS {', '.join(map(str,codes))} · {labels[measure]} · {rows.date.min():%m/%Y}–{rows.date.max():%m/%Y} · Coleta: {manifest['as_of']}", width='stretch', key=title)

        inflation_plot(selected, 'Evolução dos índices de inflação')
        exported = inflation_data[inflation_data.code.isin(selected)].copy()
        if not exported.empty:
            exported['source'] = exported.code.map(lambda c: by_code[c]['source'])
            exported['source_url'] = exported.code.map(lambda c: by_code[c]['source_url'])
            columns = ['date', 'code', 'name', 'original', *[m for m in ['inflation_ytd', 'inflation12'] if m in exported], 'unit', 'source', 'source_url', 'snapshot_id']
            st.download_button('Baixar índices · CSV', build_csv(exported[columns], csv_profile), 'inflacao_indices.csv', 'text/csv')
            with st.expander('Ver dados dos índices'):
                st.dataframe(exported[columns], hide_index=True)
        st.markdown('### Grupos do IPCA')
        st.caption('Variações dos grupos, não contribuições em pontos percentuais. Não some as taxas para reconstruir o IPCA.')
        group_data = inflation_data[inflation_data.code.isin([s['code'] for s in groups])]
        months = sorted(group_data.loc[group_data.original.notna(), 'date'].unique(), reverse=True)
        if len(months):
            reference = st.selectbox('Referência dos grupos', months, format_func=lambda d: pd.Timestamp(d).strftime('%m/%Y'))
            records = []
            for spec in groups:
                found = group_data[(group_data.code == spec['code']) & (group_data.date == reference)]
                row = found.iloc[0] if len(found) else {}
                records.append({'Referência': pd.Timestamp(reference).strftime('%Y-%m-%d'), 'Grupo': spec['modality'], 'No mês (%)': row.get('original'), 'No ano (%)': row.get('inflation_ytd'), 'Em 12 meses (%)': row.get('inflation12'), 'Fonte': spec['source'], 'URL': spec['source_url'], 'Coleta': manifest['snapshot_id']})
            group_table = pd.DataFrame(records)
            st.dataframe(group_table.iloc[:, :5], hide_index=True)
            st.download_button('Baixar grupos · CSV', build_csv(group_table, csv_profile), 'inflacao_grupos.csv', 'text/csv')
            selected_groups = st.multiselect('Grupos no gráfico', [s['code'] for s in groups], max_selections=6, default=[c for c in [1635, 1636, 1639] if c in by_code], format_func=lambda c: by_code[c]['modality'])
            inflation_plot(selected_groups, 'Evolução dos grupos selecionados')
        else:
            st.info('Sem dados dos grupos neste período ou catálogo ainda não atualizado.')
        with st.expander('Fontes e como interpretar'):
            st.write('IBGE: IPCA, IPCA-15, INPC e grupos. FGV IBRE: IGP-M e INCC-M. Distribuição: BCB/SGS.')
            st.write('IPCA-15 possui janela e cobertura próprias. INCC-M mede custos de construção e não equivale a INCC-DI ou INCC-10.')
            st.write('Acumulados compostos antes do filtro: janeiro até a referência, ou doze meses consecutivos. Exigem todos os meses; lacunas permanecem ausentes. Arredondamentos podem gerar diferenças frente ao acumulado oficial.')
            for spec in inflation_specs:
                st.markdown(f"[{spec.get('short_name', spec['name'])}]({spec['source_url']})")

elif page == "Crescimento e atividade":
    st.caption("Brasil · PIB trimestral do IBGE e indicadores mensais. IBC-Br não substitui o PIB. Índices medem volume, não valores em reais.")
    activity_specs = [s for s in specs if s.get('activity_group')]
    activity_data = df[df.code.isin([s['code'] for s in activity_specs])]
    if activity_data.empty:
        st.info("Crescimento e atividade ainda indisponível nesta coleta.")
    else:
        activity_data = date_filter(activity_data, 'activity_period')
        def reference_label(d, spec):
            return f"{pd.Timestamp(d).quarter}º tri/{pd.Timestamp(d).year}" if spec['frequency'] == 'Q' else pd.Timestamp(d).strftime('%m/%Y')
        cards = [(22109,'qoq_pct','PIB · trimestre anterior'),(22099,'yoy_pct','PIB · mesmo trimestre do ano anterior'),(24364,'mom_pct','IBC-Br · mês anterior'),(21859,'yoy_pct','Indústria · mesmo mês do ano anterior'),(1455,'yoy_pct','Varejo · mesmo mês do ano anterior'),(23982,'yoy_pct','Serviços · mesmo mês do ano anterior')]
        for offset in range(0,len(cards),3):
            for col,(code,measure,label) in zip(st.columns(3),cards[offset:offset+3]):
                values=activity_data[(activity_data.code==code)&activity_data.original.notna()]
                with col:
                    value=values.iloc[-1].get(measure) if len(values) else None
                    st.metric(label,number(value)+' %' if pd.notna(value) else '—')
                    if len(values):
                        st.caption(reference_label(values.iloc[-1].date,by_code[code])+' · '+('Com ajuste sazonal' if by_code[code].get('seasonally_adjusted') else 'Sem ajuste sazonal'))
                    else:
                        st.caption('Sem referência no período')
        st.caption("Cada cartão informa sua própria referência. Cálculos anteriores ao filtro, sem preencher períodos ausentes. Comparação trimestral usa PIB ajustado; anual usa PIB observado.")
        code=st.selectbox('Indicador do histórico',[s['code'] for s in activity_specs],format_func=lambda c:by_code[c].get('short_name',names[c]))
        spec=by_code[code]
        measures=[m for m in spec['allowed_transforms'] if m!='base100']
        measure=st.selectbox('Medida do histórico',measures,format_func=lambda m:labels[m])
        chart([code],measure,activity_data,title=spec.get('short_name',spec['name'])+' · '+('Trimestral' if spec['frequency']=='Q' else 'Mensal'))
        st.caption(spec['description'])
        if spec['frequency']=='Q':
            st.caption('Datas representam o início de cada trimestre. Não há interpolação nem repetição mensal do PIB.')
        components=[s for s in activity_specs if s['activity_group']=='Componentes do PIB']
        component_data=activity_data[activity_data.code.isin([s['code'] for s in components])]
        if not component_data.empty:
            st.subheader('Componentes do PIB')
            selected_quarter=st.selectbox('Trimestre dos componentes',sorted(component_data.date.unique(),reverse=True),format_func=lambda d:reference_label(d,{'frequency':'Q'}))
            summary=[]
            for s in components:
                values=component_data[(component_data.code==s['code'])&(component_data.date==selected_quarter)]
                row=values.iloc[0] if len(values) else {}
                summary.append({'Componente':s['short_name'],'Índice de volume':row.get('original'),'Mesmo trimestre do ano anterior (%)':row.get('yoy_pct')})
            st.dataframe(pd.DataFrame(summary),hide_index=True)
            st.caption('Componentes sem ajuste sazonal. Índices encadeados não são participações nem contribuições e não devem ser somados. Exportações e importações do PIB incluem bens e serviços, diferindo dos valores em dólares do módulo externo.')
        export=activity_data.reindex(columns=['date','code','original','qoq_pct','mom_pct','yoy_pct']).copy()
        export['reference_period']=[reference_label(r.date,by_code[r.code]) for r in export.itertuples()]
        for field in ['name','unit','frequency','source','source_url']:
            export[field]=export.code.map(lambda c:by_code[c][field])
        export['seasonally_adjusted']=export.code.map(lambda c:by_code[c].get('seasonally_adjusted',False))
        export['snapshot_id']=manifest['snapshot_id']
        with st.expander('Ver histórico em tabela'):
            st.dataframe(export[export.code==code],hide_index=True)
        st.download_button('Baixar crescimento e atividade · CSV',build_csv(export, csv_profile),'crescimento-atividade.csv','text/csv')
        st.caption('Excel disponível no Explorador. Índices já medem volume, sem nova deflação pelo IPCA. Histórico reconsultado integralmente para incorporar revisões.')
        with st.expander('Fontes — crescimento e atividade'):
            for s in activity_specs:
                st.markdown(f"[{s.get('short_name',s['name'])} · SGS {s['code']}]({s['source_url']})")

elif page == "Setor externo e câmbio":
    st.caption("Brasil · Dados mensais do Banco Central. Comércio de bens e transações correntes seguem o balanço de pagamentos (BPM6), com ajustes em relação ao Comex Stat/MDIC.")
    external_specs = [s for s in specs if s['classification'] == 'Setor externo e câmbio']
    external_data = df[df.code.isin([s['code'] for s in external_specs])]
    if external_data.empty:
        st.info("Setor externo e câmbio ainda indisponível nesta coleta. Aguarde a atualização dos dados.")
    else:
        external_data = date_filter(external_data, 'external_period')
        months = sorted(external_data.date.unique(), reverse=True)
        reference = st.selectbox("Referência do resumo", months, format_func=lambda d: pd.Timestamp(d).strftime('%m/%Y'))
        for offset in range(0, len(external_specs), 3):
            for col, spec in zip(st.columns(3), external_specs[offset:offset+3]):
                values = external_data[(external_data.code == spec['code']) & (external_data.date == reference)]
                value = values.original.iloc[0] if len(values) else None
                with col:
                    st.metric(spec['short_name'], f"{number(value, 4 if spec['code'] == 3698 else 2)} {spec['unit']}" if pd.notna(value) else '—')
                    st.caption(pd.Timestamp(reference).strftime('%m/%Y') + (' · Indisponível nesta referência' if pd.isna(value) else ' · Média do mês' if spec['code'] == 3698 else ' · Fim do mês' if spec['measure_type'] == 'stock' else ' · Fluxo do mês'))
        st.caption("Todos os cartões usam a referência escolhida. — indica ausência, não zero. Fluxos são mensais; reservas são estoque e dólar é cotação média.")
        code = st.selectbox("Indicador do histórico", [s['code'] for s in external_specs], format_func=lambda c: by_code[c]['short_name'])
        spec = by_code[code]
        measure = st.selectbox("Medida do histórico", [m for m in spec['allowed_transforms'] if m != 'base100'], format_func=lambda m: labels[m])
        chart([code], measure, external_data, title=spec['short_name'] + ' · ' + labels[measure])
        st.caption(spec['description'])
        st.caption("Acumulados somam apenas fluxos e exigem todos os meses desde janeiro ou 12 meses consecutivos. Cálculos anteriores ao filtro; saldos negativos indicam déficit. Alta do dólar em R$/US$ indica desvalorização do real.")
        with st.expander("Ver histórico em tabela"):
            st.dataframe(external_data[external_data.code == code][['date', measure]].rename(columns={'date':'Referência',measure:labels[measure] + ' (' + unit_for(code, measure) + ')'}), hide_index=True)
        export = external_data.reindex(columns=['date','code','original','sum_ytd','sum12','mom_pct','yoy_pct']).copy()
        for field in ['name','unit','source','source_url']:
            export[field] = export.code.map(lambda c: by_code[c][field])
        export['snapshot_id'] = manifest['snapshot_id']
        st.download_button("Baixar setor externo e câmbio · CSV", build_csv(export, csv_profile), 'setor-externo-cambio.csv', 'text/csv')
        st.caption("Excel e outras comparações estão no Explorador de indicadores. Valores em dólares correntes, sem deflação pelo IPCA. Reservas também variam com preços e taxas de câmbio dos ativos. Cotação mensal não é cotação em tempo real.")
        with st.expander("Fontes e metodologia — setor externo"):
            for spec in external_specs:
                st.markdown(f"[{spec['short_name']} · SGS {spec['code']}]({spec['source_url']})")
                st.write(spec['description'])

elif page == "Trabalho e renda":
    st.caption("Brasil · IBGE / PNAD Contínua, distribuído pelo BCB/SGS. Referências em trimestres móveis, sem ajuste sazonal.")
    if st.radio("Visão do trabalho e renda", ["Indicadores nacionais", "Desocupação por estado e região"], horizontal=True) == "Desocupação por estado e região":
        st.subheader("Desocupação por estado e região")
        regional_file = ROOT / "data/regional/desocupacao.json"
        if not regional_file.exists():
            st.info("Dados regionais indisponíveis nesta coleta.")
            st.stop()
        regional = json.loads(regional_file.read_text())
        brazil = next(row["rates"] for row in regional if row["level"] == "N1")
        quarter = st.selectbox("Trimestre de referência", sorted(brazil, reverse=True),
                               format_func=lambda q: f"{q[-1]}º trimestre de {q[:4]}")
        level = st.selectbox("Recorte territorial", ["Grandes regiões", "Unidades da Federação"])
        national = brazil[quarter]
        st.caption(f"Brasil: {national:.1f}% no {quarter[-1]}º trimestre de {quarter[:4]}. Percentual da força de trabalho de 14 anos ou mais.".replace(".", ",", 1))
        rows = [{"Localidade": row["name"], "Desocupação (%)": row["rates"][quarter],
                 "Diferença para o Brasil (p.p.)": round(row["rates"][quarter] - national, 1)}
                for row in regional if row["level"] == ("N2" if level == "Grandes regiões" else "N3")]
        comparison = pd.DataFrame(rows).sort_values(["Desocupação (%)", "Localidade"], ascending=[False, True])
        st.dataframe(comparison, hide_index=True)
        source = "https://sidra.ibge.gov.br/tabela/4099"
        exported = comparison.assign(Trimestre=quarter, Brasil=national, Fonte=source)
        st.download_button("Baixar comparação territorial · CSV", build_csv(exported, csv_profile), "desocupacao-regional.csv", "text/csv")
        st.markdown(f"[Fonte: IBGE · PNAD Contínua trimestral · tabela 4099]({source})")
        st.stop()
    labor_specs = [s for s in specs if s['classification'] == 'Trabalho e renda']
    labor_data = df[df.code.isin([s['code'] for s in labor_specs])]
    if labor_data.empty:
        st.info("Trabalho e renda ainda indisponível nesta coleta. Aguarde a atualização dos dados.")
    else:
        income = labor_data[(labor_data.code == 24382) & labor_data.original.notna()]
        income_base = (income.date.max() - pd.DateOffset(months=1)).strftime('%Y-%m') if not income.empty else None
        labor_data = date_filter(labor_data, 'labor_period')
        months = sorted(labor_data.date.unique(), reverse=True)
        reference = st.selectbox("Trimestre móvel do resumo", months, format_func=labor_period)
        exported = labor_export(labor_data, labor_specs, manifest, income_base)
        summary = []
        for col, spec in zip(st.columns(len(labor_specs)), labor_specs):
            current = exported[(exported.code == spec['code']) & (exported.reference_end == pd.Timestamp(reference).strftime('%Y-%m-%d'))]
            row = current.iloc[0] if not current.empty else {}
            value = row.get('value')
            with col:
                st.metric(spec.get('short_name', spec['name']), f"{number(value)} {spec['unit']}" if pd.notna(value) else '—')
                st.caption(labor_period(reference) + ('' if pd.notna(value) else ' · Indisponível nesta referência'))
            summary.append({'Indicador':spec.get('short_name',spec['name']), 'Valor':value, 'Unidade':spec['unit'], 'Variação em 12 meses':row.get('change12'), 'Unidade da variação':'p.p.' if spec['measure_type']=='rate' else '%'})
        st.dataframe(pd.DataFrame(summary), hide_index=True)
        st.caption("Comparação com o mesmo trimestre móvel do ano anterior: pontos percentuais para a taxa e percentuais para pessoas e rendimento. Ausência não é zero. Cálculos usam o histórico anterior ao filtro.")
        code = st.selectbox("Indicador do histórico", [s['code'] for s in labor_specs], format_func=lambda c: by_code[c].get('short_name', names[c]))
        annual = 'diff12_pp' if by_code[code]['measure_type'] == 'rate' else 'yoy_pct'
        measure = st.selectbox("Medida do histórico", ['original', annual], format_func=lambda m: f"Valor ({by_code[code]['unit']})" if m == 'original' else f"Mesmo trimestre do ano anterior ({'p.p.' if m == 'diff12_pp' else '%'})")
        chart([code], measure, labor_data, title=by_code[code].get('short_name', names[code]) + ' · trimestres móveis')
        st.caption("O eixo de datas indica o mês final do trimestre móvel. Referências consecutivas compartilham dois meses de pesquisa.")
        with st.expander("Ver histórico em tabela"):
            st.dataframe(exported[exported.code == code][['reference_period','value','unit','change12','change_unit']].rename(columns={'reference_period':'Trimestre móvel','value':'Valor','unit':'Unidade','change12':'Variação em 12 meses','change_unit':'Unidade da variação'}), hide_index=True)
        st.download_button("Baixar trabalho e renda · CSV", build_csv(exported, csv_profile), 'trabalho-renda.csv', 'text/csv')
        st.caption(f"Rendimento já corrigido pela fonte. Base de preços: {income_base or 'indisponível'} (mês central do trimestre mais recente da série), independente do filtro. Histórico reconsultado integralmente para incorporar revisões.")
        with st.expander("Fontes e metodologia — trabalho e renda"):
            st.write("Estimativas amostrais de pessoas de 14 anos ou mais. Diferenças numéricas não implicam significância estatística. Rendimento habitual do trabalho principal conforme metadados SGS; não é renda domiciliar per capita nem salário mínimo. Não aplicamos nova deflação.")
            for spec in labor_specs:
                st.markdown(f"[{spec['short_name']} · SGS {spec['code']}]({spec['source_url']})")

elif page == "Composição do crédito":
    st.caption("Saldos de fim de mês. Participação sobre o total PF ou PJ, incluindo recursos livres e direcionados.")
    segment = st.selectbox("Segmento", ["PF", "PJ"], key="composition_segment")
    comp = composition_rows(df, specs, segment)
    if comp.empty:
        st.info("Modalidades ainda indisponíveis nesta coleta. Aguarde a atualização dos dados.")
    else:
        comp = date_filter(comp, "composition_dates")
        if comp.empty:
            st.info("Não há observações no intervalo selecionado.")
        else:
            months = sorted(comp.date.unique(), reverse=True)
            complete = [m for m in months if comp.loc[comp.date == m, ["original", "share"]].notna().all().all()]
            reference = st.selectbox("Referência da composição", months, index=months.index(complete[0]) if complete else 0,
                                     format_func=lambda d: pd.Timestamp(d).strftime("%m/%Y"))
            current = comp[comp.date == reference]
            st.dataframe(current[["modality", "resources", "original", "share"]].rename(columns={
                "modality":"Modalidade", "resources":"Recursos", "original":"Saldo (R$ milhões)", "share":f"% do total {segment}"}), hide_index=True)
            if current[["original", "share"]].isna().any().any():
                st.info("Há valores ou participações indisponíveis nesta referência; ausências não são zero.")
            selected = st.multiselect("Modalidades no histórico", list(comp.modality.unique()), default=list(comp.modality.unique()), key=f"composition_{segment}")
            measure = st.selectbox("Medida do histórico", ["original", "share"], format_func=lambda m: "Saldo (R$ milhões)" if m == "original" else f"Participação no total {segment} (%)")
            if selected:
                fig = px.line(comp[comp.modality.isin(selected)], x="date", y=measure, color="modality",
                              labels={"date":"Referência", measure:"R$ milhões" if measure == "original" else f"% do total {segment}", "modality":"Modalidade"})
                fig.update_traces(connectgaps=False)
                style_chart(fig)
                exportable_chart(fig, export_title=f"Evolução das modalidades — {segment}", export_source=f"Fonte: BCB/SGS · {comp.date.min():%m/%Y}–{comp.date.max():%m/%Y} · Coleta: {manifest['as_of']}", width="stretch", theme=None, key="composition_chart")
            else:
                st.info("Selecione uma modalidade para exibir o histórico.")
            st.download_button("Baixar modalidades · CSV", build_csv(comp, csv_profile), f"composicao-credito-{segment}.csv", "text/csv")
            st.caption("Seleção parcial: as modalidades não esgotam a carteira e não precisam somar 100%. Percentuais exigem saldo compatível e total positivo do mesmo segmento e mês. Valores nominais, sujeitos a revisões.")
            with st.expander("Fontes das modalidades"):
                for spec in specs:
                    if spec.get("credit_composition") and spec["segment"] == segment:
                        st.markdown(f"[{spec['modality']} · SGS {spec['code']}]({spec['source_url']})")

elif page == "Juros e crédito":
    filter_segment, filter_indicators = st.columns([1, 3])
    with filter_segment:
        segment = st.selectbox("Segmento", ["Total", "PF", "PJ"])
    available = [
        s["code"]
        for s in specs
        if s["segment"] == segment
        and s["classification"] in ("Juros", "Spread", "Estoque", "Concessões")
    ]
    with filter_indicators:
        selection = st.multiselect(
            "Indicadores",
            available,
            default=available[:3],
            format_func=lambda x: names[x],
            key=f"credit_indicators_{segment}",
        )
    data = date_filter(df, "credit_dates")
    colors = {c: SERIES_COLORS[available.index(c) % len(SERIES_COLORS)] for c in available}
    if selection:
        st.markdown(
            " · ".join(
                f'<span style="color:{colors[c]};font-weight:600">━ {escape(names[c])}</span>'
                for c in selection
            ), unsafe_allow_html=True,
        )
    view = st.radio("Visualização", ["Gráficos separados", "Comparar no mesmo gráfico"], horizontal=True, key="credit_view")
    if not selection:
        st.info("Selecione ao menos um indicador para exibir os gráficos.")
    elif view == "Gráficos separados":
        for c in selection:
            chart([c], data=data, color=colors[c])
    else:
        units = list(dict.fromkeys(by_code[c]["unit"] for c in selection))
        if len(units) > 2:
            st.info("Para manter os eixos legíveis, selecione indicadores com até duas unidades diferentes ou use os gráficos separados.")
        else:
            fig = make_subplots(specs=[[{"secondary_y": True}]])
            for c in selection:
                values = data.loc[data.code == c].sort_values("date")
                unit = by_code[c]["unit"]
                fig.add_trace(go.Scatter(
                    x=values.date, y=values.original, name=names[c],
                    mode="lines", connectgaps=False,
                    line={"color": colors[c], "width": 2},
                    hovertemplate="%{x|%m/%Y}<br>%{y:,.2f} " + unit + "<extra>%{fullData.name}</extra>",
                ), secondary_y=unit != units[0])
            style_chart(fig, height=440)
            fig.update_yaxes(title_text=units[0], secondary_y=False)
            fig.update_yaxes(title_text=units[1] if len(units) == 2 else None,
                             visible=len(units) == 2, showgrid=False, secondary_y=True)
            fig.update_layout(hovermode="x unified", legend={"itemclick": "toggle", "itemdoubleclick": "toggleothers"})
            exportable_chart(fig, export_title="Juros e crédito", export_source=f"Fonte: BCB/SGS {', '.join(map(str,selection))} · Valores originais · {data.date.min():%m/%Y}–{data.date.max():%m/%Y} · Coleta: {manifest['as_of']}", width="stretch", theme=None, key="credit_combined",
                            config={"displaylogo": False, "scrollZoom": False})
            st.caption("Valores originais, sem normalização. Eixos com escalas independentes: cruzamentos e inclinações entre unidades diferentes não indicam igualdade de valores. Clique na legenda para ocultar ou reexibir uma série.")
    st.caption(
        "Modalidades PF com recursos livres podem ser comparadas em % a.a.; garantias, prazos e composição diferem. Agregados não devem ser somados às modalidades."
    )
elif page == "Comparação em base 100":
    available = [s['code'] for s in specs if s['measure_type'] != 'variation']
    selection = st.multiselect("Indicadores", available, default=[20539, 20631, 20714],
                               format_func=lambda c: names[c], max_selections=6, key="comparison_codes")
    data = date_filter(df, "comparison_dates")
    if len(selection) < 2:
        st.info("Selecione de dois a seis indicadores.")
    else:
        compared, base = compare_base100(data, selection)
        if base is None:
            st.info("Não há mês comum com valores válidos e diferentes de zero. Ajuste o período ou os indicadores.")
        else:
            st.caption(f"Mês-base comum: {base:%m/%Y} = 100. Primeiro mês do recorte com valores válidos e diferentes de zero em todas as séries.")
            fig = go.Figure()
            for index, code in enumerate(selection):
                values = compared.loc[compared.code == code]
                fig.add_trace(go.Scatter(x=values.date, y=values.base100, name=names[code], mode="lines",
                                        connectgaps=False, line=dict(color=SERIES_COLORS[index], width=2),
                                        hovertemplate="%{x|%m/%Y}<br>%{y:,.2f} · base 100<extra>%{fullData.name}</extra>"))
            style_chart(fig, height=440)
            fig.update_yaxes(title_text="Índice base 100")
            fig.update_layout(hovermode="x unified")
            exportable_chart(fig, export_title="Evolução relativa · base 100", export_source=f"Fonte: BCB/SGS {', '.join(map(str,selection))} · Base: {base:%m/%Y} · {data.date.min():%m/%Y}–{data.date.max():%m/%Y} · Coleta: {manifest['as_of']}", width="stretch", theme=None, key="comparison_base100")
            st.caption("Índice = valor original ÷ valor no mês-base × 100. 120 significa alta de 20%, não 20 p.p. A normalização não corrige inflação, sazonalidade ou diferenças de conceito. Lacunas permanecem vazias e as séries podem terminar em meses diferentes.")
            if compared.loc[compared.date == base, 'original'].lt(0).any():
                st.warning("Há denominador negativo no mês-base: a direção do índice se inverte em relação ao valor original.")
            exported = compared[['code', 'date', 'original', 'base100']].copy()
            exported['name'] = exported.code.map(names)
            exported['original_unit'] = exported.code.map(lambda c: by_code[c]['unit'])
            exported['base_month'] = base.strftime('%Y-%m-%d')
            exported['snapshot_id'] = manifest['snapshot_id']
            st.download_button("Baixar comparação · CSV", build_csv(exported, csv_profile),
                               'comparacao_base100.csv', 'text/csv', key="comparison_csv")
            with st.expander("Ver valores comparados"):
                st.dataframe(exported, hide_index=True, width="stretch")
    st.caption("Taxas mensais de inflação não são indexadas nesta comparação; consulte seus acumulados no explorador.")
elif page == "Famílias e inadimplência":
    data = date_filter(df, "family_dates")
    cols = st.columns(2)
    for i, c in enumerate([29037, 29034, 21084, 21083]):
        with cols[i % 2]:
            chart([c], data=data)
    st.warning(
        "Inadimplência mede percentual da carteira, não de pessoas. Mudanças contábeis e de composição limitam comparações históricas; veja a metodologia."
    )
elif page == "Explorador de indicadores":
    filter_code, filter_metric = st.columns([3, 2])
    with filter_code:
        code = st.selectbox(
            "Indicador",
            list(names),
            format_func=lambda x: names[x],
            key="explorer_code",
        )
    with filter_metric:
        metric = st.selectbox(
            "Transformação",
            by_code[code]["allowed_transforms"],
            format_func=lambda x: labels[x],
        )
    data = date_filter(df[df.code == code], "explorer_dates")
    if metric == "base100":
        first = data.original.dropna()
        data = data.copy()
        data["base100"] = (
            data.original / first.iloc[0] * 100
            if len(first) and first.iloc[0] != 0
            else float("nan")
        )
        if len(first):
            st.caption(
                f"Base 100 recalculada no primeiro valor válido do período selecionado: {data.loc[first.index[0], 'date']:%m/%Y}."
            )
    chart([code], metric, data)
    if metric == "real":
        st.caption(
            f"Deflação pelo IPCA encadeado; mês-base {manifest['price_base_month']}. Sem inflação disponível, o valor real permanece ausente."
        )
    download = (
        data[["code", "date", "name", "unit", "original", metric]]
        .loc[:, lambda d: ~d.columns.duplicated()]
        .copy()
    )
    download["reference_period"] = data.date.map(lambda d: f"{d.quarter}º tri/{d.year}" if by_code[code]["frequency"] == "Q" else d.strftime("%m/%Y"))
    download["frequency"] = by_code[code]["frequency"]
    download["transformed_unit"] = unit_for(code, metric)
    download["source"] = by_code[code].get("source", "Banco Central do Brasil / SGS")
    download["source_url"] = by_code[code]["source_url"]
    download["snapshot_id"] = manifest["snapshot_id"]
    st.download_button(
        "Baixar dados filtrados · CSV",
        build_csv(download, csv_profile),
        file_name=f"sgs_{code}_{metric}.csv",
        mime="text/csv",
    )
    excel_data = build_excel(
        data, by_code[code], manifest, metric, unit_for(code, metric),
        st.session_state["explorer_dates"], (ROOT / "docs/metodologia.md").read_text(),
    )
    st.download_button(
        "Baixar dados filtrados · Excel", excel_data,
        file_name=f"sgs_{code}_{metric}_{manifest['snapshot_id'][:8]}.xlsx",
        mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        key="explorer_excel",
    )
    st.caption("O Excel inclui o recorte exibido, unidades, fonte, metodologia e identificação da coleta.")
    with st.expander("Ver tabela"):
        st.dataframe(download, width="stretch", hide_index=True)
elif page == "Relações e defasagens":
    st.caption(
        "Compare dois indicadores e explore a associação entre referências mensais. PIB trimestral fica fora desta análise."
    )
    monthly_names = {c:n for c,n in names.items() if by_code[c]["frequency"] != "Q"}
    c1, c2 = st.columns(2)
    with c1:
        xcode = st.selectbox(
            "X · indicador antecedente",
            list(monthly_names),
            format_func=lambda c: names[c],
            index=list(monthly_names).index(432) if 432 in names else 0,
        )
    with c2:
        ycode = st.selectbox(
            "Y · indicador posterior",
            list(monthly_names),
            format_func=lambda c: names[c],
            index=list(monthly_names).index(21084) if 21084 in names else 0,
        )

    def permitted(c):
        return [
            m
            for m in by_code[c]["allowed_transforms"]
            if m
            in (
                "original",
                "mom_pct",
                "yoy_pct",
                "diff_pp",
                "diff12_pp",
                "real_yoy_pct",
            )
        ]

    monthly_names = {c:n for c,n in names.items() if by_code[c]["frequency"] != "Q"}
    c1, c2 = st.columns(2)
    with c1:
        opts = permitted(xcode)
        xm = st.selectbox(
            "Transformação de X",
            opts,
            index=opts.index("diff_pp") if "diff_pp" in opts else len(opts) - 1,
            format_func=lambda x: labels[x],
        )
    with c2:
        opts = permitted(ycode)
        ym = st.selectbox(
            "Transformação de Y",
            opts,
            index=opts.index("diff_pp") if "diff_pp" in opts else len(opts) - 1,
            format_func=lambda x: labels[x],
        )
    lag = st.slider("Defasagem de X em meses", 0, 24, 6)
    data = date_filter(df, "relation_dates")
    x = df[df.code == xcode].set_index("date")[xm]
    y = df[df.code == ycode].set_index("date")[ym]
    pairs = lag_pairs(x, y, lag)
    pairs = pairs[(pairs.index >= data.date.min()) & (pairs.index <= data.date.max())]
    r = (
        pairs.x.corr(pairs.y)
        if len(pairs) >= 12 and pairs.x.std() > 0 and pairs.y.std() > 0
        else float("nan")
    )
    st.write(
        f"X(t−{lag}) × Y(t) · n = {len(pairs)} pares mensais · correlação de Pearson = {r:.3f}"
        if pd.notna(r)
        else f"n = {len(pairs)} · amostra insuficiente ou série constante."
    )
    if len(pairs):
        st.caption(
            f"Período de Y: {pairs.index.min():%m/%Y} a {pairs.index.max():%m/%Y}. X pode anteceder o início desse período."
        )
        fig = px.scatter(
            pairs,
            x="x",
            y="y",
            labels={
                "x": "X · " + unit_for(xcode, xm),
                "y": "Y · " + unit_for(ycode, ym),
            },
            color_discrete_sequence=[ACCENT],
        )
        style_chart(fig, height=400)
        fig.update_traces(
            marker=dict(size=6, opacity=0.75),
            hovertemplate="X: %{x:,.3f}<br>Y: %{y:,.3f}<extra></extra>",
        )
        st.caption(f"X: {names[xcode]} · Y: {names[ycode]}")
        exportable_chart(
            fig, key="relations_scatter", export_title="Relações e defasagens",
            export_source=f"Fonte: BCB/SGS · X: {xcode} ({labels[xm]}) · Y: {ycode} ({labels[ym]}) · Defasagem de X: {lag} meses · {data.date.min():%m/%Y}–{data.date.max():%m/%Y} · Coleta: {manifest['as_of']}",
            width="stretch",
            theme=None,
            config={"displaylogo": False, "scrollZoom": False},
        )
    lagrows = []
    for k in range(13):
        p = lag_pairs(x, y, k)
        p = p[(p.index >= data.date.min()) & (p.index <= data.date.max())]
        lagrows.append(
            {
                "Defasagem (meses)": k,
                "n": len(p),
                "r": p.x.corr(p.y)
                if len(p) >= 12 and p.x.std() > 0 and p.y.std() > 0
                else float("nan"),
            }
        )
    st.dataframe(pd.DataFrame(lagrows), hide_index=True, width="stretch")
    st.warning(
        "Exploração, não causalidade. Tendência, sazonalidade, autocorrelação, janelas de 12 meses sobrepostas e quebras metodológicas afetam as correlações. Prefira mudanças ou crescimento real a níveis. Não há teste de significância ajustado para dependência temporal."
    )
elif page == "Histórico de revisões":
    st.caption(
        "Compara valores originais entre coletas publicadas. A data de detecção não é a data oficial de divulgação ou revisão pelo Bacen."
    )
    if history_meta is None:
        st.info(
            "O histórico entre coletas começa na próxima atualização validada. Esta base ainda não contém comparações registradas."
        )
    else:
        comparison = history_meta["comparisons"][-1]
        detected = pd.Timestamp(comparison["detected_at"]).tz_convert(
            "America/Sao_Paulo"
        )
        st.write(f"Última comparação: {detected:%d/%m/%Y %H:%M} · Brasília")
        metrics = st.columns(3)
        metrics[0].metric("Valores revisados", comparison["counts"]["revision"])
        metrics[1].metric("Novas referências", comparison["counts"]["new_observation"])
        metrics[2].metric(
            "Preenchimentos históricos", comparison["counts"]["historical_fill"]
        )
        if comparison["counts"]["new_series"]:
            st.info(
                f"{comparison['counts']['new_series']} observações de séries incluídas nesta comparação."
            )
        st.caption(
            f"Snapshots: {comparison['previous_snapshot_id']} → {comparison['snapshot_id']}"
        )
        st.caption(
            f"Histórico acompanhado desde a base {history_meta['baseline_snapshot_id']} ({pd.Timestamp(history_meta['baseline_created_at']):%d/%m/%Y}). Comparações registradas: {len(history_meta['comparisons'])}."
        )
        if sum(comparison["counts"].values()) == 0:
            st.info(
                "Nenhuma mudança nos valores originais na última comparação. Isso não apaga eventos de coletas anteriores."
            )
        if history.empty:
            st.info(
                "Ainda não foram detectadas revisões, novas referências ou preenchimentos históricos desde o início do acompanhamento."
            )
        else:
            st.subheader("Eventos registrados")
            left, right = st.columns(2)
            with left:
                codes = st.multiselect(
                    "Séries",
                    sorted(history.code.unique(), key=int),
                    default=sorted(history.code.unique(), key=int),
                    format_func=lambda code: (
                        f"SGS {code} · {names.get(int(code), code)}"
                    ),
                )
            with right:
                kinds = st.multiselect(
                    "Tipo de mudança",
                    list(EVENT_LABELS),
                    default=list(EVENT_LABELS),
                    format_func=lambda kind: EVENT_LABELS[kind],
                )
            detected_dates = (
                pd.to_datetime(history.detected_at, utc=True)
                .dt.tz_convert("America/Sao_Paulo")
                .dt.date
            )
            period = st.date_input(
                "Período de detecção",
                value=(detected_dates.min(), detected_dates.max()),
                min_value=detected_dates.min(),
                max_value=detected_dates.max(),
                format="DD/MM/YYYY",
            )
            if len(period) != 2:
                st.info("Selecione as duas datas do período de detecção.")
            else:
                filtered = history[
                    history.code.isin(codes)
                    & history.event_type.isin(kinds)
                    & detected_dates.between(period[0], period[1])
                ].sort_values(["detected_at", "reference_date"], ascending=False)
                if filtered.empty:
                    st.info("Nenhum evento corresponde aos filtros selecionados.")
                else:
                    view = filtered.copy()
                    view["event_type"] = view.event_type.map(EVENT_LABELS)
                    view["detected_at"] = (
                        pd.to_datetime(view.detected_at, utc=True)
                        .dt.tz_convert("America/Sao_Paulo")
                        .dt.strftime("%d/%m/%Y %H:%M")
                    )
                    view["reference_date"] = pd.to_datetime(
                        view.reference_date
                    ).dt.strftime("%m/%Y")
                    for column in ("old_value", "new_value", "difference"):
                        view[column] = pd.to_numeric(view[column], errors="coerce")
                    st.dataframe(
                        view.rename(
                            columns={
                                "code": "SGS",
                                "name": "Indicador",
                                "event_type": "Mudança",
                                "reference_date": "Referência",
                                "old_value": "Valor anterior",
                                "new_value": "Valor novo",
                                "difference": "Diferença",
                                "unit": "Unidade",
                                "difference_unit": "Unidade da diferença",
                                "detected_at": "Detectado em · Brasília",
                                "previous_snapshot_id": "Snapshot anterior",
                                "snapshot_id": "Snapshot novo",
                                "event_id": "ID do evento",
                            }
                        ),
                        hide_index=True,
                        width="stretch",
                        column_order=[
                            "Detectado em · Brasília",
                            "SGS",
                            "Indicador",
                            "Mudança",
                            "Referência",
                            "Valor anterior",
                            "Valor novo",
                            "Diferença",
                            "Unidade",
                            "Unidade da diferença",
                            "Snapshot anterior",
                            "Snapshot novo",
                        ],
                    )
                    st.download_button(
                        "Baixar histórico filtrado · CSV",
                        build_csv(filtered, csv_profile),
                        "historico_revisoes.csv",
                        "text/csv",
                    )
            st.caption(
                "Diferença = valor novo − valor anterior. Para taxas, a diferença é em pontos percentuais; nas demais séries, usa a unidade original. Novas observações não têm valor anterior nem diferença. O CSV preserva os valores decimais e os identificadores completos."
            )
        with st.expander("Comparações entre coletas, inclusive sem mudanças"):
            comparisons = pd.json_normalize(history_meta["comparisons"])
            st.dataframe(comparisons, hide_index=True, width="stretch")
            st.download_button(
                "Baixar registro de comparações · CSV",
                build_csv(comparisons, csv_profile),
                "comparacoes_coletas.csv",
                "text/csv",
            )
        with st.expander("Comparar duas coletas"):
            collection_dates = {
                history_meta["baseline_snapshot_id"]: history_meta["baseline_created_at"],
                **{item["snapshot_id"]: item["detected_at"] for item in history_meta["comparisons"]},
            }
            identifiers = list(collection_dates)
            def collection_label(identifier):
                moment = pd.Timestamp(collection_dates[identifier]).tz_convert("America/Sao_Paulo")
                return f"{moment:%d/%m/%Y %H:%M} · {identifier[:8]}"
            st.caption("Diferença líquida dos valores originais entre duas bases. Revisões intermediárias que se anulam não aparecem aqui. Horários de registro em Brasília.")
            with st.form("compare_collections_form"):
                left, right = st.columns(2)
                earlier = left.selectbox("Coleta inicial", identifiers[:-1], index=len(identifiers) - 2, format_func=collection_label, key="comparison_earlier")
                later = right.selectbox("Coleta final", identifiers[1:], index=len(identifiers) - 2, format_func=collection_label, key="comparison_later")
                compare_requested = st.form_submit_button("Comparar coletas", key="compare_collections_submit")
            if compare_requested:
                if identifiers.index(earlier) >= identifiers.index(later):
                    st.info("Escolha uma coleta inicial anterior à coleta final.")
                else:
                    try:
                        compared = compare_collections(history, history_meta, earlier, later)
                    except ValueError:
                        logging.getLogger(__name__).exception("Falha ao comparar coletas")
                        st.error("Não foi possível validar a comparação. Confira o histórico de revisões.")
                    else:
                        counts = st.columns(4)
                        counts[0].metric("Observações com diferença líquida", len(compared))
                        counts[1].metric("Indicadores afetados", compared.code.nunique())
                        counts[2].metric("Revisões líquidas", int(compared.event_type.eq("revision").sum()))
                        counts[3].metric("Observações adicionadas", int(compared.event_type.eq("added_observation").sum()))
                        if compared.empty:
                            st.info("Nenhuma diferença nos valores originais entre as duas coletas. Podem existir revisões intermediárias que se anularam.")
                        else:
                            view = compared.copy()
                            view["event_type"] = view.event_type.map({"revision": "Revisão líquida", "added_observation": "Observação adicionada"})
                            view["reference_date"] = pd.to_datetime(view.reference_date).dt.strftime("%m/%Y")
                            st.dataframe(view.rename(columns={
                                "code": "SGS", "name": "Indicador", "reference_date": "Referência",
                                "event_type": "Mudança", "old_value": "Valor inicial", "new_value": "Valor final",
                                "difference": "Diferença líquida", "unit": "Unidade", "difference_unit": "Unidade da diferença",
                                "previous_snapshot_id": "Coleta inicial", "snapshot_id": "Coleta final",
                            }), hide_index=True, width="stretch")
                        st.download_button("Baixar comparação · CSV", build_csv(compared, csv_profile),
                                           file_name=f"comparacao-{earlier}-{later}.csv", mime="text/csv", key="comparison_csv")
                        st.caption(f"Coleta inicial: {earlier} · Coleta final: {later}")
                        st.caption("Diferença = valor final − valor inicial. Taxas em p.p.; demais valores na unidade original. Novas observações não têm valor inicial. Adições incluem novos meses, lacunas preenchidas e séries incluídas. A comparação não altera a base publicada.")
elif page == "Dicionário e metodologia":
    st.caption("Fichas do catálogo associado à base publicada. Nenhum filtro altera os dados de origem.")
    query = st.text_input("Buscar por nome ou código SGS", key="dictionary_search").strip().casefold()
    matches = [s for s in specs if query in f"{s['code']} {s['name']} {s.get('official_name', '')}".casefold()]
    if not matches:
        st.info("Nenhum indicador encontrado. Tente outro nome ou código SGS.")
    else:
        code = st.selectbox(
            "Indicador", [s["code"] for s in matches],
            format_func=lambda c: f"{c} · {names[c]}", key="dictionary_code",
        )
        spec = by_code[code]
        st.markdown("#### " + spec.get("official_name", spec["name"]))
        st.write(spec.get("description") or "Conceito não informado no catálogo.")
        observed = df.loc[(df.code == code) & df.original.notna(), "date"]
        period = f"{observed.min():%m/%Y} – {observed.max():%m/%Y}" if not observed.empty else "Sem valores válidos"
        st.dataframe(pd.DataFrame([
            {"Campo": "Código SGS", "Informação": str(code)},
            {"Campo": "Unidade no painel", "Informação": spec["unit"]},
            {"Campo": "Unidade nos metadados oficiais", "Informação": spec.get("official_unit", "Não informada")},
            {"Campo": "Periodicidade de origem", "Informação": {"D": "Diária", "M": "Mensal", "Q": "Trimestral"}.get(spec["frequency"], spec["frequency"])},
            {"Campo": "Periodicidade no painel", "Informação": "Trimestral" if spec["frequency"] == "Q" else "Mensal"},
            {"Campo": "Tratamento temporal", "Informação": "Última observação de cada mês concluído; não é média mensal." if spec["frequency"] == "D" else "Referência mensal preservada, sem somar ou reponderar."},
            {"Campo": "Categoria", "Informação": spec["classification"]},
            {"Campo": "Segmento", "Informação": spec["segment"]},
            {"Campo": "Modalidade", "Informação": spec.get("modality", "Não informada")},
            {"Campo": "Recursos", "Informação": spec.get("resources", "Não informado")},
            {"Campo": "Período com valores na base", "Informação": period},
            {"Campo": "Metadados conferidos em", "Informação": spec.get("metadata_verified_at", "Não informado")},
        ]), hide_index=True, width="stretch")
        st.markdown(f"[Consultar fonte oficial e metadados]({spec['source_url']})")
        st.caption("Fonte: " + by_code[code].get("source", "Banco Central do Brasil / SGS"))
        st.markdown("#### Como interpretar")
        interpretations = {
            "stock": "Mede o saldo da carteira em uma data. Aumento do saldo não equivale ao volume de novos empréstimos do mês.",
            "flow": "Mede novas operações contratadas no mês. Não representa o saldo em aberto. Dias úteis e sazonalidade afetam comparações mensais.",
            "rate": "Leia o nível na unidade indicada. Mudanças são expressas em pontos percentuais: de 10% para 12% significa +2 p.p.",
            "index": "Mede evolução relativa da atividade. Não representa PIB em reais. A série IBC-Br selecionada já tem ajuste sazonal.",
            "variation": "O IPCA original é a inflação do mês. O acumulado em 12 meses compõe os fatores mensais; não soma as taxas.",
        }
        st.write(interpretations.get(spec.get("measure_type"), "Consulte o conceito oficial e a unidade da série."))
        st.markdown("#### Transformações disponíveis")
        st.dataframe(pd.DataFrame([
            {"Transformação": labels[m], "Unidade": unit_for(code, m), "Cálculo e leitura": formulas[m]}
            for m in spec["allowed_transforms"]
        ]), hide_index=True, width="stretch")
        st.markdown("#### Limitações e comparabilidade")
        for limitation in spec.get("limitations", []):
            st.write("• " + limitation)
        st.caption("A observação do catálogo sobre reconsulta de 18 meses se refere ao modo incremental. O job diário atual faz coleta completa do período configurado. A data da coleta não é a data de publicação original do Bacen.")
        st.caption(f"Snapshot: {manifest['snapshot_id']} · Mês-base dos valores reais: {manifest.get('price_base_month') or 'Indisponível'}")
    with st.expander("Metodologia econômica completa", expanded=False):
        st.markdown((ROOT / "docs/metodologia.md").read_text())
    st.download_button(
        "Baixar catálogo da base publicada · JSON",
        json.dumps(specs, ensure_ascii=False, indent=2).encode("utf-8"),
        "dicionario_indicadores.json", "application/json",
    )
else:
    st.subheader("Monitoramento da atualização")
    st.write(health_message)

    def local_time(value):
        return (
            pd.Timestamp(value)
            .tz_convert("America/Sao_Paulo")
            .strftime("%d/%m/%Y %H:%M")
            if value
            else "Não registrado"
        )

    monitor = operational or {}
    c1, c2, c3 = st.columns(3)
    c1.metric("Última tentativa · Brasília", local_time(monitor.get("started_at")))
    c2.metric(
        "Último sucesso · Brasília",
        local_time(monitor.get("last_success_at") or manifest["created_at"]),
    )
    duration = monitor.get("duration_seconds")
    c3.metric(
        "Duração da tentativa",
        f"{duration} s" if duration is not None else "Não registrada",
    )
    if monitor.get("failed_series"):
        st.warning(
            "Séries com falha na última tentativa: "
            + ", ".join(str(code) for code in monitor["failed_series"])
        )
    if monitor.get("stage"):
        st.caption("Etapa registrada: " + monitor["stage"])
    st.caption(
        "Coleta diária prevista às 19h17 de Brasília. Alerta operacional após 30 horas sem sucesso. A duração inclui preparação, testes e coleta, até a validação; não inclui o envio ao GitHub."
    )
    st.markdown(
        "[Consultar execuções e diagnóstico no GitHub Actions](https://github.com/lukasmonken/observatorio-credito-brasil/actions)"
    )
    st.subheader("Atualidade das séries")
    freshness = source_freshness(
        df, specs, datetime.now(ZoneInfo("America/Sao_Paulo")).date(),
        manifest["summary"].get("release_calendar"),
    )
    st.dataframe(pd.DataFrame(freshness), hide_index=True, width="stretch")
    st.caption(
        "Contagem a partir do fim do mês ou trimestre. A data limite indica até quando aguardar a próxima referência. "
        "A agenda do BCB é uma previsão por grupo. Ultrapassar o limite indica que vale conferir a série."
    )
    st.subheader("Base publicada")
    st.write(
        f"Execução: {manifest['summary']['successes']} séries atualizadas; {manifest['summary']['failures']} falhas. Mês-base dos valores reais: {manifest['price_base_month']}."
    )
    st.dataframe(
        pd.DataFrame(
            [
                dict(
                    SGS=s["code"],
                    Indicador=s["name"],
                    Unidade=s["unit"],
                    Frequência=s["frequency"],
                    Início=s["coverage_observed"]["start"],
                    Fim=s["coverage_observed"]["end"],
                    Fonte=s["source_url"],
                )
                for s in specs
            ]
        ),
        width="stretch",
        hide_index=True,
    )
    st.subheader("Validações da execução")
    st.dataframe(quality, width="stretch", hide_index=True)
    with st.expander("Metodologia econômica", expanded=True):
        st.markdown((ROOT / "docs/metodologia.md").read_text())
    with st.expander("Catálogo completo e limitações"):
        st.json(specs)
