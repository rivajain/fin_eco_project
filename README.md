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

## Deploy to Vercel

The Vite /api proxy is only for local development and preview. The bundled vercel.json configures the Vite frontend. Import the repository in Vercel, using the repository root as the root directory, and deploy. If there is no public Python API URL, **leave VITE_API_URL unset** (remove any old incorrect value and redeploy). The deployed game defaults to saved historical mode. All model predictions and scores in this mode are real, independently computed, fixed Python outputs from the bundled data, not demo estimates. Twelve replay files cover all three assets × both horizons × two presets: rolling 250 training observations/250 forecasts/ARIMA(1,0,0); expanding 500 training observations/311 forecasts/ARIMA(0,0,0). Custom settings, newly fitted beyond-sample forecasts and optional current provider quotes require an available backend. The historical dates are shown on the scorecard; the scorecard is explicitly labelled as published instead of fitted on demand.

To connect a public Python API:

1. Push the full project to GitHub. On Render, create a Python web service connected to that repository, or use New → Blueprint and select the included root-level `render.yaml` (free plan). On an existing manually configured service, update the Start Command in the dashboard; committing render.yaml does not override a manual setting. Remove the invalid `gunicorn your_application.wsgi` command.
2. Set root directory to `backend`, build command to `python -m pip install -r requirements.txt`, and start command to `bash start.sh` (or `python -m uvicorn main:app --host 0.0.0.0 --port $PORT`). The start script changes into the correct backend directory, starts one ASGI worker, and respects Render's PORT. If the root directory is blank, use build command `python -m pip install -r backend/requirements.txt` and start command `bash backend/start.sh` instead. Set health check path to `/health`; Python 3.12.8 is configured by the Blueprint.
3. Set `BACKEND_CORS_ORIGINS` to the exact Vercel frontend origin(s), comma separated (include https:// and omit trailing slash). Optionally set OPENBLAS_NUM_THREADS and OMP_NUM_THREADS to 1.
4. Confirm the new public HTTPS backend URL plus `/health` returns JSON with status ok and `/dataset/wti` returns JSON with actual historical observations. Use `/docs` for interactive endpoint testing. Do not use a protected deployment URL that redirects to login.
5. In Vercel, set `VITE_API_URL` to the backend base URL **without /health or /dataset/wti** for the relevant deployment environments, then redeploy. An example file is included. This is a public URL, not a secret.
6. Confirm Race Arena says Python API mode; run a real-data backtest. The game will fall back explicitly to saved mode if a configured deployment's dataset endpoint cannot be reached. The retry button reconnects. Larger ARIMA orders/windows and cold starts can take time; choose a host that allows the compute and request duration needed.

The results page includes separate Diebold–Mariano tests for squared mean forecast errors and QLIKE volatility losses. CSV exports the historical second moment actually scored; the historical sample variance is retained as a separate field. Risk MSE is measured in pp⁴, risk RMSE in pp².

Regenerate the published backtests after changing source data or model code:

```bash
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python backend/build_saved_backtests.py
```

The historical replay never silently substitutes approximate model values. The shared pixel-art track appears while idle; four animated lanes appear while calculating or racing and at the finish. After each finished race choose the next contender without losing the previous result.

## Tests

```bash
pip install pytest httpx playwright
python -m pytest -q -s tests/test_forecasting.py tests/test_saved_backtests.py
npm run build
# With backend and frontend running; install Chromium via playwright and set CHROMIUM_PATH if needed
python -m playwright install chromium
python tests/browser_smoke.py
# Production build without VITE_API_URL; start npm run preview in a separate terminal.
python tests/saved_browser_smoke.py
```

See TEST_RESULTS.md for the completed validation and the actual default scores.

### Restored arcade charts
The Race Arena again shows the selected asset's real price and daily-return charts beside the pixel racetrack on laptop/desktop screens and underneath it on smaller screens. While replaying a round, the chart is cut off at that round's forecast origin until the actual is revealed. Gold also has genuine recorded OHLC from the bundled Yahoo Finance CSV. Brent and WTI FRED spot series provide only daily levels, so candlesticks require the optional actual-futures provider API; the application does not fabricate OHLC. The race's full historical evaluation charts are expandable to avoid revealing all future race outcomes by default; the Forecast Lab and Results also show mean forecasts, cumulative squared-error differences, conditional second moments, and cumulative QLIKE differences. All scoring charts use the same dated rows as the scoreboard. The original Press Start 2P font is bundled locally and used throughout arcade headings and controls, with normal readable fonts for explanatory prose and tables.

### Outdoor stadium race frontend
The Race Arena uses the original stadium artwork as a Vite-imported asset (sky, grandstand, dirt course and checkered finish post), with the original four horse sprites and their alternate stride poses. The outdoor background stays visible before, during and after the animated race. Each horse starts the race from the same horizontal position and advances toward the real finish ranking calculated from its absolute forecast error; equal forecast errors tie. The desktop rail shows genuine backtest status, played-round wins (ties included), progress, recent results and market charts. On narrow screens the rail stacks under the main arena. Forecast generation, score calculations, backend routes and data have not changed. The reduced-motion preference displays the same result without movement.
