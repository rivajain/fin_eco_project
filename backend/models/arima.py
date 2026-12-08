"""Fran ARIMA model selection and recursive forecasts for market log returns."""
from __future__ import annotations

import warnings
from itertools import product
from pathlib import Path

import numpy as np
import pandas as pd
from statsmodels.stats.diagnostic import acorr_ljungbox
from statsmodels.tsa.arima.model import ARIMA
from statsmodels.tools.sm_exceptions import ConvergenceWarning

warnings.filterwarnings("ignore", category=ConvergenceWarning)
warnings.filterwarnings("ignore", message=".*Non-stationary starting.*")
warnings.filterwarnings("ignore", message=".*Non-invertible starting.*")

DATA_DIR = Path(__file__).resolve().parents[1] / "data" / "raw"
SERIES = {
    "brent": ("DCOILBRENTEU.csv", "observation_date", "DCOILBRENTEU"),
    "wti": ("DCOILWTICO.csv", "observation_date", "DCOILWTICO"),
    "gold": ("GC_F_yahoo.csv", "Date", "Close"),
}
START_DATE, END_DATE = "2021-10-01", "2026-10-31"


def load_prices(name: str, data_dir: str | Path = DATA_DIR) -> pd.Series:
    """Load one Fran source price series from the shared backend data directory."""
    if name not in SERIES:
        raise ValueError(f"Unknown asset {name!r}. Choose from {', '.join(SERIES)}.")
    file_name, date_column, price_column = SERIES[name]
    frame = pd.read_csv(Path(data_dir) / file_name)
    if date_column not in frame or price_column not in frame:
        raise ValueError(
            f"{file_name} must contain columns {date_column!r} and {price_column!r}."
        )
    dates = pd.to_datetime(frame[date_column], errors="coerce")
    prices = pd.to_numeric(frame[price_column], errors="coerce")
    series = pd.Series(prices.to_numpy(), index=dates, name=name).dropna().sort_index()
    series = series.loc[START_DATE:END_DATE].groupby(level=0).last()
    if series.empty or (series <= 0).any():
        raise ValueError(f"{name} has no valid positive prices in the selected sample.")
    return series


def load_returns(name: str, data_dir: str | Path = DATA_DIR) -> pd.Series:
    """Fran's log-return series expressed in percentage points instead of decimals."""
    prices = load_prices(name, data_dir)
    return (100 * np.log(prices).diff()).dropna().rename(name)


def fit_arma(returns: np.ndarray, p: int, q: int):
    """ARMA(p,q) with constant on returns, as in Fran's ARIMA implementation."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        return ARIMA(np.asarray(returns, dtype=float), order=(p, 0, q), trend="c").fit()


def fit_forecast(
    returns: np.ndarray,
    order: tuple[int, int, int] = (1, 0, 1),
    horizon: int = 1,
) -> tuple[float, np.ndarray]:
    """Fit the API-configured ARIMA(p,d,q) and return forecast and residuals."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        fitted = ARIMA(
            np.asarray(returns, dtype=float),
            order=tuple(order),
            trend="c" if tuple(order)[1] == 0 else "n",
        ).fit()
    values = np.asarray(fitted.forecast(steps=horizon), dtype=float)
    return float(values[horizon - 1]), np.asarray(fitted.resid, dtype=float)


def order_grid(
    returns: np.ndarray,
    max_p: int = 3,
    max_q: int = 3,
    criterion: str = "bic",
    ljung_box_lag: int = 10,
) -> pd.DataFrame:
    """Fit the ARMA order grid on training data only."""
    rows = []
    for p, q in product(range(max_p + 1), range(max_q + 1)):
        try:
            fitted = fit_arma(returns, p, q)
            lb = acorr_ljungbox(
                np.asarray(fitted.resid)[1:],
                lags=[ljung_box_lag],
                model_df=p + q,
            )
            rows.append({
                "p": p,
                "q": q,
                "aic": float(fitted.aic),
                "bic": float(fitted.bic),
                f"lb_p_lag{ljung_box_lag}": float(lb["lb_pvalue"].iloc[0]),
            })
        except Exception as exc:
            rows.append({
                "p": p, "q": q, "aic": np.nan, "bic": np.nan,
                f"lb_p_lag{ljung_box_lag}": np.nan, "error": str(exc),
            })
    result = pd.DataFrame(rows).dropna(subset=[criterion])
    if result.empty:
        raise RuntimeError("No ARIMA specification could be estimated on training data.")
    return result.sort_values(criterion).reset_index(drop=True)


def select_orders(
    grid: pd.DataFrame,
    criterion: str = "bic",
    ljung_box_lag: int = 10,
    alpha: float = 0.05,
) -> dict[str, tuple[int, int]]:
    """Return Fran's lowest-IC and residual-adequate candidate orders."""
    best = grid.iloc[0]
    passing = grid[grid[f"lb_p_lag{ljung_box_lag}"] > alpha]
    adequate = passing.iloc[0] if not passing.empty else best
    return {
        "ic": (int(best.p), int(best.q)),
        "adequate": (int(adequate.p), int(adequate.q)),
    }


def forecast_one(
    returns: pd.Series,
    origin_date,
    order: tuple[int, int],
    scheme: str,
    window: int | None,
    horizon: int = 1,
) -> tuple[float, float, float]:
    """Forecast at an origin using only available returns; output mean and interval."""
    history = returns.loc[:origin_date].to_numpy(dtype=float)
    if scheme == "rolling":
        if window is None:
            raise ValueError("window is required for rolling ARIMA.")
        history = history[-window:]
    elif scheme != "expanding":
        raise ValueError("scheme must be rolling or expanding.")
    if len(history) < 60:
        raise ValueError("ARIMA estimation history must contain at least 60 observations.")
    fitted = fit_arma(history, *order)
    prediction = fitted.get_forecast(steps=horizon)
    interval = np.asarray(prediction.conf_int(alpha=0.05), dtype=float)[horizon - 1]
    return (
        float(np.asarray(prediction.predicted_mean)[horizon - 1]),
        float(interval[0]),
        float(interval[1]),
    )
