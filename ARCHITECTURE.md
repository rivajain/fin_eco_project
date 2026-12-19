# Architecture

- `backend/dataset.py`: immutable historical source CSV loader, target-calendar alignment and real explanatory factors.
- `backend/evaluation.py`: single canonical rolling/expanding out-of-sample scoring implementation and next forecast fitting.
- `backend/models/`: OLS least squares, statsmodels ARIMA and arch GARCH fits; original individual research/diagnostic scripts remain available.
- `backend/main.py`: validated FastAPI endpoints. /dataset/{asset}, /race and /latest power the React application; /race caches completed settings-specific results. Optional /market-history and /market-stats are separate provider requests.
- `backend/reproduce.py`: same official data and model pipeline as the API, exporting audit-ready CSV and JSON files.
- `src/`: responsive React application. Model forecasts and metrics are rendered from the API only; race animation uses per-target absolute forecast errors. Source data, forecast date and realized target are explicit. CSS uses page-level vertical scrolling and local table overflow.
- `tests/`: numerical alignment, metric recomputation, model behavior and real browser smoke checks.
