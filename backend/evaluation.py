"""Rolling/expanding out-of-sample forecasting toolkit.

Returns use percentage-point units (for example, 1.0 means a 1% return).
Exogenous variables must be aligned so x[t] is known before forecasting y[t].
"""
from __future__ import annotations

import numpy as np

from models.arima import fit_forecast as arima_fit_forecast
from models.garch_ols import fit_forecast as ols_garch_fit_forecast
from models.ols import fit_forecast as ols_fit_forecast

EPS = 1e-12


def _arima_garch_forecast(returns, order, distribution, horizon):

    from models.garch_arima import forecast_one
    return forecast_one(returns, order, distribution, horizon)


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
    variance = max(long_run / n, EPS)
    statistic = mean / np.sqrt(variance)
    from math import erf, sqrt
    p_value = 2 * (1 - (0.5 * (1 + erf(abs(statistic) / sqrt(2)))))
    return {
        "statistic": float(statistic),
        "p_value": float(np.clip(p_value, 0, 1)),
        "mean_loss_difference": mean,
        "n": n,
    }


def rolling_evaluation(returns, exog, window=500, evaluation_size=250,
                       horizon=1, scheme="expanding", arima_order=(1, 0, 1),
                       garch_distribution="t"):
    """Evaluate five mean forecasts and two GARCH variance forecasts OOS."""
    y = np.asarray(returns, float)
    x = np.asarray(exog, float)
    if y.ndim != 1 or x.ndim != 2 or len(y) != len(x) or x.shape[1] < 2:
        raise ValueError("returns must be 1D; exog must align and contain >=2 columns.")
    if not np.isfinite(y).all() or not np.isfinite(x).all():
        raise ValueError("Inputs contain NaN/inf. Resolve missing data before modeling.")
    if scheme not in {"rolling", "expanding"}:
        raise ValueError("scheme must be rolling or expanding.")
    if window < 60 or window >= len(y):
        raise ValueError("window must be >=60 and less than sample length.")
    if horizon < 1 or horizon >= len(y):
        raise ValueError("horizon must be positive and shorter than the sample.")

    eval_size = int(evaluation_size)
    if eval_size < 1:
        raise ValueError("evaluation_size must be positive.")
    first_origin = max(window, len(y) - eval_size)
    records = []
    for origin in range(first_origin, len(y) - horizon + 1):
        start = max(0, origin - window) if scheme == "rolling" else 0
        train_y = y[start:origin]
        train_x = x[start:origin]
        target = origin + horizon - 1
        next_x = x[origin]

        ols_mean, ols_resid = ols_fit_forecast(train_y, train_x, next_x)
        arima_mean, arima_resid = arima_fit_forecast(train_y, arima_order, horizon)
        arima_garch_mean, arima_garch_var = _arima_garch_forecast(
            train_y, arima_order, garch_distribution, horizon
        )
        ols_garch_mean, ols_garch_var = ols_garch_fit_forecast(
            train_y, train_x, next_x, horizon, garch_distribution
        )

        actual = float(y[target])
        records.append({
            "origin_index": int(origin),
            "target_index": int(target),
            "actual": actual,
            "OLS": ols_mean,
            "ARIMA": arima_mean,
            "ARIMA_GARCH_mean": arima_garch_mean,
            "OLS_GARCH_mean": ols_garch_mean,
            "Naive": 0.0,
            "ARIMA_GARCH_variance": arima_garch_var,
            "OLS_GARCH_variance": ols_garch_var,
            "realized_variance_proxy": max(actual ** 2, EPS),
        })

    if not records:
        raise ValueError("No forecasts produced; revise window, evaluation size, or horizon.")

    actual = np.asarray([row["actual"] for row in records])
    model_names = ("OLS", "ARIMA", "ARIMA_GARCH_mean", "OLS_GARCH_mean", "Naive")
    forecasts = {name: np.asarray([row[name] for row in records]) for name in model_names}
    losses = {name: (actual - forecasts[name]) ** 2 for name in model_names}
    naive_rmse = max(rmse(actual, forecasts["Naive"]), EPS)
    naive_mae = max(mae(actual, forecasts["Naive"]), EPS)

    mean_scores = {}
    for name in model_names:
        forecast = forecasts[name]
        model_rmse = rmse(actual, forecast)
        model_mae = mae(actual, forecast)
        mean_scores[name] = {
            "RMSE": model_rmse,
            "MAE": model_mae,
            "RMSE_loss_ratio_vs_Naive": model_rmse / naive_rmse,
            "RMSE_vs_Naive_pct": 100 * model_rmse / naive_rmse,
            "MAE_loss_ratio_vs_Naive": model_mae / naive_mae,
            "MAE_vs_Naive_pct": 100 * model_mae / naive_mae,
            "directional_accuracy_pct": float(
                100 * np.mean(np.sign(actual) == np.sign(forecast))
            ),
            "cumulative_squared_loss": float(np.sum(losses[name])),
        }

    realized_variance = np.asarray([row["realized_variance_proxy"] for row in records])
    arima_garch_variance = np.asarray(
        [row["ARIMA_GARCH_variance"] for row in records]
    )
    ols_garch_variance = np.asarray([row["OLS_GARCH_variance"] for row in records])
    historical_variance = []
    for row in records:
        origin = row["origin_index"]
        start = max(0, origin - window) if scheme == "rolling" else 0
        historical_variance.append(max(float(np.var(y[start:origin], ddof=1)), EPS))
    historical_variance = np.asarray(historical_variance)

    variance_scores = {}
    for name, variance in (
        ("ARIMA_GARCH", arima_garch_variance),
        ("OLS_GARCH", ols_garch_variance),
        ("Historical_Variance_Naive", historical_variance),
    ):
        variance_scores[name] = {
            "Variance_RMSE": rmse(realized_variance, variance),
            "QLIKE": qlike(realized_variance, variance),
        }
    baseline = variance_scores["Historical_Variance_Naive"]
    for name in ("ARIMA_GARCH", "OLS_GARCH"):
        variance_scores[name]["Variance_RMSE_vs_Naive_pct"] = (
            100 * variance_scores[name]["Variance_RMSE"]
            / max(baseline["Variance_RMSE"], EPS)
        )
        variance_scores[name]["QLIKE_difference_vs_historical"] = (
            variance_scores[name]["QLIKE"] - baseline["QLIKE"]
        )

    dm = {
        f"{name}_vs_Naive": dm_test(losses[name], losses["Naive"], horizon)
        for name in model_names[:-1]
    }
    dm["OLS_vs_ARIMA"] = dm_test(losses["OLS"], losses["ARIMA"], horizon)
    return {
        "units": {
            "returns": "percentage points",
            "RMSE_MAE": "percentage points",
            "variance": "percentage-points squared",
            "relative_metrics": "percent",
        },
        "design": {
            "scheme": scheme,
            "window": int(window),
            "evaluation_size": len(records),
            "horizon": int(horizon),
            "arima_order": list(arima_order),
            "first_target_index": records[0]["target_index"],
            "last_target_index": records[-1]["target_index"],
        },
        "mean_race": mean_scores,
        "volatility_race": variance_scores,
        "die-bold_mariano": dm,
        "forecasts": records,
    }


