"""Rolling/expanding out-of-sample forecasting toolkit.

Returns use percentage-point units (for example, 1.0 means a 1% return).
Exogenous row x[t] describes information at observation t, used only for later targets.
"""
from __future__ import annotations

import numpy as np

from models.arima import fit_model
from models.garch import forecast_variance
from models.ols import fit_forecast as ols_fit_forecast

EPS = 1e-12


def rmse(actual, forecast):
    a, f = np.asarray(actual, float), np.asarray(forecast, float)
    return float(np.sqrt(np.mean((a - f) ** 2)))


def mae(actual, forecast):
    a, f = np.asarray(actual, float), np.asarray(forecast, float)
    return float(np.mean(np.abs(a - f)))


def qlike(realized_variance, forecast_variance):
    rv = np.maximum(np.asarray(realized_variance, float), EPS)
    fv = np.maximum(np.asarray(forecast_variance, float), EPS)
    return float(np.mean(np.log(fv) + rv / fv))


def dm_test(loss_a, loss_b, horizon=1):
    """Two-sided DM test with a Bartlett HAC estimate (lag h-1)."""
    d = np.asarray(loss_a, float) - np.asarray(loss_b, float)
    d = d[np.isfinite(d)]
    n = len(d)
    if n < 3:
        return {"statistic": None, "p_value": None, "mean_loss_difference": None, "n": n}
    mean = float(d.mean())
    centered = d - mean
    lag = min(max(int(horizon) - 1, 0), n - 1)
    long_run = float(np.dot(centered, centered) / n)
    for k in range(1, lag + 1):
        gamma = float(np.dot(centered[k:], centered[:-k]) / n)
        long_run += 2 * (1 - k / (lag + 1)) * gamma
    if long_run <= EPS:
        return {"statistic": None, "p_value": None, "mean_loss_difference": mean, "n": n}
    variance = long_run / n
    statistic = mean / np.sqrt(variance)
    from math import erf, sqrt
    p_value = 2 * (1 - (0.5 * (1 + erf(abs(statistic) / sqrt(2)))))
    return {
        "statistic": float(statistic),
        "p_value": float(np.clip(p_value, 0, 1)),
        "mean_loss_difference": mean,
        "n": n,
    }


def _validate(returns, exog, window, horizon, scheme, order):
    y, x = np.asarray(returns, float), np.asarray(exog, float)
    if y.ndim != 1 or x.ndim != 2 or len(y) != len(x) or x.shape[1] < 2:
        raise ValueError("Returns and at least two explanatory columns must align.")
    if not np.isfinite(y).all() or not np.isfinite(x).all():
        raise ValueError("Inputs must be finite.")
    if scheme not in ("rolling", "expanding") or not 1 <= horizon <= 5:
        raise ValueError("Invalid scheme or horizon.")
    if window < 60 or len(y) < window or window - horizon <= x.shape[1] + 1:
        raise ValueError("Not enough training observations.")
    if len(order) != 3 or order[1] != 0 or not all(0 <= v <= 3 for v in order):
        raise ValueError("Use ARIMA(p,0,q) with p and q from 0 to 3 for return data.")
    return y, x


