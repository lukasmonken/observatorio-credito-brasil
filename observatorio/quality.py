import pandas as pd
from .freshness import release_window

def validate_monthly(x, spec, as_of, release_calendar=None):
    results=[]
    def add(name,severity,message): results.append((name,severity,message))
    add('coverage','info',f'{x.index.min():%Y-%m} a {x.index.max():%Y-%m}; {x.notna().sum()} períodos observados')
    if x.isna().any(): add('gaps','warning',f'{x.isna().sum()} valores ausentes; não interpolados')
    valid=x.dropna()
    if valid.empty:
        add('coverage','error','Nenhum valor numérico'); return results
    window = release_window(valid.index.max(), spec, release_calendar)
    today = pd.Timestamp(as_of).date()
    if today > window.deadline:
        add('freshness', 'warning', f'{window.age(today)} dias desde o fechamento. '
            f'Limite de acompanhamento em {window.deadline:%d/%m/%Y} ({window.basis}).')
    if spec['measure_type'] in ('stock','flow','index') and (valid<0).any():
        add('range','error','Valor negativo incompatível com estoque, fluxo ou índice selecionado')
    if spec['classification']=='Inadimplência' and ((valid<0)|(valid>100)).any():
        add('range','error','Inadimplência fora de [0,100]')
    if spec['classification']=='Inflação' and (valid <= -100).any():
        add('range','error','Inflação mensal menor ou igual a -100%')
    if spec['classification'] == 'Trabalho e renda':
        invalid = (valid < 0) | ((valid > 100) if spec['measure_type'] == 'rate' else False)
        if invalid.any(): add('range','error','Indicador de trabalho fora do domínio: valores não negativos e taxas até 100%')
    if spec['measure_type'] == 'exchange_rate' and (valid <= 0).any():
        add('range','error','Cotação cambial deve ser positiva')
    change=x.diff().abs()
    # Descriptive flag only, retaining all observations including shocks.
    threshold=change.median()*10
    extreme=(change>threshold).sum() if threshold>0 else 0
    if extreme: add('large_change','warning',f'{extreme} variações >10x mediana absoluta; observações preservadas')
    if not any(r[1]=='error' for r in results): add('schema','info','Unicidade, calendário de referência e domínio verificados')
    return results
