"""Pure ARIMA (Box-Jenkins) models for oil and gold prices.

Sample: October 2021 to October 2026 (daily).
Series: Brent crude, WTI crude (FRED) and gold futures GC=F (Yahoo).

Pipeline per series
    1. Load and clean (drop holiday blanks, restrict to the sample window).
    2. Transform: log price -> daily log return r_t = ln(P_t) - ln(P_{t-1}).
    3. Stationarity: ADF and KPSS on log prices and on log returns.
    4. Identification: AIC/BIC grid over ARMA(p, q), p, q in 0..MAX_P/MAX_Q,
       estimated on the TRAINING set only (no look-ahead).
    5. Diagnostics on the chosen model: Ljung-Box, Jarque-Bera, ARCH-LM.
    6. Out-of-sample: expanding-window one-step-ahead forecasts over the test
       set, compared with a random walk (r_hat = 0) and the historical mean.

Modelling note: an ARMA(p, q) with a constant on log returns is the same model
as an ARIMA(p, 1, q) with drift on log prices. We estimate on returns because
that is the convention used in backend/evaluation.py (decimal returns).

Run from anywhere:
    python fran/arima_model.py
Outputs (tables + figures) are written to fran/output/.
Other modules can import `run_series(name)` or `run_all()` to get the results
as Python dictionaries / DataFrames.
"""
from __future__ import annotations

import warnings
from pathlib import Path

import matplotlib

matplotlib.use("Agg")  # no GUI needed, saves figures to files
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from statsmodels.graphics.tsaplots import plot_acf, plot_pacf
from statsmodels.stats.diagnostic import acorr_ljungbox, het_arch
from statsmodels.stats.stattools import jarque_bera
from statsmodels.tools.sm_exceptions import ConvergenceWarning, InterpolationWarning
from statsmodels.tsa.arima.model import ARIMA
from statsmodels.tsa.stattools import adfuller, kpss

# --------------------------------------------------------------------------
# Configuration
# --------------------------------------------------------------------------
DATA_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = DATA_DIR / "output"

START_DATE = "2021-10-01"
END_DATE = "2026-10-31"

# name -> (file, date column, price column, label)
SERIES = {
    "brent": ("DCOILBRENTEU.csv", "observation_date", "DCOILBRENTEU", "Brent crude (USD/bbl)"),
    "wti": ("DCOILWTICO.csv", "observation_date", "DCOILWTICO", "WTI crude (USD/bbl)"),
    "gold": ("GC_F_yahoo.csv", "Date", "Close", "Gold futures GC=F (USD/oz)"),
}

TEST_SHARE = 0.20   # last 20% of observations are held out for forecasting
MAX_P = 3           # largest AR order tried in the grid search
MAX_Q = 3           # largest MA order tried in the grid search
CRITERION = "bic"   # "aic" or "bic" picks the final order
LB_LAGS = (5, 10, 20)
SELECT_LB_LAG = 10  # Ljung-Box lag used for the "adequate" model choice
ALPHA = 0.05

warnings.filterwarnings("ignore", category=ConvergenceWarning)
warnings.filterwarnings("ignore", category=InterpolationWarning)
warnings.filterwarnings("ignore", message=".*Non-stationary starting.*")
warnings.filterwarnings("ignore", message=".*Non-invertible starting.*")


# --------------------------------------------------------------------------
# 1-2. Data
# --------------------------------------------------------------------------
def load_prices(name: str) -> pd.Series:
    """Return a clean daily price series for the sample window."""
    file, date_col, price_col, _ = SERIES[name]
    df = pd.read_csv(DATA_DIR / file)
    df[date_col] = pd.to_datetime(df[date_col])
    prices = pd.to_numeric(df[price_col], errors="coerce")  # FRED blanks -> NaN
    s = pd.Series(prices.values, index=df[date_col], name=name).sort_index()
    s = s.loc[START_DATE:END_DATE].dropna()
    if (s <= 0).any():
        raise ValueError(f"{name}: non-positive prices, log returns undefined.")
    return s


def log_returns(prices: pd.Series) -> pd.Series:
    return np.log(prices).diff().dropna()


def train_test_split(series: pd.Series, test_share: float = TEST_SHARE):
    n_test = int(round(len(series) * test_share))
    return series.iloc[:-n_test], series.iloc[-n_test:]


