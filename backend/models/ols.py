"""Joceline OLS model adapted to the bundled Brent, WTI, and Gold data."""
from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

BACKEND_DIR = Path(__file__).resolve().parents[1]
DATA_DIR = BACKEND_DIR / "data" / "raw"
START, END = "2021-10-01", "2026-09-30"
ASSETS = {
    "brent": ("DCOILBRENTEU.csv", "observation_date", "DCOILBRENTEU"),
    "wti": ("DCOILWTICO.csv", "observation_date", "DCOILWTICO"),
    "gold": ("GC_F_yahoo.csv", "Date", "Adj Close"),
}
TICKERS = {"brent": "DCOILBRENTEU", "wti": "DCOILWTICO", "gold": "GC=F"}
MACRO_SERIES = {
    "usd": ("DTWEXBGS.csv", "observation_date", "DTWEXBGS"),
    "vix": ("VIXCLS.csv", "observation_date", "VIXCLS"),
    "ry10": ("DFII10.csv", "observation_date", "DFII10"),
}


def _read_series(data_dir: Path, file_name: str, date_col: str, value_col: str) -> pd.Series:
    frame = pd.read_csv(data_dir / file_name)
    if date_col not in frame or value_col not in frame:
        raise ValueError(f"{file_name} must contain {date_col!r} and {value_col!r}.")
    dates = pd.to_datetime(frame[date_col], errors="coerce")
    values = pd.to_numeric(frame[value_col], errors="coerce")
    result = pd.Series(values.to_numpy(), index=dates, dtype=float).dropna().sort_index()
    return result.loc[START:END].groupby(level=0).last()


def load_data(data_dir: str | Path = DATA_DIR, asset: str = "wti") -> pd.DataFrame:
    """Load source levels for one target asset and derive Joceline OLS variables."""
    if asset not in ASSETS:
        raise ValueError(f"Unknown asset {asset!r}. Choose from {', '.join(ASSETS)}.")
    data_dir = Path(data_dir)
    levels = {
        name: _read_series(data_dir, *series)
        for name, series in {**ASSETS, **MACRO_SERIES}.items()
    }
    prices = pd.concat(levels, axis=1, sort=True).loc[START:END]
    other_columns = [name for name in prices.columns if name != asset]
    prices[other_columns] = prices[other_columns].ffill(limit=3)
    prices = prices[prices[asset].notna()].dropna()
    if (prices[asset] <= 0).any():
        raise ValueError(f"{asset} contains non-positive prices; log returns are undefined.")

    data = pd.DataFrame(index=prices.index)
    for asset in ASSETS:
        data[f"{asset}_ret"] = 100 * np.log(prices[asset]).diff()
    data["usd_ret"] = 100 * np.log(prices["usd"]).diff()
    data["vix_chg"] = prices["vix"].diff()
    data["ry10_chg"] = 100 * prices["ry10"].diff()
    data["spread"] = 100 * (np.log(prices["brent"]) - np.log(prices["wti"]))
    data = data.dropna()
    data.attrs["levels"] = prices.loc[data.index]
    return data


def make_model_df(data: pd.DataFrame, asset: str = "wti", horizon: int = 1) -> pd.DataFrame:
    """Create the Joceline supervised frame: predictors at t, target return at t+h."""
    if asset not in ASSETS:
        raise ValueError(f"Unknown asset {asset!r}. Choose from {', '.join(ASSETS)}.")
    if horizon < 1:
        raise ValueError("horizon must be at least one.")
    predictors = [f"{asset}_ret", "usd_ret", "vix_chg", "ry10_chg", "spread", "gold_ret"]
    predictors = list(dict.fromkeys(predictors))
    frame = data[predictors].copy()
    frame["actual"] = data[f"{asset}_ret"].shift(-horizon)
    frame["origin_date"] = data.index
    frame["target_date"] = pd.Series(data.index, index=data.index).shift(-horizon)
    return frame.dropna().set_index("target_date", drop=False)


def fit_forecast(
    returns: np.ndarray,
    exog: np.ndarray,
    next_exog: np.ndarray,
) -> tuple[float, np.ndarray]:
    """Fit OLS with intercept; kept for the FastAPI forecast endpoint."""
    x = np.asarray(exog, dtype=float)
    if x.ndim != 2 or x.shape[1] < 2:
        raise ValueError("OLS requires at least two explanatory variables.")
    y = np.asarray(returns, dtype=float)
    design = np.column_stack([np.ones(len(x)), x])
    next_design = np.r_[1.0, np.asarray(next_exog, dtype=float)]
    coefficients, *_ = np.linalg.lstsq(design, y, rcond=None)
    return float(next_design @ coefficients), y - design @ coefficients


def forecast_ols(
    data: pd.DataFrame,
    asset: str = "wti",
    horizon: int = 1,
    evaluation_size: int | None = None,
    scheme: str = "expanding",
    window: int | None = None,
) -> pd.DataFrame:
    """Recursive OLS evaluation, preserving Joceline's feature/target alignment."""
    if scheme not in {"rolling", "expanding"}:
        raise ValueError("scheme must be rolling or expanding.")
    model_data = make_model_df(data, asset, horizon)
    n = len(model_data)
    test_size = evaluation_size if evaluation_size is not None else int(round(n * 0.25))
    if test_size < 1 or test_size >= n:
        raise ValueError("evaluation_size must be positive and smaller than the sample.")
    split = n - test_size
    predictors = [name for name in model_data.columns
                  if name not in {"actual", "origin_date", "target_date"}]
    x_all = np.column_stack([np.ones(n), model_data[predictors].to_numpy(dtype=float)])
    y_all = model_data["actual"].to_numpy(dtype=float)

    rows = []
    for j in range(split, n):
        train_end = j - horizon + 1
        train_start = max(0, train_end - window) if scheme == "rolling" and window else 0
        if scheme == "rolling" and window is None:
            raise ValueError("window is required for rolling OLS.")
        if train_end <= train_start:
            raise ValueError("Estimation window leaves no training rows.")
        coefficients, *_ = np.linalg.lstsq(
            x_all[train_start:train_end],
            y_all[train_start:train_end],
            rcond=None,
        )
        rows.append({
            "target_date": model_data["target_date"].iloc[j],
            "origin_date": model_data["origin_date"].iloc[j],
            "actual": y_all[j],
            "ols": float(x_all[j] @ coefficients),
            "naive": 0.0,
            "train_obs": train_end - train_start,
        })
    return pd.DataFrame(rows).set_index("target_date")
