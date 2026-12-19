# Validation notes

Executed in the correction environment: Python 3.12, numpy 2.3.5, pandas 2.2.3, statsmodels 0.15.0, arch 9.0.0 and FastAPI 0.141.1; Node.js 24 and Chromium headless.

## Numerical validation

Seven automated backend tests passed. Each of Brent (1,262 aligned observations), WTI (1,246) and Gold (1,256) was evaluated through the actual /race API with 250 rolling held-out targets and 250-observation training windows. Verified actual returns against source levels, exact matched target dates, positive risk variances, correct paired hybrid means, and independently recomputed the MSE, RMSE and R² from all returned predictions. Additional tests verified the h=1 and h=5 alignment/no-future-data invariants, rolling/expanding schemes, next forecast fitting, and insufficient-data validation. No optimizer convergence flags on the three default 250-origin runs.

Default configuration: h=1, ARIMA(1,0,0), rolling 250, 250 held-out origins.

| Asset | Model | RMSE (pp) | MSE (pp²) | R² |
|---|---|---:|---:|---:|
| Brent | OLS / OLS+GARCH | 3.955182 | 15.643467 | -0.061565 |
| Brent | ARIMA / ARIMA+GARCH | 3.878609 | 15.043605 | -0.020858 |
| Brent | Zero | 3.845338 | 14.786622 | -0.003419 |
| WTI | OLS / OLS+GARCH | 3.727508 | 13.894317 | -0.040968 |
| WTI | ARIMA / ARIMA+GARCH | 3.676931 | 13.519825 | -0.012911 |
| WTI | Zero | 3.657164 | 13.374850 | -0.002049 |
| Gold | OLS / OLS+GARCH | 1.887859 | 3.564013 | -0.047335 |
| Gold | ARIMA / ARIMA+GARCH | 1.854546 | 3.439342 | -0.010699 |
| Gold | Zero | 1.844927 | 3.403755 | -0.000241 |

## Browser validation

Production Vite build succeeded. Chromium browser smoke test loaded the actual WTI 250-origin result from the live local backend, finished the tutorial, ran the race, advanced to the next round and navigated all pages. The race arena passed viewport checks at 1920×1080, 1366×768, 1024×600, 768×1024, 390×844, and 320×568, with no page-level horizontal overflow, reachable metric table by scrolling, and no broken loaded image assets. All navigation pages checked at 1366×768, 390×844 and 320×568. No uncaught browser runtime errors in the test. The horizontal table scrolling is intentional on narrow screens.

Optional external Yahoo-provider requests and actual Safari/Firefox/device hardware were not tested. Browser size checks are representative, not a guarantee of all possible devices and browser engines.

The `validation/` directory contains the independently generated default CLI scorecard JSON and all 250 dated forecast rows for each asset. The CLI results matched the API test metrics shown above.

Final smoke test additionally checked landing/setup/tutorial at 320×568, scrolled the narrow-screen metrics table horizontally to its end, requested a genuine latest model forecast, downloaded the forecast CSV, and changed the horizon to verify that stale scores were cleared. All passed.

## Vercel release validation (19 December 2026)

- Re-generated all 12 published Python replays (3 assets × h=1/h=5 × rolling/expanding presets) directly from source CSVs using the same evaluator as the live API.
- Combined numerical test suite: **19 passed**, including checks of every stored actual, origin/target horizon alignment, identical hybrid conditional means, positive GARCH variances and independent RMSE, MSE, MAE and R² calculation.
- Vite production build: passed; original Press Start 2P font bundled locally.
- Production build without API URL: passed Playwright smoke tests at 1920×1080, 1366×768, 1024×600, 768×1024, 390×844, 320×568. Scrolling, tables, routing, CSV, asset/preset/horizon controls, idle art, four lanes and post-race model change verified.
- Live Python development API: healthy and browser smoke passed including freshly fitted forecasts, custom settings and latest-fit endpoint.
- Configured but unavailable API: mocked HTTP 404 in production; explicitly marked saved historical fallback loaded successfully.
- The provided Vercel deployment URLs are authentication-protected; no claim is made that the remote deployment has been changed or tested behind login. Deploy this source to Vercel, with a publicly reachable Python service for on-demand fitting.

## Render start-command and scorecard release
- Added Render Blueprint, explicit start.sh ASGI launcher, bounded Python dependencies and health-check instructions. The previous WSGI placeholder is not used.
- Local HTTP check with `PORT=8108 bash backend/start.sh`: /health 200; /dataset/wti 200 with 1,246 observations; custom /race h=5 returned 20 dated targets and all three QLIKE DM tests.
- 19 numerical tests passed with the refreshed saved volatility scores; historical forecast rows, mean predictions and their scores were not refitted or changed. Recomputed risk MSE and DM tests using the exact historical second moment as the scored baseline.
- Final Vite production build passed. Previous viewport tests remain relevant; this release adds one responsive risk-table column and a responsive QLIKE DM section.
- Actual remote Render service is not modified: the user must apply the dashboard start-command settings and redeploy.

### Arcade restoration
- `node tests/check_chart_markup.mjs`: passed; 12 saved backtests render four finite SVG plots each, three origin-limited market panels render their price and return plots, and all 1,257 cached gold OHLC observations satisfy price-range validation.
- `npm run build`: successful. A fresh interactive browser smoke test was attempted, but the environment's Chromium launcher lacks its browser executable. Therefore the latest responsive visual changes are not claimed to have been browser-tested.

### Outdoor stadium frontend
- `node tests/check_stadium.mjs`: validates real backtest finish positions and ties for every saved forecast; verifies all four two-pose sprites and original stadium artwork in ready, running and finished component markup.
- `node tests/check_chart_markup.mjs`: passed for all twelve real backtests.
- `npm run build`: successful; original stadium PNG verified byte-identical to the production bundle's hashed image; all alternate stride images present.
- The environment does not contain a working Chromium executable; actual browser animation timing/visual layout still needs a browser check, so the component and build checks are not a claim of browser verification.
