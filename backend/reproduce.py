"""Reproduce the Joceline OLS and Fran ARIMA results for all three assets.

Run from the repository root:
    python backend/reproduce.py --asset all --scheme both

Source price data is read from backend/data/raw. All return forecasts and errors
are reported in percentage points; variance forecasts are in percentage-points squared.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

BACKEND_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(BACKEND_DIR))

from evaluation import dm_test, mae, qlike, rmse
from models import arima, garch_arima, garch_ols, ols

OUT_DIR = BACKEND_DIR / "models" / "outputs"
ASSETS = ("brent", "wti", "gold")


def _scores(forecasts: pd.DataFrame, horizon: int) -> dict:
    actual = forecasts["actual"].to_numpy(dtype=float)
    mean_models = {
        "OLS": forecasts["ols"].to_numpy(dtype=float),
        "ARIMA": forecasts["arima"].to_numpy(dtype=float),
        "ARIMA_GARCH": forecasts["arima_garch_mean"].to_numpy(dtype=float),
        "OLS_GARCH": forecasts["ols_garch_mean"].to_numpy(dtype=float),
        "Zero": forecasts["zero"].to_numpy(dtype=float),
    }
    mean_scores = {}
    squared_errors = {}
    for name, predicted in mean_models.items():
        squared_errors[name] = (actual - predicted) ** 2
        model_rmse = rmse(actual, predicted)
        model_mae = mae(actual, predicted)
        zero_rmse = max(rmse(actual, mean_models["Zero"]), 1e-12)
        zero_mae = max(mae(actual, mean_models["Zero"]), 1e-12)
        mean_scores[name] = {
            "RMSE_pp": model_rmse,
            "MAE_pp": model_mae,
            "RMSE_vs_zero_pct": 100 * model_rmse / zero_rmse,
            "MAE_vs_zero_pct": 100 * model_mae / zero_mae,
            "directional_accuracy_pct": 100 * float(
                np.mean(np.sign(actual) == np.sign(predicted))
            ),
        }

    realized_variance = np.maximum(actual ** 2, 1e-12)
    variance_scores = {}
    for name, column in (
        ("ARIMA_GARCH", "arima_garch_variance"),
        ("OLS_GARCH", "ols_garch_variance"),
        ("Historical", "historical_variance"),
    ):
        variance = np.maximum(forecasts[column].to_numpy(dtype=float), 1e-12)
        variance_scores[name] = {
            "variance_RMSE_pp2": rmse(realized_variance, variance),
            "QLIKE": qlike(realized_variance, variance),
        }
    baseline = variance_scores["Historical"]
    for name in ("ARIMA_GARCH", "OLS_GARCH"):
        variance_scores[name]["variance_RMSE_vs_historical_pct"] = (
            100 * variance_scores[name]["variance_RMSE_pp2"]
            / max(baseline["variance_RMSE_pp2"], 1e-12)
        )
        variance_scores[name]["QLIKE_difference_vs_historical"] = (
            variance_scores[name]["QLIKE"] - baseline["QLIKE"]
        )

    dm = {
        f"{name}_vs_zero": dm_test(squared_errors[name], squared_errors["Zero"], horizon)
        for name in ("OLS", "ARIMA", "ARIMA_GARCH", "OLS_GARCH")
    }
    dm["OLS_vs_ARIMA"] = dm_test(squared_errors["OLS"], squared_errors["ARIMA"], horizon)
    return {"mean_race": mean_scores, "volatility_race": variance_scores, "dm_tests": dm}


def reproduce_asset(
    asset: str,
    scheme: str,
    evaluation_size: int,
    horizon: int,
    window: int,
    max_p: int,
    max_q: int,
) -> dict:
    data = ols.load_data(asset=asset)
    model_data = ols.make_model_df(data, asset=asset, horizon=horizon)
    if evaluation_size >= len(model_data):
        raise ValueError(f"{asset}: evaluation size must be smaller than {len(model_data)} rows.")
    if scheme == "rolling" and window >= len(model_data) - evaluation_size:
        raise ValueError(
            f"{asset}: rolling window {window} must be smaller than the training sample "
            f"({len(model_data) - evaluation_size})."
        )

    split = len(model_data) - evaluation_size
    predictors = [
        column for column in model_data.columns
        if column not in {"actual", "origin_date", "target_date"}
    ]
    x_all = model_data[predictors].to_numpy(dtype=float)
    y_all = model_data["actual"].to_numpy(dtype=float)
    target_returns = arima.load_returns(asset)
    if not np.allclose(
        target_returns.reindex(data.index).to_numpy(dtype=float),
        data[f"{asset}_ret"].to_numpy(dtype=float),
        atol=1e-10,
    ):
        raise ValueError(f"{asset}: Joceline and Fran return series are not aligned.")
    initial_history = target_returns.loc[:model_data["origin_date"].iloc[split]].to_numpy(dtype=float)
    grid = arima.order_grid(initial_history, max_p=max_p, max_q=max_q)
    selected = arima.select_orders(grid)
    order = selected["adequate"]

    rows = []
    for index in range(split, len(model_data)):
        train_end = index - horizon + 1
        train_start = max(0, train_end - window) if scheme == "rolling" else 0
        if train_end <= train_start:
            raise ValueError(f"{asset}: {scheme} window leaves no OLS estimation observations.")
        mean_train = y_all[train_start:train_end]
        x_train = x_all[train_start:train_end]
        x_next = x_all[index]
        ols_mean, ols_residuals = ols.fit_forecast(mean_train, x_train, x_next)

        origin_date = model_data["origin_date"].iloc[index]
        arima_history = target_returns.loc[:origin_date]
        if scheme == "rolling":
            arima_history = arima_history.iloc[-window:]
        arima_fit = arima.fit_arma(arima_history.to_numpy(dtype=float), *order)
        arima_prediction = arima_fit.get_forecast(steps=horizon)
        arima_interval = np.asarray(arima_prediction.conf_int(alpha=0.05), dtype=float)[horizon - 1]
        arima_mean = float(np.asarray(arima_prediction.predicted_mean)[horizon - 1])
        arima_garch_mean, arima_garch_variance = garch_arima.forecast_from_fit(
            arima_fit, "t", horizon
        )
        arima_lower, arima_upper = float(arima_interval[0]), float(arima_interval[1])
        ols_garch_mean = ols_mean
        ols_garch_variance = garch_ols.forecast_from_residuals(
            ols_residuals, horizon, "t"
        )
        rows.append({
            "origin_date": str(origin_date.date()),
            "target_date": str(model_data["target_date"].iloc[index].date()),
            "actual": float(y_all[index]),
            "ols": ols_mean,
            "arima": arima_mean,
            "arima_lower_95": arima_lower,
            "arima_upper_95": arima_upper,
            "arima_garch_mean": arima_garch_mean,
            "ols_garch_mean": ols_garch_mean,
            "zero": 0.0,
            "arima_garch_variance": arima_garch_variance,
            "ols_garch_variance": ols_garch_variance,
            "historical_variance": float(np.var(arima_history.to_numpy(dtype=float), ddof=1)),
            "train_obs": len(mean_train),
        })

    forecast_frame = pd.DataFrame(rows)
    result = {
        "asset": asset,
        "ticker": ols.TICKERS[asset],
        "source": "Joceline-OLS and fran/arima_model.py market data",
        "units": {
            "returns_forecasts_and_RMSE_MAE": "percentage points",
            "variance_forecasts_and_variance_RMSE": "percentage-points squared",
            "ratios_and_directional_accuracy": "percent",
            "QLIKE": "loss",
        },
        "design": {
            "scheme": scheme,
            "window": window if scheme == "rolling" else None,
            "evaluation_size": len(forecast_frame),
            "horizon": horizon,
            "first_target": rows[0]["target_date"],
            "last_target": rows[-1]["target_date"],
            "arima_order_selected_on_training_data": [order[0], 0, order[1]],
            "arima_order_by_ic": [selected["ic"][0], 0, selected["ic"][1]],
            "observations": len(data),
        },
        **_scores(forecast_frame, horizon),
        "forecasts": rows,
    }
    forecast_path = OUT_DIR / f"reproduction_{asset}_{scheme}_h{horizon}_forecasts.csv"
    forecast_frame.to_csv(forecast_path, index=False)
    return result


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Reproduce OLS, ARIMA, ARIMA-GARCH and OLS-GARCH forecasts."
    )
    parser.add_argument("--asset", choices=(*ASSETS, "all"), default="all")
    parser.add_argument("--scheme", choices=("rolling", "expanding", "both"), default="both")
    parser.add_argument(
        "--evaluation-size",
        type=int,
        help="number of held-out forecasts (default: Fran's 20%% test share for each asset).",
    )
    parser.add_argument("--window", type=int, default=500,
                        help="rolling estimation length; expanding ignores this option.")
    parser.add_argument("--horizon", type=int, choices=(1, 5), default=1)
    parser.add_argument("--max-p", type=int, default=3)
    parser.add_argument("--max-q", type=int, default=3)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()

    assets = ASSETS if args.asset == "all" else (args.asset,)
    schemes = ("rolling", "expanding") if args.scheme == "both" else (args.scheme,)
    results = {}
    for asset in assets:
        evaluation_size = args.evaluation_size
        if evaluation_size is None:
            evaluation_size = int(round(len(arima.load_returns(asset)) * 0.20))
        for scheme in schemes:
            print(
                f"{asset.upper()} · {scheme} · {evaluation_size} held-out forecasts: "
                "evaluating models...",
                flush=True,
            )
            result = reproduce_asset(
                asset,
                scheme,
                evaluation_size,
                args.horizon,
                args.window,
                args.max_p,
                args.max_q,
            )
            results[f"{asset}_{scheme}"] = result
            print(
                f"  {len(result['forecasts'])} origins · "
                f"ARIMA{tuple(result['design']['arima_order_selected_on_training_data'])}"
            )
            for name, score in result["mean_race"].items():
                print(
                    f"  {name:<12} RMSE {score['RMSE_pp']:.3f} pp · "
                    f"MAE {score['MAE_pp']:.3f} pp · "
                    f"RMSE vs zero {score['RMSE_vs_zero_pct']:.1f}%"
                )
            for name in ("ARIMA_GARCH", "OLS_GARCH"):
                score = result["volatility_race"][name]
                print(
                    f"  {name:<12} variance RMSE {score['variance_RMSE_pp2']:.3f} pp² · "
                    f"QLIKE {score['QLIKE']:.3f}"
                )

    output = args.output or OUT_DIR / f"reproduction_{args.asset}_h{args.horizon}.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps({
        "source_scripts": ["Joceline-OLS/ols.py", "fran/arima_model.py"],
        "tickers": {asset: ols.TICKERS[asset] for asset in ASSETS},
        "schemes": results,
    }, indent=2))
    print(f"\nSaved forecast CSVs and summary JSON to {output}")


if __name__ == "__main__":
    main()
