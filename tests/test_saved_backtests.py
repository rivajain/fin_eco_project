"""Verify every published replay against the actual data and metric definitions."""
import json
from pathlib import Path
import numpy as np
import pytest

DATA = Path(__file__).resolve().parents[1] / "public" / "data"
PRESETS = json.loads((DATA / "presets.json").read_text())
KEYS = ["OLS", "ARIMA", "OLS_GARCH_mean", "ARIMA_GARCH_mean", "Naive"]

@pytest.mark.parametrize("asset", ["brent","wti","gold"])
@pytest.mark.parametrize("h", [1,5])
@pytest.mark.parametrize("preset", PRESETS)
def test_published_replay(asset,h,preset):
    raw = json.loads((DATA/"datasets"/f"{asset}.json").read_text())
    result = json.loads((DATA/"backtests"/f"{asset}-{preset['id']}-h{h}.json").read_text())
    design, forecasts = result["design"], result["forecasts"]
    assert result["asset"] == asset
    assert design["horizon"] == h
    assert len(forecasts) == preset["evaluation_size"]
    for field in ("window","evaluation_size","scheme","arima_order"):
        assert design[field] == preset[field]
    lookup = {date:i for i,date in enumerate(raw["dates"])}
    for row in forecasts:
        i = lookup[row["target_date"]]
        origin = lookup[row["origin_date"]]
        assert i-origin == h
        assert np.isclose(row["actual"], raw["returns"][i])
        assert row["OLS_GARCH_mean"] == row["OLS"]
        assert row["ARIMA_GARCH_mean"] == row["ARIMA"]
        assert row["OLS_GARCH_variance"] > 0 and row["ARIMA_GARCH_variance"] > 0
    actual = np.array([row["actual"] for row in forecasts])
    for key in KEYS:
        e = actual - np.array([row[key] for row in forecasts])
        mse = np.mean(e**2)
        score = result["mean_race"][key]
        assert np.isclose(score["RMSE"],np.sqrt(mse))
        assert np.isclose(score["MSE"],mse)
        assert np.isclose(score["MAE"],np.mean(abs(e)))
        assert np.isclose(score["R2"],1-np.sum(e**2)/np.sum((actual-actual.mean())**2))
    historical = np.array([row["Historical_second_moment"] for row in forecasts])
    qlike = {}
    for key, pred in [
        ("OLS_GARCH", np.array([r["OLS_GARCH_variance"] + r["OLS_GARCH_mean"]**2 for r in forecasts])),
        ("ARIMA_GARCH", np.array([r["ARIMA_GARCH_variance"] + r["ARIMA_GARCH_mean"]**2 for r in forecasts])),
        ("Historical_Variance_Naive",historical),
    ]:
        qlike[key] = np.log(pred)+np.maximum(actual**2,1e-12)/pred
        score=result["volatility_race"][key]
        assert np.isclose(score["Variance_MSE"],np.mean((actual**2-pred)**2))
        assert np.isclose(score["QLIKE"],np.mean(qlike[key]))
    dm=result["volatility_dm"]
    assert np.isclose(dm["OLS_GARCH_vs_Historical"]["mean_loss_difference"],np.mean(qlike["OLS_GARCH"]-qlike["Historical_Variance_Naive"]))
    assert all(v["n"]==preset["evaluation_size"] for v in dm.values())