# --------------------------------------------------------------------------
# 3. Stationarity
# --------------------------------------------------------------------------
def stationarity_tests(x: pd.Series, label: str) -> dict:
    """ADF (H0: unit root) and KPSS (H0: stationary)."""
    adf_stat, adf_p, *_ = adfuller(x, autolag="AIC")
    kpss_stat, kpss_p, *_ = kpss(x, regression="c", nlags="auto")
    return {
        "series": label,
        "adf_stat": adf_stat,
        "adf_p": adf_p,
        "kpss_stat": kpss_stat,
        "kpss_p": kpss_p,  # statsmodels caps this at 0.01 / 0.10
        "stationary": bool(adf_p < ALPHA and kpss_p > ALPHA),
    }


# --------------------------------------------------------------------------
# 4. Identification
# --------------------------------------------------------------------------
def fit_arma(y: np.ndarray, p: int, q: int):
    """ARMA(p, q) with constant on returns == ARIMA(p, 1, q) with drift on log prices."""
    return ARIMA(y, order=(p, 0, q), trend="c").fit()


def order_grid(y: np.ndarray) -> pd.DataFrame:
    """Fit every ARMA(p, q) in the grid; record information criteria and Ljung-Box."""
    rows = []
    for p in range(MAX_P + 1):
        for q in range(MAX_Q + 1):
            try:
                res = fit_arma(y, p, q)
                lb = acorr_ljungbox(np.asarray(res.resid)[1:], lags=[SELECT_LB_LAG],
                                    model_df=p + q)
                rows.append({"p": p, "q": q, "aic": res.aic, "bic": res.bic, "llf": res.llf,
                             f"lb_p_lag{SELECT_LB_LAG}": float(lb["lb_pvalue"].iloc[0])})
            except Exception as exc:  # a few combos may fail to estimate
                rows.append({"p": p, "q": q, "aic": np.nan, "bic": np.nan, "llf": np.nan,
                             f"lb_p_lag{SELECT_LB_LAG}": np.nan, "error": str(exc)})
    return pd.DataFrame(rows).sort_values(CRITERION).reset_index(drop=True)


def select_orders(grid: pd.DataFrame) -> dict:
    """Two candidate specifications.

    ic:       lowest information criterion (most parsimonious).
    adequate: lowest information criterion among models whose residuals pass
              Ljung-Box at SELECT_LB_LAG (Box-Jenkins adequacy rule). Falls back
              to the `ic` model when no candidate passes.
    """
    ic = grid.iloc[0]
    passing = grid[grid[f"lb_p_lag{SELECT_LB_LAG}"] > ALPHA]
    adequate = passing.iloc[0] if len(passing) else ic
    return {"ic": (int(ic.p), int(ic.q)), "adequate": (int(adequate.p), int(adequate.q))}


# --------------------------------------------------------------------------
# 5. Diagnostics
# --------------------------------------------------------------------------
def residual_diagnostics(res, n_params: int) -> dict:
    resid = np.asarray(res.resid)[1:]  # drop the first (initialisation) residual
    lb = acorr_ljungbox(resid, lags=list(LB_LAGS), model_df=n_params)
    jb_stat, jb_p, skew, kurt = jarque_bera(resid)
    arch_stat, arch_p, *_ = het_arch(resid, nlags=10)
    out = {f"ljungbox_p_lag{l}": float(lb.loc[l, "lb_pvalue"]) for l in LB_LAGS}
    out.update({
        "jarque_bera_p": float(jb_p),
        "skew": float(skew),
        "kurtosis": float(kurt),
        "arch_lm_p_lag10": float(arch_p),
    })
    return out


# --------------------------------------------------------------------------
# 6. Out-of-sample forecasting
# --------------------------------------------------------------------------
def rolling_forecast(returns: pd.Series, n_test: int, orders: dict) -> pd.DataFrame:
    """Expanding-window one-step-ahead forecasts, re-estimating at every origin.

    `orders` maps a column name to an ARMA (p, q) order, e.g.
    {"arima_ic": (0, 0), "arima_adequate": (3, 3)}.
    """
    y = returns.to_numpy()
    start = len(y) - n_test
    rows = []
    for t in range(start, len(y)):
        history = y[:t]
        row = {"date": returns.index[t], "actual": y[t]}
        for col, (p, q) in orders.items():
            f = fit_arma(history, p, q).get_forecast(steps=1)
            lo, hi = f.conf_int(alpha=ALPHA)[0]
            row.update({col: float(f.predicted_mean[0]),
                        f"{col}_lo": float(lo), f"{col}_hi": float(hi)})
        row.update({"random_walk": 0.0, "hist_mean": float(history.mean())})
        rows.append(row)
    return pd.DataFrame(rows).set_index("date")


