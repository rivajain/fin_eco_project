"""Tests for the exact race backend, with real bundled observations."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"backend"))
import numpy as np
import pytest
from dataset import load_dataset, read_level
from models.ols import ASSETS
from evaluation import rolling_evaluation, fit_next_forecast, mean_metrics, _fit_at_origin
from fastapi.testclient import TestClient
from main import app

@pytest.mark.parametrize("asset",["brent","wti","gold"])
def test_source_and_full_250(asset):
    data=load_dataset(asset)
    observed=read_level(ASSETS[asset])
    actual=100*np.log(observed).diff()
    assert np.allclose(data["returns"],actual.loc[data["dates"]])
    assert len(data["returns"])>=1000
    assert len(data["features"])>=5
    response=TestClient(app).post("/race",json={"asset":asset,"window":250,"evaluation_size":250,
                       "horizon":1,"scheme":"rolling","arima_order":[1,0,0]})
    assert response.status_code==200,response.text[:500]
    result=response.json()
    rows=result["forecasts"]
    assert len(rows)==250
    assert rows[-1]["target_date"]==data["dates"][-1]
    assert all(r["origin_date"]<r["target_date"] for r in rows)
    assert [r["actual"] for r in rows]==data["returns"][-250:]
    assert all(r["OLS"]==r["OLS_GARCH_mean"] and r["ARIMA"]==r["ARIMA_GARCH_mean"] for r in rows)
    assert all(r["OLS_GARCH_variance"]>0 and r["ARIMA_GARCH_variance"]>0 for r in rows)
    assert all(np.isfinite(r[k]) for r in rows for k in ("OLS","ARIMA","OLS_GARCH_variance","ARIMA_GARCH_variance"))
    a=np.asarray([r["actual"] for r in rows])
    for key,m in result["mean_race"].items():
        pred=np.asarray([r[key] for r in rows])
        mse=np.mean((a-pred)**2)
        assert m["MSE"]==pytest.approx(mse)
        assert m["RMSE"]==pytest.approx(np.sqrt(mse))
        assert m["R2"]==pytest.approx(1-np.sum((a-pred)**2)/np.sum((a-a.mean())**2))
    print(asset, {k:tuple(round(v[m],6) for m in ("RMSE","MSE","R2")) for k,v in result["mean_race"].items()},result["fit_warnings"])
    
@pytest.mark.parametrize("horizon,scheme",[(1,"rolling"),(5,"rolling"),(5,"expanding")])
def test_no_future_leakage(horizon,scheme):
    d=load_dataset("gold")
    y,x=np.asarray(d["returns"]),np.asarray(d["exog"])
    origin=300
    a=_fit_at_origin(y,x,origin,250,scheme,horizon,(1,0,0),"t")
    y2=y.copy();x2=x.copy();y2[origin:]+=1000;x2[origin:]+=1000
    b=_fit_at_origin(y2,x2,origin,250,scheme,horizon,(1,0,0),"t")
    assert a==b
    start=origin-250 if scheme=="rolling" else 0
    train_y=y[start+horizon:origin]
    train_x=x[start:origin-horizon]
    beta=np.linalg.lstsq(np.c_[np.ones(len(train_x)),train_x],train_y,rcond=None)[0]
    assert a["OLS"]==pytest.approx(np.r_[1,x[origin-1]]@beta)
    r=rolling_evaluation(y,x,250,20,horizon,scheme,dates=d["dates"])
    assert len(r["forecasts"])==20
    assert r["forecasts"][-1]["target_index"]==len(y)-1
    assert all(rw["target_index"]-rw["origin_index"]==horizon-1 for rw in r["forecasts"])

def test_errors_and_latest():
    d=load_dataset("wti")
    with pytest.raises(ValueError):rolling_evaluation(d["returns"][:300],d["exog"][:300],250,250)
    with pytest.raises(ValueError):rolling_evaluation(d["returns"],d["exog"],250,250,arima_order=(5,0,5))
    assert mean_metrics([0,0],[0,0])["R2"] is None
    r=fit_next_forecast(d["returns"],d["exog"],250,5)
    assert r["OLS"]==r["OLS_GARCH_mean"]
    assert r["ARIMA"]==r["ARIMA_GARCH_mean"]
    assert r["ARIMA_GARCH_variance"]>0
