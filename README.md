# The Forecasting Horserace — corrected version

Interactive React/Vite arcade using the supplied historical Brent, WTI and Gold files and real Python econometric models. The official race does not use generated returns, synthetic factors, preset model coefficients, fabricated live prices or demo fallback forecasts.

## Start locally

Use Python 3.11+ and Node.js 20.19+ or 22.12+.

**Terminal 1 (backend):**

```bash
cd backend
python -m venv .venv
# Windows PowerShell: .\.venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn main:app --host 0.0.0.0 --port 8000
```

**Terminal 2 (frontend, project root):**

```bash
npm ci
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173). To use another device on the same LAN, open the Vite host's LAN IP and ensure port 5173 is accessible. The development/preview proxy forwards /api to the local Python backend, so the browser never needs to access its own localhost:8000.

1. Play Game → choose the ticker → Start Race.
2. Select the estimation window, test size, horizon, method and ARIMA order.
3. Click **Run real-data backtest**. Allow time for estimation at every origin.
4. Choose a contender, optionally enter your own forecast, and start the historical replay.
5. Scroll down to the score table. On phones, swipe the table horizontally for every metric. Download the dated forecast CSV or open the full results page.

The scorecard covers the entire selected out-of-sample sample; the animation replays the first 20 of those forecasts chronologically. Race winners are determined by absolute error on each observed target, including mathematically tied models. Changing model settings clears the previous scorecard instead of displaying stale metrics. Game credits are fictional.

## Data and model specification

Bundled source data: `backend/data/raw/*.csv`. These files contain FRED spot and macro series plus the supplied Yahoo Gold futures history. The data loader uses the fixed common date range 2021-10-01 through 2026-09-30 (actual available trading dates); target prices are **never** forward-filled. Other market/macro levels are aligned to the asset calendar using only earlier or same-date saved observations, with last-known values carried forward on closures. Returns are 100 × ln(P[t]/P[t-1]), in percentage points.

The available predictors at date t are the asset's own return, broad USD log return, VIX change, real 10-year yield change in basis points, Brent-WTI log spread and Gold return (excluding the duplicate Gold return when Gold is the target).

- **OLS:** least squares with intercept. For horizon h, regress observed returns y[t] on known X[t-h] within the training sample and predict y[o+h-1] using X[o-1], where o is the first unseen observation. No contemporaneous target information or manual coefficients are used.
- **ARIMA(p,0,q):** statsmodels maximum-likelihood ARMA on daily log returns, configurable p/q 0–3. Default is (1,0,0), a simple explicitly specified model. Select the model order before examining the test results.
- **OLS + GARCH(1,1):** same fitted direct OLS conditional mean; Student-t zero-mean GARCH on its fitted residuals. For h>1 this is a direct-horizon residual volatility model, with the h-step residual-variance forecast.
- **ARIMA + GARCH(1,1):** same fitted ARIMA mean plus Student-t GARCH on ARIMA residuals. The h-step forecast-error variance propagates expected innovation variances through the ARMA impulse responses.
- **Naive:** zero-return forecast, and historical second moment as risk benchmark.

Each origin uses only its training slice; rolling and expanding schemes both re-estimate every model. The number of held-out targets is exact (the UI offers a minimum of 250). Insufficient observations, invalid model order and non-finite data produce errors instead of quietly reducing the test sample or using a simulated fallback.

**Horizon convention:** h=1 predicts the next observed trading day's return; h=5 predicts the *daily return on the fifth subsequent observation*, not a cumulative five-day return. Both use common aligned targets.

### Metrics

RMSE = sqrt(mean((actual − prediction)^2)); MSE = mean((actual − prediction)^2); MAE = mean(abs(actual − prediction)).
R² = 1 − SSE/SST calculated on held-out targets; R² vs zero = 1 − SSE_model/SSE_zero. Negative values are valid; undefined ratios are shown as dashes. RMSE/MAE are in pp and MSE in pp². The volatility score uses squared observed return as a noisy conditional-second-moment proxy and compares it with forecast variance + forecast mean squared; QLIKE and risk RMSE are minimized. DM p-values use an approximate HAC variance (lag h−1); degenerate tests are undefined.

The hybrids **must tie** their respective base models in the mean-return race under this two-step specification. GARCH changes their risk forecasts, not their fitted means. Do not rank hybrids by variance as if it were a directional prediction.

### Limitations

This is a historical replay using the provided frozen snapshots, not a live forecast feed or a verified vintage-data backtest. The model assumes saved covariate levels are available by their recorded dates. Publication lags, revisions and transaction costs are not modeled; a production trading study needs point-in-time release/vintage data. Finite fits that report optimizer nonconvergence are explicitly flagged in the scorecard; try a simpler specification and interpret those results cautiously. Model scores are not guaranteed to favor a complex model. Optional Yahoo market pages require internet access and do not replace the historical race data.

## Reproduce the exact same API forecasts from the terminal

From the repository root:

```bash
python backend/reproduce.py --asset wti --scheme rolling --window 250 --evaluation-size 250 --horizon 1 --p 1 --q 0
python backend/reproduce.py --asset all --scheme both --window 250 --evaluation-size 250 --horizon 5 --p 1 --q 0
```

Outputs: `backend/models/outputs/race_*.csv` and JSON scorecard. The original notebooks and individual research scripts are retained for context; the official application and reproduction CLI share `backend/evaluation.py` and `backend/dataset.py`.

## Deploy frontend + backend

The Vite /api proxy is only for local development and preview. Deploy the Python backend separately (for example on a Python web service with backend as its root). Start it with `uvicorn main:app --host 0.0.0.0 --port $PORT`. Set `BACKEND_CORS_ORIGINS` to the exact frontend origin(s), comma separated. On the frontend host (for example Vercel), set `VITE_API_URL` to the deployed HTTPS backend base URL **before building**; use `npm run build` and output folder `dist`. Rebuild after changing the variable. Use a host that permits long-running backtest requests; larger ARIMA orders and windows can take substantially longer.

## Tests

```bash
pip install pytest httpx playwright
python -m pytest -q -s tests/test_forecasting.py
npm run build
# With backend and frontend running; install Chromium via playwright and set CHROMIUM_PATH if needed
python -m playwright install chromium
python tests/browser_smoke.py
```

See TEST_RESULTS.md for the completed validation and the actual default scores.