def forecast_metrics(fc: pd.DataFrame, prices: pd.Series, models) -> pd.DataFrame:
    """RMSE / MAE on returns and on implied prices, plus directional accuracy."""
    prev_price = prices.shift(1).loc[fc.index]
    actual_price = prices.loc[fc.index]
    rows = []
    for model in (*models, "random_walk", "hist_mean"):
        err = fc["actual"] - fc[model]
        price_hat = prev_price * np.exp(fc[model])
        price_err = actual_price - price_hat
        hit = np.sign(fc[model]) == np.sign(fc["actual"])
        rows.append({
            "model": model,
            "rmse_return": float(np.sqrt(np.mean(err ** 2))),
            "mae_return": float(np.mean(np.abs(err))),
            "rmse_price": float(np.sqrt(np.mean(price_err ** 2))),
            "mae_price": float(np.mean(np.abs(price_err))),
            # random walk forecasts 0, so it has no direction: report NaN
            "directional_accuracy": float(hit.mean()) if model != "random_walk" else np.nan,
        })
    out = pd.DataFrame(rows).set_index("model")
    rw = out.loc["random_walk", "rmse_return"]
    out["rmse_vs_random_walk"] = out["rmse_return"] / rw  # < 1 means beats the RW
    return out


# --------------------------------------------------------------------------
# Figures
# --------------------------------------------------------------------------
def save_figures(name, label, prices, returns, res, fc, main_col):
    OUTPUT_DIR.mkdir(exist_ok=True)

    fig, axes = plt.subplots(2, 1, figsize=(11, 7), sharex=True)
    axes[0].plot(prices.index, prices.values, lw=1)
    axes[0].set_title(f"{label}: price")
    axes[1].plot(returns.index, returns.values, lw=0.7)
    axes[1].set_title("Daily log return")
    fig.tight_layout()
    fig.savefig(OUTPUT_DIR / f"{name}_1_price_returns.png", dpi=150)
    plt.close(fig)

    fig, axes = plt.subplots(2, 2, figsize=(11, 7))
    plot_acf(np.log(prices), lags=30, ax=axes[0, 0], title="ACF: log price")
    plot_pacf(np.log(prices), lags=30, ax=axes[0, 1], title="PACF: log price", method="ywm")
    plot_acf(returns, lags=30, ax=axes[1, 0], title="ACF: log return")
    plot_pacf(returns, lags=30, ax=axes[1, 1], title="PACF: log return", method="ywm")
    fig.suptitle(label)
    fig.tight_layout()
    fig.savefig(OUTPUT_DIR / f"{name}_2_acf_pacf.png", dpi=150)
    plt.close(fig)

    resid = np.asarray(res.resid)[1:]
    fig, axes = plt.subplots(2, 2, figsize=(11, 7))
    axes[0, 0].plot(resid, lw=0.7)
    axes[0, 0].set_title("Residuals")
    axes[0, 1].hist(resid, bins=60, density=True)
    axes[0, 1].set_title("Residual distribution")
    plot_acf(resid, lags=30, ax=axes[1, 0], title="ACF: residuals")
    plot_acf(resid ** 2, lags=30, ax=axes[1, 1], title="ACF: squared residuals")
    fig.suptitle(f"{label}: ARIMA residual diagnostics")
    fig.tight_layout()
    fig.savefig(OUTPUT_DIR / f"{name}_3_residuals.png", dpi=150)
    plt.close(fig)

    prev_price = prices.shift(1).loc[fc.index]
    fig, ax = plt.subplots(figsize=(11, 5))
    ax.plot(fc.index, prices.loc[fc.index], lw=1, label="Actual")
    ax.plot(fc.index, prev_price * np.exp(fc[main_col]), lw=1, label="ARIMA one-step forecast")
    ax.fill_between(fc.index, prev_price * np.exp(fc[f"{main_col}_lo"]),
                    prev_price * np.exp(fc[f"{main_col}_hi"]), alpha=0.2, label="95% interval")
    ax.set_title(f"{label}: out-of-sample one-step-ahead forecasts")
    ax.legend()
    fig.tight_layout()
    fig.savefig(OUTPUT_DIR / f"{name}_4_forecast.png", dpi=150)
    plt.close(fig)