def _fit_at_origin(y, x, origin, window, scheme, horizon, order, distribution):
    """Origin is the first unseen observation; x[origin-1] is the last known row.

    Direct OLS uses pairs (X[t-h], y[t]) with t strictly before origin.
    Hybrids use the SAME fitted mean, not a second fit or a variance as a return.
    """
    start = origin - window if scheme == "rolling" else 0
    y_train = y[start:origin]
    x_train = x[start:origin]
    ols_mean, ols_resid = ols_fit_forecast(y_train[horizon:], x_train[:-horizon], x_train[-1])
    ar = fit_model(y_train, order)
    ar_mean = float(np.asarray(ar.forecast(steps=horizon))[-1])
    # ARMA forecast-error variance includes future innovations propagated through
    # the mean model's impulse response, not merely the last innovation variance.
    innovation_var, garch_ok = forecast_variance(
        np.asarray(ar.resid)[max(1, int(ar.loglikelihood_burn)):], horizon,
        distribution, full=True)
    psi = np.asarray(ar.impulse_responses(steps=horizon - 1), dtype=float)
    ar_var = float(np.dot(psi[:horizon] ** 2, innovation_var[::-1]))
    ols_var, ols_ok = forecast_variance(ols_resid, horizon, distribution, full=True)
    row = {
        "OLS": ols_mean, "ARIMA": ar_mean,
        "OLS_GARCH_mean": ols_mean, "ARIMA_GARCH_mean": ar_mean, "Naive": 0.0,
        "OLS_GARCH_variance": float(ols_var[-1]), "ARIMA_GARCH_variance": max(ar_var, EPS),
        "Historical_variance": max(float(np.var(y_train, ddof=1)), EPS),
        "Historical_second_moment": max(float(np.mean(y_train**2)), EPS),
        "training_observations": len(y_train),
        "converged": {"ARIMA": bool(ar.mle_retvals.get("converged", True)),
                      "ARIMA_GARCH": bool(garch_ok), "OLS_GARCH": bool(ols_ok)},
    }
    if not all(np.isfinite(v) for v in row.values() if isinstance(v, (float, int))):
        raise ValueError("A model produced a non-finite estimate.")
    return row


def mean_metrics(actual, forecast, baseline=None):
    a, f = np.asarray(actual, float), np.asarray(forecast, float)
    losses = (a-f)**2
    mse = float(losses.mean())
    tss = float(np.sum((a-a.mean())**2))
    b = np.zeros_like(a) if baseline is None else np.asarray(baseline, float)
    b_mse = float(np.mean((a-b)**2))
    b_mae = mae(a,b)
    return {
        "RMSE": float(np.sqrt(mse)), "MSE": mse, "MAE": mae(a,f),
        "R2": 1 - float(losses.sum()) / tss if tss > EPS else None,
        "R2_vs_Naive": 1 - mse / b_mse if b_mse > EPS else None,
        "RMSE_loss_ratio_vs_Naive": float(np.sqrt(mse/b_mse)) if b_mse > EPS else None,
        "RMSE_vs_Naive_pct": float(100*np.sqrt(mse/b_mse)) if b_mse > EPS else None,
        "MAE_loss_ratio_vs_Naive": mae(a,f)/b_mae if b_mae > EPS else None,
        "MAE_vs_Naive_pct": 100*mae(a,f)/b_mae if b_mae > EPS else None,
        "directional_accuracy_pct": float(100*np.mean(np.sign(a)==np.sign(f))),
        "cumulative_squared_loss": float(losses.sum()),
    }


def volatility_scores(records, returns, window, scheme, horizon):
    """Score the conditional second moment, with per-date QLIKE DM tests.

    This also attaches the actual historical second-moment benchmark used in
    scoring so the exported forecasts can reproduce the metrics exactly.
    """
    y = np.asarray(returns, float)
    rv = np.asarray([r["realized_variance_proxy"] for r in records], float)
    for row in records:
        origin = row["origin_index"]
        start = origin - window if scheme == "rolling" else 0
        row["Historical_second_moment"] = max(float(np.mean(y[start:origin]**2)), EPS)
    estimates = {
        "ARIMA_GARCH": np.array([r["ARIMA_GARCH_variance"] + r["ARIMA_GARCH_mean"]**2 for r in records]),
        "OLS_GARCH": np.array([r["OLS_GARCH_variance"] + r["OLS_GARCH_mean"]**2 for r in records]),
        "Historical_Variance_Naive": np.array([r["Historical_second_moment"] for r in records]),
    }
    losses = {k: np.log(np.maximum(v, EPS)) + np.maximum(rv, EPS)/np.maximum(v, EPS)
              for k,v in estimates.items()}
    vol = {k: {"Variance_RMSE": rmse(rv,v), "Variance_MSE": float(np.mean((rv-v)**2)),
               "QLIKE": float(np.mean(losses[k]))} for k,v in estimates.items()}
    base = vol["Historical_Variance_Naive"]
    for k in ("ARIMA_GARCH", "OLS_GARCH"):
        vol[k]["Variance_RMSE_vs_Naive_pct"] = 100 * vol[k]["Variance_RMSE"] / max(base["Variance_RMSE"], EPS)
        vol[k]["QLIKE_difference_vs_historical"] = vol[k]["QLIKE"] - base["QLIKE"]
    vol_dm = {
        "OLS_GARCH_vs_Historical": dm_test(losses["OLS_GARCH"], losses["Historical_Variance_Naive"], horizon),
        "ARIMA_GARCH_vs_Historical": dm_test(losses["ARIMA_GARCH"], losses["Historical_Variance_Naive"], horizon),
        "OLS_GARCH_vs_ARIMA_GARCH": dm_test(losses["OLS_GARCH"], losses["ARIMA_GARCH"], horizon),
    }
    return vol, vol_dm


