# Data

Bundled source data lives in `backend/data/raw/` and is shared by the Joceline OLS and
Fran ARIMA implementations. The data files were copied from their original project
folders so the model scripts can be run from the backend without those relative paths.

Asset map:

| Asset key | Source ticker | Price column |
|---|---|---|
| `brent` | FRED `DCOILBRENTEU` | `DCOILBRENTEU` |
| `wti` | FRED `DCOILWTICO` | `DCOILWTICO` |
| `gold` | Yahoo `GC=F` | `Close` (Fran) / `Adj Close` (Joceline; same bundled values) |

Run the reproduction from the repository root with `python backend/reproduce.py`.
It writes expanding- and rolling-window forecast CSVs and a JSON scorecard to
`backend/models/outputs/`.

The separate dataset builder can also be run from `backend/`:

```bash
python data/fetch_data.py                      # download from FRED, window 2021-10-01 to 2026-09-30
python data/fetch_data.py --offline            # build from CSVs saved by hand in data/raw/
python data/fetch_data.py --no-gold            # crude only
```

Manual download: on each FRED series page click **Download → CSV** and save the file in
`data/raw/` as `<SERIES_ID>.csv` (e.g. `DCOILWTICO.csv`). Write the download date in the report.

| File | Content |
|---|---|
| `raw/*.csv` | source downloads used by both model implementations |
| `prices.csv` | date-aligned daily levels: `wti`, `gold`, plus candidate OLS regressors |
| `returns.csv` | legacy dataset-builder outputs (`wti_ret`, `gold_ret`) |
| `metadata.json` | sources, download time (UTC), cleaning log |

## Sources

| Column | Source | Notes |
|---|---|---|
| `wti` | FRED `DCOILWTICO` | WTI spot, Cushing OK, USD/bbl (EIA) |
| `gold` | Yahoo Finance `GC=F` (via yfinance, saved to `raw/GC_F_yahoo.csv`) | COMEX gold futures close; FRED removed its daily LBMA gold series in 2022 |
| `usd_broad` | FRED `DTWEXBGS` | Nominal broad U.S. dollar index |
| `real_yield_10y` | FRED `DFII10` | 10-year TIPS yield, % |
| `vix` | FRED `VIXCLS` | CBOE VIX close |
| `brent`, `brent_wti_spread` | FRED `DCOILBRENTEU` | Brent spot, Europe (EIA); spread = Brent − WTI |

The regressors are levels on the same date as the target. They are **not lagged** in
these files: OLS must use the value at t-1 (or a change from t-2 to t-1) to forecast the
return at t, otherwise it is not a real forecast.

## Missing values and non-trading days

- FRED writes `.` on holidays; these become missing.
- The reproduction models calculate returns on each target asset's observed trading
  dates; target prices are never forward-filled.
- For the OLS factors, other-market and macro levels are forward-filled by at most
  three days before the target-calendar join, matching Joceline's original loader.
- Non-positive prices are dropped (log return undefined).