def fit_next_forecast(returns, exog, window=500, horizon=1, arima_order=(1, 0, 1),
                     ols_weights=None):
    y = np.asarray(returns, float)
    x = np.asarray(exog, float)
    if y.ndim != 1 or x.ndim != 2 or len(y) != len(x) or x.shape[1] < 2:
        raise ValueError("returns and exog must align; exog needs at least 2 columns.")
    if len(y) < 60 or not np.isfinite(y).all() or not np.isfinite(x).all():
        raise ValueError("At least 60 finite observations are required.")
    start = max(0, len(y) - window)
    train_y, train_x = y[start:], x[start:]
    next_x = x[-1]
    ols_mean, _ = ols_fit_forecast(train_y, train_x, next_x)
    if ols_weights is not None:
        weights = np.asarray(ols_weights, dtype=float)
        if weights.shape != (3,) or len(train_y) < 3:
            raise ValueError("Manual OLS weights require three coefficients and three returns.")
        ols_mean = float(np.dot(weights, train_y[-1:-4:-1]))
    arima_mean, _ = arima_fit_forecast(train_y, arima_order, horizon)
    arima_garch_mean, arima_garch_var = _arima_garch_forecast(
        train_y, arima_order, "t", horizon
    )
    ols_garch_mean, ols_garch_var = ols_garch_fit_forecast(
        train_y, train_x, next_x, horizon, "t"
    )
    return {
        "OLS": ols_mean,
        "ARIMA": arima_mean,
        "ARIMA_GARCH_mean": arima_garch_mean,
        "OLS_GARCH_mean": ols_garch_mean,
        "Naive": 0.0,
        "ARIMA_GARCH_variance": arima_garch_var,
        "OLS_GARCH_variance": ols_garch_var,
        "training_observations": len(train_y),
        "window": window,
        "horizon": horizon,
    }