def rolling_evaluation(returns, exog, window=250, evaluation_size=250,
                       horizon=1, scheme="rolling", arima_order=(1, 0, 0),
                       garch_distribution="t", dates=None):
    y, x = _validate(returns, exog, window, horizon, scheme, arima_order)
    first_origin = len(y) - int(evaluation_size) - horizon + 1
    if evaluation_size < 20 or first_origin < window:
        raise ValueError(f"Need at least {window + evaluation_size + horizon - 1} aligned observations for these settings; received {len(y)}.")
    if dates is not None and len(dates) != len(y):
        raise ValueError("Dates must align to returns.")
    records = []
    for origin in range(first_origin, len(y) - horizon + 1):
        target = origin + horizon - 1
        row = _fit_at_origin(y, x, origin, window, scheme, horizon, arima_order, garch_distribution)
        actual = float(y[target])
        row.update(origin_index=origin, target_index=target, actual=actual,
                   realized_variance_proxy=actual**2)
        if dates is not None:
            row.update(origin_date=dates[origin-1], target_date=dates[target])
        records.append(row)

    actual = np.asarray([r["actual"] for r in records])
    names = ("OLS", "ARIMA", "ARIMA_GARCH_mean", "OLS_GARCH_mean", "Naive")
    forecasts = {n: np.asarray([r[n] for r in records]) for n in names}
    mean_scores = {n: mean_metrics(actual, f) for n, f in forecasts.items()}
    vol, vol_dm = volatility_scores(records, y, window, scheme, horizon)
    losses = {n: (actual-f)**2 for n, f in forecasts.items()}
    dm = {f"{n}_vs_Naive": dm_test(losses[n], losses["Naive"], horizon) for n in names[:-1]}
    dm["OLS_vs_ARIMA"] = dm_test(losses["OLS"], losses["ARIMA"], horizon)
    return {
        "units": {"returns":"percentage points", "MSE":"percentage points squared", "R2":"unitless", "variance":"percentage points squared"},
        "design": {"scheme":scheme, "window":window, "evaluation_size":len(records), "horizon":horizon,
                   "arima_order":list(arima_order), "first_target_index":records[0]["target_index"],
                   "last_target_index":records[-1]["target_index"], "target":"daily log return h observations ahead",
                   "first_target_date":records[0].get("target_date"), "last_target_date":records[-1].get("target_date")},
        "mean_race":mean_scores, "volatility_race":vol, "die-bold_mariano":dm, "volatility_dm": vol_dm, "forecasts":records,
        "fit_warnings": {k:sum(not r["converged"][k] for r in records) for k in records[0]["converged"]},
    }


def fit_next_forecast(returns, exog, window=250, horizon=1, arima_order=(1,0,0),
                     ols_weights=None, scheme="rolling"):
    if ols_weights is not None:
        raise ValueError("Manual weights are not fitted OLS; remove them for the official race.")
    y,x = _validate(returns, exog, window, horizon, scheme, arima_order)
    result = _fit_at_origin(y,x,len(y),window,scheme,horizon,arima_order,"t")
    return {**result, "window":window, "horizon":horizon, "scheme":scheme}
