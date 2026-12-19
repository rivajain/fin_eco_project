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