# --------------------------------------------------------------------------
# Driver
# --------------------------------------------------------------------------
def run_series(name: str, make_figures: bool = True) -> dict:
    label = SERIES[name][3]
    prices = load_prices(name)
    returns = log_returns(prices)
    train, test = train_test_split(returns)

    stationarity = pd.DataFrame([
        stationarity_tests(np.log(prices), "log price"),
        stationarity_tests(returns, "log return"),
    ])

    grid = order_grid(train.to_numpy())
    selected = select_orders(grid)

    # One forecast column per distinct order: "arima_ic" and, if different, "arima_adequate".
    orders = {"arima_ic": selected["ic"]}
    if selected["adequate"] != selected["ic"]:
        orders["arima_adequate"] = selected["adequate"]
    main_col = "arima_adequate" if "arima_adequate" in orders else "arima_ic"

    fits, diagnostics = {}, {}
    for col, (p, q) in orders.items():
        fits[col] = fit_arma(train.to_numpy(), p, q)
        diagnostics[col] = residual_diagnostics(fits[col], n_params=p + q)

    fc = rolling_forecast(returns, len(test), orders)
    metrics = forecast_metrics(fc, prices, list(orders))

    if make_figures:
        save_figures(name, label, prices, returns, fits[main_col], fc, main_col)

    return {
        "name": name,
        "label": label,
        "sample": (prices.index.min().date(), prices.index.max().date()),
        "n_obs": len(returns),
        "n_train": len(train),
        "n_test": len(test),
        "train_end": train.index.max().date(),
        # ARIMA(p, 1, q) orders on log prices, keyed by forecast column
        "orders": {col: (p, 1, q) for col, (p, q) in orders.items()},
        "main_model": main_col,
        "stationarity": stationarity,
        "grid": grid,
        "fits": fits,
        "diagnostics": diagnostics,
        "forecasts": fc,
        "metrics": metrics,
    }


def run_all(names=None, make_figures: bool = True) -> dict:
    names = names or list(SERIES)
    results = {n: run_series(n, make_figures) for n in names}
    OUTPUT_DIR.mkdir(exist_ok=True)

    pd.concat({n: r["stationarity"].set_index("series") for n, r in results.items()}) \
        .to_csv(OUTPUT_DIR / "stationarity_tests.csv")
    pd.concat({n: r["grid"] for n, r in results.items()}).to_csv(OUTPUT_DIR / "order_selection.csv")
    pd.DataFrame({(n, col): d for n, r in results.items() for col, d in r["diagnostics"].items()}).T \
        .to_csv(OUTPUT_DIR / "residual_diagnostics.csv")
    pd.concat({n: r["metrics"] for n, r in results.items()}).to_csv(OUTPUT_DIR / "forecast_metrics.csv")
    for n, r in results.items():
        r["forecasts"].to_csv(OUTPUT_DIR / f"{n}_forecasts.csv")
        summaries = [f"{col}: ARIMA{r['orders'][col]}\n{fit.summary()}" for col, fit in r["fits"].items()]
        (OUTPUT_DIR / f"{n}_model_summary.txt").write_text("\n\n".join(summaries))
    return results


def print_report(results: dict) -> None:
    pd.set_option("display.width", 140)
    pd.set_option("display.float_format", lambda v: f"{v:.4f}")
    for r in results.values():
        bar = "=" * 70
        print(f"\n{bar}\n{r['label']}\n{bar}")
        print(f"Sample {r['sample'][0]} to {r['sample'][1]} | returns n={r['n_obs']} "
              f"(train {r['n_train']} to {r['train_end']}, test {r['n_test']})")
        print("\nStationarity (ADF H0: unit root | KPSS H0: stationary)")
        print(r["stationarity"].to_string(index=False))
        print(f"\nTop 5 orders by {CRITERION.upper()} (ARMA on returns):")
        print(r["grid"].head(5)[["p", "q", "aic", "bic", f"lb_p_lag{SELECT_LB_LAG}"]]
              .to_string(index=False))
        for col, fit in r["fits"].items():
            print(f"\n[{col}] ARIMA{r['orders'][col]} on log prices")
            print(fit.summary().tables[1])
            print("Residual diagnostics (p-values; > 0.05 = no evidence against H0)")
            for k, v in r["diagnostics"][col].items():
                print(f"  {k:<22} {v:.4f}")
        print("\nOut-of-sample one-step-ahead forecasts")
        print(r["metrics"].to_string())
    print(f"\nTables and figures saved to: {OUTPUT_DIR}")


if __name__ == "__main__":
    print_report(run_all())
