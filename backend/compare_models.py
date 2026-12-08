"""Horserace scoreboard: compare the models' out-of-sample WTI forecasts on the same dates.

Run from backend/ after the models have saved their forecasts:

    python compare_models.py --horizon 1
    python compare_models.py --horizon 5

Mean race:       naive (zero) vs OLS vs ARIMA-GARCH mean. RMSE, MAE, ratios to naive,
                 Diebold-Mariano vs naive and between the two mean models.
Volatility race: ARIMA-GARCH variance vs historical variance. Variance RMSE, QLIKE,
                 ratios, Diebold-Mariano on QLIKE. Realised variance proxy = squared return.
Losses and the DM test come from evaluation.py (our own code, HAC variance with lag h-1).

Outputs in models/outputs/: comparison_wti_h<h>.json and comparison_wti_h<h>.png
Add another mean model (e.g. plain ARIMA) with --extra NAME=path.csv:column
  The file needs a `target_date` (or `date`) column. If it also has `actual`, its units are
  checked against ours and decimal returns are converted to percent automatically.
  If a file does not cover every evaluation date the run stops, so one model can never
  shrink everyone's sample by accident; --allow-fewer scores the common dates only.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

from evaluation import dm_test, mae, qlike, rmse

BACKEND = Path(__file__).resolve().parent
ROOT = BACKEND.parent
OUT = BACKEND / "models" / "outputs"


def load(path, columns):
    df = pd.read_csv(path)
    date_col = "target_date" if "target_date" in df else "date"
    df[date_col] = pd.to_datetime(df[date_col])
    return df.set_index(date_col).rename_axis("target_date")[columns]


def load_extra(path, col, actual):
    """Load another model's forecasts; convert decimal returns to percent using its `actual`."""
    df = load(path, [c for c in ("actual", col) if c in pd.read_csv(path, nrows=0).columns])
    if "actual" in df:
        both = df.join(actual.rename("ours"), how="inner")
        for scale in (1, 100):
            if np.allclose(both["actual"] * scale, both["ours"], atol=1e-6):
                df[col] = df[col] * scale
                break
        else:
            raise SystemExit(f"{path}: its actual returns do not match ours in percent or decimal units.")
    return df[col]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--horizon", type=int, default=1)
    p.add_argument("--garch", help="ARIMA-GARCH forecasts CSV")
    p.add_argument("--ols", help="OLS forecasts CSV")
    p.add_argument("--extra", action="append", default=[], help="NAME=path.csv:column")
    p.add_argument("--allow-fewer", action="store_true",
                   help="score only the dates every file covers instead of stopping")
    a = p.parse_args()
    h = a.horizon

    garch = load(a.garch or OUT / f"garch_arima_wti_h{h}_forecasts.csv",
                 ["actual", "mean_forecast", "variance_forecast", "naive_variance"])
    ols = load(a.ols or ROOT / "Joceline-OLS" / f"ols_forecasts_h{h}.csv", ["actual", "ols"])

    files = {"arima_garch": garch, "ols": ols}
    df = garch.rename(columns={"mean_forecast": "arima_garch"}).join(
        ols.rename(columns={"actual": "actual_ols"}), how="inner")
    mean_models = ["ols", "arima_garch"]
    for spec in a.extra:
        name, rest = spec.split("=", 1)
        path, col = rest.rsplit(":", 1)
        files[name] = load_extra(path, col, garch["actual"]).to_frame()
        df = df.join(files[name].iloc[:, 0].rename(name), how="inner")
        mean_models.append(name)

    # Every model must cover the same evaluation dates as ARIMA-GARCH.
    short = {n: f for n, f in files.items() if not garch.index.isin(f.index).all()}
    if short:
        for n, f in short.items():
            print(f"  {n}: covers {f.index.min().date()} to {f.index.max().date()}, "
                  f"missing {(~garch.index.isin(f.index)).sum()} of {len(garch)} evaluation dates")
        if not a.allow_fewer:
            raise SystemExit("Files cover different evaluation dates: align the split, "
                             "or rerun with --allow-fewer to score the common dates only.")

    # Both files must hold the same realised returns, otherwise the dates are misaligned.
    gap = (df["actual"] - df["actual_ols"]).abs().max()
    if not gap < 1e-8:
        raise SystemExit(f"Actual returns differ between files (max gap {gap}); check the data.")
    df = df.drop(columns="actual_ols").dropna()
    df["naive"] = 0.0
    y = df["actual"].to_numpy()

    # ---- mean race
    sq = {m: (y - df[m].to_numpy()) ** 2 for m in ["naive"] + mean_models}
    mean_race = {}
    for m in ["naive"] + mean_models:
        f = df[m].to_numpy()
        row = {"RMSE": rmse(y, f), "MAE": mae(y, f),
               "RMSE_ratio": rmse(y, f) / rmse(y, df["naive"]),
               "MAE_ratio": mae(y, f) / mae(y, df["naive"])}
        if m != "naive":
            row["DM_vs_naive"] = dm_test(sq[m], sq["naive"], h)
        mean_race[m] = row
    dm_pairs = {}
    for i, m1 in enumerate(mean_models):
        for m2 in mean_models[i + 1:]:
            dm_pairs[f"{m1}_vs_{m2}"] = dm_test(sq[m1], sq[m2], h)

    # ---- volatility race
    rv = y ** 2
    gv, hv = df["variance_forecast"].to_numpy(), df["naive_variance"].to_numpy()
    ql = lambda v: np.log(np.maximum(v, 1e-12)) + np.maximum(rv, 1e-12) / np.maximum(v, 1e-12)
    vol_race = {
        "historical": {"variance_RMSE": rmse(rv, hv), "QLIKE": qlike(rv, hv)},
        "arima_garch": {"variance_RMSE": rmse(rv, gv), "QLIKE": qlike(rv, gv),
                        "variance_RMSE_ratio": rmse(rv, gv) / rmse(rv, hv),
                        "QLIKE_minus_historical": qlike(rv, gv) - qlike(rv, hv),
                        "DM_QLIKE_vs_historical": dm_test(ql(gv), ql(hv), h)},
    }

    summary = {"target": "WTI daily log return, percent", "horizon": h,
               "n_forecasts": len(df), "first_target": str(df.index[0].date()),
               "last_target": str(df.index[-1].date()),
               "mean_race": mean_race, "dm_between_mean_models": dm_pairs,
               "volatility_race": vol_race}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"comparison_wti_h{h}.json").write_text(json.dumps(summary, indent=2))
    plot(df, mean_models, sq, rv, gv, hv, h)

    # ---- print scoreboard
    print(f"WTI, h={h}: {len(df)} forecasts, {summary['first_target']} to {summary['last_target']}\n")
    print("Mean race              RMSE    MAE   RMSE ratio  MAE ratio  DM p vs naive")
    for m, r in mean_race.items():
        p_dm = f"{r['DM_vs_naive']['p_value']:.3f}" if "DM_vs_naive" in r else "-"
        print(f"  {m:<18}{r['RMSE']:7.3f}{r['MAE']:7.3f}{r['RMSE_ratio']:11.3f}{r['MAE_ratio']:11.3f}{p_dm:>14}")
    for k, d in dm_pairs.items():
        print(f"  DM {k}: stat {d['statistic']:.2f}, p {d['p_value']:.3f}")
    g = vol_race["arima_garch"]
    print("\nVolatility race        var RMSE   QLIKE")
    print(f"  historical          {vol_race['historical']['variance_RMSE']:9.2f}{vol_race['historical']['QLIKE']:8.3f}")
    print(f"  arima_garch         {g['variance_RMSE']:9.2f}{g['QLIKE']:8.3f}   DM p {g['DM_QLIKE_vs_historical']['p_value']:.3f}")
    print(f"\nSaved comparison_wti_h{h}.json and .png in {OUT}")


