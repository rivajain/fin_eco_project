"""Build the race dataset from the supplied source CSVs, not simulated data."""
from functools import lru_cache
from pathlib import Path
import numpy as np
import pandas as pd
from models.ols import ASSETS, MACRO_SERIES, START, END, TICKERS

RAW = Path(__file__).parent / "data" / "raw"

def read_level(spec):
    filename, date_col, value_col = spec
    df = pd.read_csv(RAW / filename)
    return (pd.Series(pd.to_numeric(df[value_col], errors="coerce").to_numpy(),
                      index=pd.to_datetime(df[date_col]), dtype=float)
            .dropna().sort_index().groupby(level=0).last().loc[START:END])

@lru_cache(maxsize=3)
def load_dataset(asset):
    if asset not in ASSETS:
        raise ValueError(f"Unknown asset: {asset}")
    levels = {name: read_level(spec) for name, spec in {**ASSETS, **MACRO_SERIES}.items()}
    target = levels[asset]
    if (target <= 0).any():
        raise ValueError("Nonpositive target prices cannot be log-transformed.")
    # Keep the actual target trading calendar; only covariates are carried forward.
    aligned = pd.DataFrame(index=target.index)
    for name, s in levels.items():
        aligned[name] = s.reindex(s.index.union(target.index)).sort_index().ffill().reindex(target.index)
    ret = 100 * np.log(target).diff()
    features = pd.DataFrame({
        "asset_return": ret,
        "usd_return": 100 * np.log(aligned.usd).diff(),
        "vix_change": aligned.vix.diff(),
        "real_yield_change_bp": 100 * aligned.ry10.diff(),
        "brent_wti_log_spread": 100 * np.log(aligned.brent / aligned.wti),
    })
    if asset != "gold":
        features["gold_return"] = 100 * np.log(aligned.gold).diff()
    # Trim only initial unavailable observations, never fabricate a target return.
    joined = pd.concat([target.rename("close"), ret.rename("return"), features], axis=1)
    valid = np.isfinite(joined.to_numpy()).all(axis=1)
    if not valid.any():
        raise ValueError("No complete aligned observations.")
    first = np.flatnonzero(valid)[0]
    joined = joined.iloc[first:]
    if not np.isfinite(joined.to_numpy()).all():
        raise ValueError("Missing or non-finite observations within the sample.")
    return {
        "asset": asset, "ticker": TICKERS[asset],
        "source": "Bundled FRED and Yahoo Finance source CSVs",
        "dates": joined.index.strftime("%Y-%m-%d").tolist(),
        "returns": joined["return"].tolist(), "closes": joined.close.tolist(),
        "exog": joined[features.columns].to_numpy().tolist(),
        "features": list(features.columns),
        "units": "100 × ln(P[t]/P[t-1]), percentage points",
    }
