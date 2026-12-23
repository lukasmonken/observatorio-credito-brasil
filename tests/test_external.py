from datetime import date

import pandas as pd
import pytest

from observatorio.config import catalog
from observatorio.quality import validate_monthly
from observatorio.transform import indicators


def specs():
    return [s for s in catalog() if s['classification'] == 'Setor externo e câmbio']


def test_external_catalog_concepts():
    assert {s['code'] for s in specs()} == {3698, 3546, 22708, 22709, 22707, 22701}
    for s in specs():
        assert s['refresh_full_history'] and s['frequency'] == 'M'
        assert 'real' not in s['allowed_transforms']
        assert ('sum12' in s['allowed_transforms']) == (s['measure_type'] in ('flow','balance'))
        if s['measure_type'] == 'balance':
            assert not {'yoy_pct','base100','mom_pct'} & set(s['allowed_transforms'])


def test_flow_sums_require_complete_calendar_and_preserve_deficits():
    spec = next(s for s in specs() if s['code'] == 22701)
    x = pd.Series(-10.0, index=pd.date_range('2024-01-01',periods=25,freq='MS'))
    result = indicators(x,spec)
    assert result.loc['2024-12-01','sum12'] == -120
    assert result.loc['2025-01-01','sum_ytd'] == -10
    assert result.loc['2024-11-01','sum_ytd'] == -110
    assert pd.isna(result.loc['2024-11-01','sum12'])
    x = x.drop(pd.Timestamp('2024-05-01'))
    result = indicators(x,spec)
    assert pd.isna(result.loc['2024-12-01','sum_ytd'])
    assert pd.isna(result.loc['2025-04-01','sum12'])
    assert result.loc['2025-05-01','sum12'] == -120
    assert pd.isna(indicators(x.iloc[2:], spec).loc['2024-04-01','sum_ytd'])
    x.iloc[-1] = 0
    assert indicators(x,spec).iloc[-1].sum_ytd == 0


@pytest.mark.parametrize('code,value,error',[(22701,-100,False),(22707,-100,False),(22708,-1,True),(22709,0,False),(3546,-1,True),(3698,0,True),(3698,-1,True)])
def test_external_domains(code,value,error):
    spec = next(s for s in specs() if s['code']==code)
    result = validate_monthly(pd.Series([value],index=pd.to_datetime(['2026-01-01'])),spec,date(2026,2,1))
    assert any(level=='error' for _,level,_ in result) == error