def plot(df, mean_models, sq, rv, gv, hv, h):
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
    except ImportError:
        print("matplotlib not installed: skipping the chart (pip install matplotlib)")
        return
    fig, ax = plt.subplots(3, 1, figsize=(10, 11), sharex=True)
    ax[0].plot(df.index, df["actual"], color="lightgrey", lw=0.8, label="actual")
    for m in mean_models:
        ax[0].plot(df.index, df[m], lw=1, label=m)
    ax[0].set_title(f"WTI returns: forecasts vs actual (h={h}, %)")
    ax[0].legend(fontsize=8)
    for m in mean_models:
        ax[1].plot(df.index, np.cumsum(sq["naive"] - sq[m]), lw=1.2, label=m)
    ax[1].axhline(0, color="black", lw=0.6)
    ax[1].set_title("Cumulative squared-error gain over naive (above 0 = beating naive)")
    ax[1].legend(fontsize=8)
    ax[2].plot(df.index, rv, color="lightgrey", lw=0.8, label="squared return")
    ax[2].plot(df.index, gv, lw=1.2, label="ARIMA-GARCH variance")
    ax[2].plot(df.index, hv, lw=1.2, label="historical variance")
    ax[2].set_ylim(0, np.percentile(rv, 99))
    ax[2].set_title("Variance forecasts vs squared returns (%^2, top 1% clipped)")
    ax[2].legend(fontsize=8)
    fig.tight_layout()
    fig.savefig(OUT / f"comparison_wti_h{h}.png", dpi=130)
    plt.close(fig)


if __name__ == "__main__":
    main()
